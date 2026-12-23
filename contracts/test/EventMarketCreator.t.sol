// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EventMarket} from "../EventMarket.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";
import {MockPriceFeed} from "../mocks/MockPriceFeed.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {EventMarketBase} from "./EventMarket.t.sol";

/// The creator: a wallet that can open markets inside limits and do nothing else.
contract EventMarketCreatorTest is EventMarketBase {
    address desk = makeAddr("desk");

    function _limits() internal pure returns (EventMarket.CreatorLimits memory) {
        return EventMarket.CreatorLimits({maxOpen: 3, maxPerDay: 2, maxLoss: 5e6, maxStake: 2e6});
    }

    function setUp() public override {
        super.setUp();
        usdc.mint(desk, 1_000e6);
        vm.prank(desk);
        usdc.approve(address(m), type(uint256).max);
        vm.startPrank(owner);
        m.setCreator(desk, resolver, _limits());
        m.setCreatorFeed(address(feed), true);
        vm.stopPrank();
    }

    function _small(EventMarket.Terms memory t) internal pure returns (EventMarket.Terms memory) {
        t.lossLimit = 5e6;
        t.maxStake = 2e6;
        return t;
    }

    function _deskCreates(EventMarket.Terms memory t) internal returns (uint256) {
        vm.prank(desk);
        return m.createMarket(t);
    }

    function _deskRefused(EventMarket.Terms memory t, bytes memory err) internal {
        vm.expectRevert(err);
        _deskCreates(t);
    }

    // ---- what it can do ----

    function test_creator_opensBothKindsOfMarket() public {
        uint256 a = _deskCreates(_small(_feedTerms()));
        uint256 b = _deskCreates(_small(_resolverTerms()));
        assertTrue(m.madeByCreator(a) && m.madeByCreator(b));
        assertEq(m.creatorOpen(), 2);
        assertEq(m.vaultFree(), 90e6);
        assertEq(m.reserved(), 10e6);
        _solvent();
    }

    // ---- what it can never do ----

    function test_creator_cannotTouchMoneyResultsOrSettings() public {
        uint256 id = _deskCreates(_small(_resolverTerms()));
        bytes memory no = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, desk);
        vm.startPrank(desk);
        vm.expectRevert(no);
        m.withdrawVault(desk, 1);
        vm.expectRevert(no);
        m.cancelMarket(id);
        vm.expectRevert(no);
        m.setCreator(desk, resolver, _limits());
        vm.expectRevert(no);
        m.setCreatorFeed(address(feed), true);
        vm.expectRevert(no);
        m.transferOwnership(desk);
        vm.expectRevert(EventMarket.OwnerCannotCall.selector);
        m.placeCall(id, true, 1e6, 0);
        vm.stopPrank();

        _call(id, ann, true, 1e6);
        vm.warp(RESULT);
        vm.prank(desk);
        vm.expectRevert(EventMarket.NotResolver.selector);
        m.postResult(id, true, "x");
        vm.prank(resolver);
        m.postResult(id, false, "x");
        vm.prank(ann);
        m.challengeResult(id);
        vm.prank(desk);
        vm.expectRevert(no);
        m.ruleOnChallenge(id, true, "x");
    }

    function test_onlyOwnerAndCreatorCreate() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ann));
        vm.prank(ann);
        m.createMarket(_small(_resolverTerms()));
    }

    // ---- the limits ----

    function test_limit_lossAndStakePerMarket() public {
        EventMarket.Terms memory t = _small(_resolverTerms());
        t.lossLimit = 5e6 + 1;
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorOverLimit.selector));
        t = _small(_resolverTerms());
        t.maxStake = 2e6 + 1;
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorOverLimit.selector));
        assertEq(m.creatorOpen(), 0);
    }

    function test_limit_onlyApprovedFeedsAndResolver() public {
        MockPriceFeed own = new MockPriceFeed(desk, 8, "TEST PRICES - NOT REAL DATA mine");
        vm.prank(desk);
        own.setPrice(1);
        EventMarket.Terms memory t = _small(_feedTerms());
        t.feed = AggregatorV3Interface(address(own));
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorNotApproved.selector));
        t = _small(_resolverTerms());
        t.resolver = desk;
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorNotApproved.selector));

        vm.prank(owner);
        m.setCreatorFeed(address(feed), false);
        _deskRefused(_small(_feedTerms()), abi.encodeWithSelector(EventMarket.CreatorNotApproved.selector));
    }

    function test_limit_perDayThenOpenMarkets() public {
        EventMarket.Terms memory t = _small(_resolverTerms());
        uint256 first = _deskCreates(t);
        _deskCreates(t);
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorTooManyToday.selector, 2));
        vm.warp((T0 / 1 days + 1) * 1 days); // the next UTC day
        _deskCreates(t);
        _deskRefused(t, abi.encodeWithSelector(EventMarket.CreatorTooManyOpen.selector, 3));

        vm.prank(owner);
        m.cancelMarket(first); // a finished market makes room
        assertEq(m.creatorOpen(), 2);
        _deskCreates(t);
        assertEq(m.creatorOpen(), 3);
    }

    function test_openCount_goesDownOnceForEveryEnding() public {
        vm.prank(owner);
        m.setCreator(desk, resolver, EventMarket.CreatorLimits({maxOpen: 9, maxPerDay: 9, maxLoss: 5e6, maxStake: 2e6}));
        uint256 a = _deskCreates(_small(_feedTerms())); // settled by the feed
        uint256 b = _deskCreates(_small(_resolverTerms())); // final after 24 hours
        uint256 c = _deskCreates(_small(_resolverTerms())); // ruled by the owner
        uint256 d = _deskCreates(_small(_resolverTerms())); // no result: refunded
        _call(b, ann, true, 1e6);
        _call(c, ann, true, 1e6);
        _call(d, ann, true, 1e6);
        assertEq(m.creatorOpen(), 4);

        vm.warp(RESULT - 1);
        feed.setPrice(STRIKE);
        _post(b, true);
        vm.warp(RESULT + 1);
        (uint80 round,,,,) = feed.latestRoundData();
        m.settleFromFeed(a, round);
        assertEq(m.creatorOpen(), 3);
        vm.prank(resolver);
        m.postResult(c, false, "x");
        vm.prank(ann);
        m.challengeResult(c);
        vm.prank(owner);
        m.ruleOnChallenge(c, true, "x");
        assertEq(m.creatorOpen(), 2);
        vm.warp(DEADLINE + 1);
        _claim(b, ann);
        assertEq(m.creatorOpen(), 1);
        m.finalize(d);
        assertEq(m.creatorOpen(), 0);
        _claim(d, ann);
        _claim(c, ann);
        assertEq(m.creatorOpen(), 0);
        _solvent();
    }

    function test_ownersMarketsDoNotCount() public {
        uint256 id = _create(_resolverTerms()); // over the creator's limits, as the owner may
        assertEq(m.creatorOpen(), 0);
        assertFalse(m.madeByCreator(id));
        vm.prank(owner);
        m.cancelMarket(id);
        assertEq(m.creatorOpen(), 0);
    }

    // ---- the owner's switches ----

    function test_ownerSwitchesItOff() public {
        vm.prank(owner);
        m.setCreator(address(0), address(0), EventMarket.CreatorLimits(0, 0, 0, 0));
        _deskRefused(_small(_resolverTerms()), abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, desk));
    }

    function test_setCreator_refusesBadSettings() public {
        address[2][4] memory bad = [[owner, resolver], [desk, address(0)], [desk, owner], [desk, desk]];
        for (uint256 i; i < 4; i++) {
            vm.prank(owner);
            vm.expectRevert(EventMarket.BadCreatorSettings.selector);
            m.setCreator(bad[i][0], bad[i][1], _limits());
        }
        for (uint256 i; i < 4; i++) {
            EventMarket.CreatorLimits memory l = _limits();
            if (i == 0) l.maxOpen = 0;
            if (i == 1) l.maxPerDay = 0;
            if (i == 2) l.maxLoss = 1e6 - 1;
            if (i == 3) l.maxStake = 499_999;
            vm.prank(owner);
            vm.expectRevert(EventMarket.BadCreatorSettings.selector);
            m.setCreator(desk, resolver, l);
        }
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ann));
        m.setCreator(desk, resolver, _limits());
    }

    /// However the creator's settings are chosen, the vault can lose at most maxOpen x maxLoss at one time.
    function testFuzz_moneyAtRiskIsBounded(uint256 seed) public {
        for (uint256 i; i < 12; i++) {
            seed = uint256(keccak256(abi.encode(seed)));
            EventMarket.Terms memory t = seed % 2 == 0 ? _feedTerms() : _resolverTerms();
            t.lossLimit = uint128(_bound(seed >> 8, 1e6, 8e6));
            t.maxStake = uint128(_bound(seed >> 40, 500_000, 3e6));
            vm.prank(desk);
            try m.createMarket(t) {} catch {}
            if (seed % 5 == 0) vm.warp(block.timestamp + 12 hours);
        }
        assertLe(m.reserved(), 3 * 5e6);
        assertLe(m.creatorOpen(), 3);
        _solvent();
    }
}

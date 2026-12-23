// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EventMarket} from "../EventMarket.sol";
import {LmsrMath} from "../LmsrMath.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";
import {MockPriceFeed} from "../mocks/MockPriceFeed.sol";
import {MockUSDC} from "./MockUSDC.sol";

/// @dev Shared set-up for the EventMarket tests.
abstract contract EventMarketBase is Test {
    EventMarket m;
    MockUSDC usdc;
    MockPriceFeed feed;
    address owner = makeAddr("owner");
    address resolver = makeAddr("resolver");
    address ann = makeAddr("ann");
    address bob = makeAddr("bob");
    address cat = makeAddr("cat");

    uint40 constant T0 = 1_800_000_000;
    uint40 constant LOCK = T0 + 10 days;
    uint40 constant RESULT = LOCK + 2 hours;
    uint40 constant DEADLINE = RESULT + 3 days;
    uint128 constant LIMIT = 20e6;
    uint128 constant MAX_STAKE = 10e6;
    uint128 constant BOND = 1e6;
    int256 constant STRIKE = 100_000e8;

    function setUp() public virtual {
        vm.warp(T0);
        usdc = new MockUSDC();
        m = new EventMarket(address(usdc), owner);
        feed = new MockPriceFeed(address(this), 8, "TEST PRICES - NOT REAL DATA BTC/USD");
        feed.setPrice(90_000e8);
        address[5] memory all = [owner, ann, bob, cat, resolver];
        for (uint256 i; i < 5; i++) {
            usdc.mint(all[i], 1_000e6);
            vm.prank(all[i]);
            usdc.approve(address(m), type(uint256).max);
        }
        vm.prank(owner);
        m.depositVault(100e6);
    }

    function _common() internal pure returns (EventMarket.Terms memory t) {
        t.question = "Will it happen?";
        t.rules = "YES if the official page says so.";
        t.source = "https://example.org/official";
        t.topic = EventMarket.Topic.News;
        t.startYesBps = 5000;
        t.lockTime = LOCK;
        t.resultTime = RESULT;
        t.deadline = DEADLINE;
        t.lossLimit = LIMIT;
        t.maxStake = MAX_STAKE;
    }

    function _resolverTerms() internal view returns (EventMarket.Terms memory t) {
        t = _common();
        t.settlement = EventMarket.Settlement.Resolver;
        t.resolver = resolver;
        t.challengeBond = BOND;
    }

    function _feedTerms() internal view returns (EventMarket.Terms memory t) {
        t = _common();
        t.settlement = EventMarket.Settlement.Feed;
        t.feed = AggregatorV3Interface(address(feed));
        t.strike = STRIKE;
        t.maxPriceAge = 1 days;
    }

    function _create(EventMarket.Terms memory t) internal returns (uint256 id) {
        vm.prank(owner);
        id = m.createMarket(t);
    }

    function _call(uint256 id, address who, bool yes, uint256 amount) internal returns (uint256) {
        vm.prank(who);
        return m.placeCall(id, yes, amount, 0);
    }

    function _claim(uint256 id, address who) internal returns (uint256 got) {
        uint256 before = usdc.balanceOf(who);
        vm.prank(who);
        uint256 paid = m.claim(id);
        got = usdc.balanceOf(who) - before;
        assertEq(got, paid);
    }

    function _post(uint256 id, bool yes) internal {
        vm.warp(RESULT);
        vm.prank(resolver);
        m.postResult(id, yes, "https://example.org/evidence");
    }

    function _status(uint256 id, EventMarket.Status want) internal view {
        assertEq(uint256(m.currentStatus(id)), uint256(want));
    }

    function _solvent() internal view {
        assertEq(usdc.balanceOf(address(m)), m.vaultFree() + m.reserved());
    }
}

contract EventMarketTest is EventMarketBase {
    // ---- creating a market ----

    function test_create_locksTheFullLossLimitFirst() public {
        _create(_resolverTerms());
        assertEq(m.vaultFree(), 80e6);
        assertEq(m.reserved(), 20e6);
        _solvent();
    }

    function test_create_failsWithoutTheFullLossLimit() public {
        EventMarket.Terms memory t = _resolverTerms();
        t.lossLimit = 100e6 + 1;
        vm.expectRevert(abi.encodeWithSelector(EventMarket.VaultTooSmall.selector, 100e6 + 1, 100e6));
        _create(t);
    }

    function test_create_onlyOwner() public {
        EventMarket.Terms memory t = _resolverTerms();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ann));
        vm.prank(ann);
        m.createMarket(t);
    }

    function _bad(EventMarket.Terms memory t, bytes4 err) internal {
        vm.prank(owner);
        vm.expectRevert(err);
        m.createMarket(t);
    }

    function test_create_checksTheCommonSettings() public {
        EventMarket.Terms memory t = _resolverTerms();
        t.question = "";
        _bad(t, EventMarket.BadText.selector);
        t = _resolverTerms();
        t.rules = "";
        _bad(t, EventMarket.BadText.selector);
        t = _resolverTerms();
        t.source = string(new bytes(1001));
        _bad(t, EventMarket.BadText.selector);
        t = _resolverTerms();
        t.startYesBps = 499;
        _bad(t, EventMarket.BadStartProbability.selector);
        t.startYesBps = 9501;
        _bad(t, EventMarket.BadStartProbability.selector);
        t = _resolverTerms();
        t.lossLimit = 1e6 - 1;
        _bad(t, EventMarket.BadLossLimit.selector);
        t.lossLimit = 1e12 + 1;
        _bad(t, EventMarket.BadLossLimit.selector);
        t = _resolverTerms();
        t.maxStake = 499_999;
        _bad(t, EventMarket.BadMaxStake.selector);
    }

    function test_create_checksTheTimes() public {
        bytes4 e = EventMarket.BadTimes.selector;
        EventMarket.Terms memory t = _resolverTerms();
        t.lockTime = T0;
        _bad(t, e);
        t = _resolverTerms();
        t.resultTime = LOCK + 1 hours - 1; // calls must stop at least 1 hour before the result
        _bad(t, e);
        t = _resolverTerms();
        t.resultTime = T0 + 365 days + 1;
        t.deadline = t.resultTime + 1 days;
        _bad(t, e);
        t = _resolverTerms();
        t.deadline = RESULT + 1 days - 1;
        _bad(t, e);
        t.deadline = RESULT + 30 days + 1;
        _bad(t, e);
    }

    function test_create_checksTheFeedSettings() public {
        bytes4 e = EventMarket.BadFeedSettings.selector;
        EventMarket.Terms memory t = _feedTerms();
        t.feed = AggregatorV3Interface(address(0));
        _bad(t, e);
        t = _feedTerms();
        t.strike = 0;
        _bad(t, e);
        t = _feedTerms();
        t.maxPriceAge = 0;
        _bad(t, e);
        t = _feedTerms();
        t.resolver = resolver;
        _bad(t, e);
        t = _feedTerms();
        t.challengeBond = 1;
        _bad(t, e);
        feed.setPrice(0);
        _bad(_feedTerms(), e);
    }

    function test_create_checksTheResolverSettings() public {
        bytes4 e = EventMarket.BadResolverSettings.selector;
        EventMarket.Terms memory t = _resolverTerms();
        t.resolver = address(0);
        _bad(t, e);
        t.resolver = owner;
        _bad(t, e);
        t = _resolverTerms();
        t.challengeBond = 499_999;
        _bad(t, e);
        t.challengeBond = 10e6 + 1;
        _bad(t, e);
        t = _resolverTerms();
        t.strike = 1;
        _bad(t, e);
        t = _resolverTerms();
        t.feed = AggregatorV3Interface(address(feed));
        _bad(t, e);
        t = _resolverTerms();
        t.maxPriceAge = 1;
        _bad(t, e);
    }

    function test_getMarket_showsTheTerms() public {
        uint256 id = _create(_feedTerms());
        (EventMarket.Terms memory t, EventMarket.State memory s) = m.getMarket(id);
        assertEq(t.question, "Will it happen?");
        assertEq(t.strike, STRIKE);
        assertEq(s.totalStake, 0);
        assertApproxEqAbs(m.yesPrice(id), 0.5e18, 1e6);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.MarketNotFound.selector, 1));
        m.getMarket(1);
    }

    // ---- calls ----

    function test_call_quoteIsExactlyWhatTheWinnerGets() public {
        uint256 id = _create(_resolverTerms());
        (uint256 shares, uint256 payout, uint256 newPrice) = m.quoteCall(id, ann, true, 5e6);
        assertEq(_call(id, ann, true, 5e6), shares);
        assertEq(m.yesPrice(id), newPrice);
        assertEq(payout, shares - m.feeOn(5e6, shares));
        // later calls do not change ann's payout
        _call(id, bob, true, 10e6);
        _call(id, cat, false, 10e6);
        _post(id, true);
        vm.warp(RESULT + 24 hours);
        assertEq(_claim(id, ann), payout);
        _solvent();
    }

    function test_call_quoteCoversAllCallsOfThePlayer() public {
        uint256 id = _create(_resolverTerms());
        uint256 s1 = _call(id, ann, false, 2e6);
        (uint256 s2, uint256 payout,) = m.quoteCall(id, ann, false, 3e6);
        assertLt(s2 * 2, s1 * 3, "the second call is at a worse price");
        _call(id, ann, false, 3e6);
        _post(id, false);
        vm.warp(RESULT + 24 hours);
        assertEq(_claim(id, ann), payout);
        assertEq(payout, s1 + s2 - m.feeOn(5e6, s1 + s2));
    }

    function test_call_slippageLimit() public {
        uint256 id = _create(_resolverTerms());
        (uint256 shares,,) = m.quoteCall(id, ann, true, 5e6);
        _call(id, bob, true, 1e6);
        (uint256 worse,,) = m.quoteCall(id, ann, true, 5e6);
        assertLt(worse, shares);
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.SharesBelowMinimum.selector, worse, shares));
        m.placeCall(id, true, 5e6, shares);
        vm.prank(ann);
        m.placeCall(id, true, 5e6, worse);
    }

    function test_call_maxStakePerWalletCountsAllCalls() public {
        uint256 id = _create(_resolverTerms());
        _call(id, ann, true, 6e6);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.OverWalletLimit.selector, 4e6 + 1, 10e6));
        vm.prank(ann);
        m.placeCall(id, true, 4e6 + 1, 0);
        _call(id, ann, true, 4e6);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.OverWalletLimit.selector, type(uint256).max, 10e6));
        vm.prank(ann);
        m.placeCall(id, true, type(uint256).max, 0);
    }

    function test_call_stopsExactlyAtLockTime() public {
        uint256 id = _create(_resolverTerms());
        vm.warp(LOCK - 1);
        _call(id, ann, true, 1e6);
        vm.warp(LOCK);
        vm.expectRevert(EventMarket.CallsClosed.selector);
        vm.prank(ann);
        m.placeCall(id, true, 1e6, 0);
        vm.expectRevert(EventMarket.CallsClosed.selector);
        m.quoteCall(id, ann, true, 1e6);
    }

    function test_call_refusals() public {
        uint256 id = _create(_resolverTerms());
        vm.expectRevert(EventMarket.CallTooSmall.selector);
        vm.prank(ann);
        m.placeCall(id, true, 499_999, 0);
        vm.expectRevert(EventMarket.OwnerCannotCall.selector);
        vm.prank(owner);
        m.placeCall(id, true, 1e6, 0);
        vm.expectRevert(EventMarket.OwnerCannotCall.selector);
        vm.prank(resolver);
        m.placeCall(id, true, 1e6, 0);
        _call(id, ann, true, 1e6);
        vm.expectRevert(EventMarket.OneSidePerWallet.selector);
        vm.prank(ann);
        m.placeCall(id, false, 1e6, 0);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.MarketNotFound.selector, 7));
        vm.prank(ann);
        m.placeCall(7, true, 1e6, 0);
    }

    function test_call_priceCannotPass99Percent() public {
        EventMarket.Terms memory t = _resolverTerms();
        t.lossLimit = 1e6;
        t.maxStake = 1_000e6;
        uint256 id = _create(t);
        vm.expectRevert(LmsrMath.PriceTooHigh.selector);
        vm.prank(ann);
        m.placeCall(id, true, 6e6, 0);
        _call(id, ann, true, 5e6);
        assertLe(m.yesPrice(id), 0.99e18);
        assertGt(m.yesPrice(id), 0.95e18);
    }

    function test_noWayToSell_onlyClaimAfterTheEnd() public {
        uint256 id = _create(_resolverTerms());
        _call(id, ann, true, 1e6);
        vm.expectRevert(EventMarket.NothingToClaim.selector);
        vm.prank(ann);
        m.claim(id);
    }

    // ---- the vault ----

    function test_vaultLosesAtMostItsLimit_whenEveryoneIsRight() public {
        EventMarket.Terms memory t = _resolverTerms();
        t.lossLimit = 5e6;
        t.maxStake = 1_000e6;
        uint256 id = _create(t);
        _call(id, ann, true, 27e6); // close to 99 %
        assertGt(m.yesPrice(id), 0.98e18);
        _post(id, true);
        vm.warp(RESULT + 24 hours);
        m.finalize(id);
        uint256 lost = 100e6 - m.vaultFree();
        assertLe(lost, 5e6);
        assertGt(lost, 4.8e6);
        _claim(id, ann);
        assertGt(m.vaultFree(), 100e6 - lost, "the fee goes to the vault at claim");
        assertEq(m.reserved(), 0);
        _solvent();
    }

    function test_withdraw_onlyFreeVaultMoney() public {
        uint256 id = _create(_resolverTerms());
        _call(id, ann, true, 10e6);
        _call(id, bob, false, 10e6);
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.VaultTooSmall.selector, 80e6 + 1, 80e6));
        m.withdrawVault(owner, 80e6 + 1);
        vm.expectRevert(EventMarket.ZeroAddress.selector);
        m.withdrawVault(address(0), 1);
        vm.expectRevert(EventMarket.ZeroAmount.selector);
        m.withdrawVault(owner, 0);
        m.withdrawVault(owner, 80e6);
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ann));
        vm.prank(ann);
        m.withdrawVault(ann, 1);
        // everything is out except this market's money: the winner is still paid
        _post(id, true);
        vm.warp(RESULT + 24 hours);
        assertGt(_claim(id, ann), 10e6);
        _solvent();
    }

    function test_withdraw_winnersStayCoveredAfterTheEnd() public {
        uint256 id = _create(_resolverTerms());
        uint256 shares = _call(id, ann, true, 10e6);
        _call(id, bob, false, 10e6);
        _post(id, true);
        vm.warp(RESULT + 24 hours);
        m.finalize(id);
        assertEq(m.reserved(), shares);
        uint256 free = m.vaultFree();
        vm.prank(owner);
        m.withdrawVault(owner, free);
        assertEq(usdc.balanceOf(address(m)), shares);
        vm.warp(RESULT + 3650 days); // claims never expire
        assertEq(_claim(id, ann), shares - m.feeOn(10e6, shares));
        vm.expectRevert(EventMarket.NothingToClaim.selector); // and only once
        vm.prank(ann);
        m.claim(id);
    }

    function test_withdraw_secondLockHoldsIfMoneyIsMissing() public {
        uint256 id = _create(_resolverTerms());
        _call(id, ann, true, 10e6);
        deal(address(usdc), address(m), 50e6); // pretend the balance is wrong
        vm.expectRevert(EventMarket.PlayerFundsAtRisk.selector);
        vm.prank(owner);
        m.withdrawVault(owner, 40e6);
    }

    function test_renounceDisabled() public {
        vm.expectRevert(EventMarket.RenounceOwnershipDisabled.selector);
        vm.prank(owner);
        m.renounceOwnership();
    }

    function test_constructorAndDepositChecks() public {
        vm.expectRevert(EventMarket.ZeroAddress.selector);
        new EventMarket(address(0), owner);
        vm.expectRevert(EventMarket.ZeroAmount.selector);
        m.depositVault(0);
    }

    // ---- fee ----

    function test_fee_onProfitOnly_roundedUp() public view {
        assertEq(m.feeOn(10e6, 20e6), 200_000);
        assertEq(m.feeOn(10e6, 10e6), 0);
        assertEq(m.feeOn(10e6, 9e6), 0);
        assertEq(m.feeOn(0, 1), 1);
        assertEq(m.feeOn(0, 50), 1);
        assertEq(m.feeOn(0, 51), 2);
    }

    // ---- settlement A ----

    function _feedMarket() internal returns (uint256 id) {
        id = _create(_feedTerms());
        _call(id, ann, true, 5e6);
        _call(id, bob, false, 5e6);
    }

    function _setPriceAt(uint256 at, int256 price) internal returns (uint80 id) {
        vm.warp(at);
        feed.setPrice(price);
        (id,,,,) = feed.latestRoundData();
    }

    function test_feed_atTheStrikeIsYes() public {
        uint256 id = _feedMarket();
        uint80 r = _setPriceAt(RESULT, STRIKE); // an update exactly at resultTime counts
        vm.warp(RESULT + 1);
        m.settleFromFeed(id, r);
        _status(id, EventMarket.Status.Yes);
        assertGt(_claim(id, ann), 5e6);
        vm.expectRevert(EventMarket.NothingToClaim.selector);
        vm.prank(bob);
        m.claim(id);
        _solvent();
    }

    function test_feed_oneUnitBelowIsNo_andLaterPricesDoNotCount() public {
        uint256 id = _feedMarket();
        _setPriceAt(RESULT - 100, STRIKE + 5e8);
        uint80 r = _setPriceAt(RESULT - 1, STRIKE - 1);
        uint80 late = _setPriceAt(RESULT + 1, STRIKE + 9e8);
        vm.expectRevert(EventMarket.BadFeedRound.selector); // after resultTime
        m.settleFromFeed(id, late);
        vm.expectRevert(EventMarket.BadFeedRound.selector); // not the last one before it
        m.settleFromFeed(id, r - 1);
        vm.expectRevert(EventMarket.BadFeedRound.selector); // does not exist yet
        m.settleFromFeed(id, late + 1);
        m.settleFromFeed(id, r);
        _status(id, EventMarket.Status.No);
        assertGt(_claim(id, bob), 5e6);
    }

    function test_feed_timing() public {
        uint256 id = _feedMarket();
        uint80 r = _setPriceAt(RESULT - 1, STRIKE);
        vm.warp(RESULT); // another update could still come in this same second
        vm.expectRevert(EventMarket.TooEarly.selector);
        m.settleFromFeed(id, r);
        vm.warp(DEADLINE);
        uint256 snap = vm.snapshotState();
        m.settleFromFeed(id, r);
        vm.revertToState(snap);
        vm.warp(DEADLINE + 1);
        vm.expectRevert(EventMarket.TooLate.selector);
        m.settleFromFeed(id, r);
        assertEq(_claim(id, ann), 5e6);
        assertEq(_claim(id, bob), 5e6);
    }

    function test_feed_stalePriceRefunds() public {
        uint256 id = _feedMarket();
        uint80 r = _setPriceAt(RESULT - 1 days - 1, STRIKE);
        vm.warp(RESULT + 1);
        vm.expectRevert(EventMarket.BadFeedRound.selector);
        m.settleFromFeed(id, r);
        vm.warp(DEADLINE + 1);
        assertEq(_claim(id, bob), 5e6);
    }

    function test_feed_zeroPriceIsNoResult() public {
        uint256 id = _feedMarket();
        uint80 r = _setPriceAt(RESULT - 1, 0);
        vm.warp(RESULT + 1);
        vm.expectRevert(EventMarket.BadFeedRound.selector);
        m.settleFromFeed(id, r);
    }

    function test_feed_onlyTheCurrentPhase() public {
        uint256 id = _feedMarket();
        uint80 oldPhase = _setPriceAt(RESULT - 10, STRIKE - 1);
        feed.startNewPhase();
        uint80 r = _setPriceAt(RESULT - 5, STRIKE);
        vm.warp(RESULT + 1);
        vm.expectRevert(EventMarket.BadFeedRound.selector);
        m.settleFromFeed(id, oldPhase);
        m.settleFromFeed(id, r);
        _status(id, EventMarket.Status.Yes);
    }

    function test_settlementTypesDoNotMix() public {
        uint256 a = _create(_feedTerms());
        uint256 b = _create(_resolverTerms());
        vm.warp(RESULT + 1);
        vm.expectRevert(EventMarket.WrongSettlement.selector);
        m.settleFromFeed(b, 1);
        vm.expectRevert(EventMarket.WrongSettlement.selector);
        vm.prank(resolver);
        m.postResult(a, true, "x");
    }

    // ---- settlement B ----

    function _resolverMarket() internal returns (uint256 id) {
        id = _create(_resolverTerms());
        _call(id, ann, true, 5e6);
        _call(id, bob, false, 5e6);
        _call(id, cat, true, 3e6);
    }

    function test_resolver_whoAndWhen() public {
        uint256 id = _resolverMarket();
        vm.warp(RESULT - 1);
        vm.expectRevert(EventMarket.TooEarly.selector);
        vm.prank(resolver);
        m.postResult(id, true, "x");
        vm.warp(RESULT);
        vm.expectRevert(EventMarket.NotResolver.selector);
        vm.prank(owner);
        m.postResult(id, true, "x");
        vm.expectRevert(EventMarket.BadText.selector);
        vm.prank(resolver);
        m.postResult(id, true, "");
        vm.warp(DEADLINE + 1);
        vm.expectRevert(EventMarket.TooLate.selector);
        vm.prank(resolver);
        m.postResult(id, true, "x");
        vm.warp(DEADLINE);
        vm.startPrank(resolver);
        m.postResult(id, true, "x");
        vm.expectRevert(abi.encodeWithSelector(EventMarket.WrongStatus.selector, EventMarket.Status.Proposed));
        m.postResult(id, false, "y");
        vm.stopPrank();
        // posted in time: the deadline no longer refunds it
        vm.warp(DEADLINE + 24 hours);
        _status(id, EventMarket.Status.Yes);
    }

    function test_resolver_finalOnlyAfter24Hours() public {
        uint256 id = _resolverMarket();
        _post(id, true);
        vm.warp(RESULT + 24 hours - 1);
        vm.expectRevert(EventMarket.NothingToFinalize.selector);
        m.finalize(id);
        vm.expectRevert(EventMarket.NothingToClaim.selector);
        vm.prank(ann);
        m.claim(id);
        vm.warp(RESULT + 24 hours);
        vm.expectRevert(EventMarket.TooLate.selector);
        vm.prank(bob);
        m.challengeResult(id);
        m.finalize(id);
        _status(id, EventMarket.Status.Yes);
    }

    function test_challenge_onlyPlayers_onlyOnce() public {
        uint256 id = _resolverMarket();
        vm.expectRevert(abi.encodeWithSelector(EventMarket.WrongStatus.selector, EventMarket.Status.Open));
        vm.prank(bob);
        m.challengeResult(id);
        _post(id, true);
        address stranger = makeAddr("stranger");
        vm.expectRevert(EventMarket.NotAPlayer.selector);
        vm.prank(stranger);
        m.challengeResult(id);
        vm.prank(bob);
        m.challengeResult(id);
        _solvent();
        vm.expectRevert(abi.encodeWithSelector(EventMarket.WrongStatus.selector, EventMarket.Status.Challenged));
        vm.prank(ann);
        m.challengeResult(id);
        vm.warp(RESULT + 48 hours); // the 24-hour clock no longer finishes it
        _status(id, EventMarket.Status.Challenged);
    }

    function test_challenge_ownerOverturns_bondComesBack() public {
        uint256 id = _resolverMarket();
        _post(id, true);
        vm.prank(bob);
        m.challengeResult(id);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, resolver));
        vm.prank(resolver);
        m.ruleOnChallenge(id, true, "x");
        vm.prank(owner);
        m.ruleOnChallenge(id, false, "https://example.org/ruling");
        _status(id, EventMarket.Status.No);
        assertGt(_claim(id, bob), 5e6);
        uint256 before = usdc.balanceOf(bob);
        vm.prank(bob);
        m.claimBond(id);
        assertEq(usdc.balanceOf(bob) - before, BOND);
        vm.expectRevert(EventMarket.NothingToClaim.selector);
        vm.prank(bob);
        m.claimBond(id);
        assertEq(m.reserved(), 0);
        _solvent();
    }

    function test_challenge_ownerConfirms_bondGoesToWinnersNotTheVault() public {
        uint256 id = _resolverMarket();
        _post(id, true);
        vm.prank(bob);
        m.challengeResult(id);
        uint256 vaultBefore = m.vaultFree();
        (, EventMarket.State memory s) = m.getMarket(id);
        vm.prank(owner);
        m.ruleOnChallenge(id, true, "x");
        assertEq(m.vaultFree() - vaultBefore, LIMIT + s.totalStake - s.yesShares, "no bond in the vault");
        vm.expectRevert(EventMarket.NothingToClaim.selector);
        vm.prank(bob);
        m.claimBond(id);
        (, uint128 annShares,,) = m.positions(id, ann);
        (, uint128 catShares,,) = m.positions(id, cat);
        assertEq(_claim(id, ann), annShares - m.feeOn(5e6, annShares) + BOND * uint256(annShares) / s.yesShares);
        assertEq(_claim(id, cat), catShares - m.feeOn(3e6, catShares) + BOND * uint256(catShares) / s.yesShares);
        assertLe(m.reserved(), 2, "only rounding dust stays");
        _solvent();
    }

    function test_challenge_confirmedButNobodyWon_bondComesBack() public {
        uint256 id = _create(_resolverTerms());
        _call(id, bob, false, 5e6);
        _post(id, true);
        vm.prank(bob);
        m.challengeResult(id);
        vm.prank(owner);
        m.ruleOnChallenge(id, true, "x");
        vm.prank(bob);
        m.claimBond(id);
        assertEq(m.reserved(), 0);
    }

    function test_challenge_ownerSilent72Hours_exactRefunds() public {
        uint256 id = _resolverMarket();
        _post(id, true);
        vm.prank(bob);
        m.challengeResult(id);
        vm.warp(RESULT + 72 hours - 1);
        _status(id, EventMarket.Status.Challenged);
        vm.warp(RESULT + 72 hours);
        vm.expectRevert(EventMarket.TooLate.selector);
        vm.prank(owner);
        m.ruleOnChallenge(id, true, "x");
        vm.prank(bob);
        m.claimBond(id); // also writes the refund down
        assertEq(_claim(id, ann), 5e6);
        assertEq(_claim(id, bob), 5e6);
        assertEq(_claim(id, cat), 3e6);
        assertEq(m.reserved(), 0);
        assertEq(m.vaultFree(), 100e6);
        _solvent();
    }

    // ---- cancel and deadline ----

    function test_cancel_exactRefunds_onlyBeforeLock() public {
        uint256 id = _resolverMarket();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ann));
        vm.prank(ann);
        m.cancelMarket(id);
        vm.warp(LOCK);
        vm.expectRevert(EventMarket.TooLate.selector);
        vm.prank(owner);
        m.cancelMarket(id);
        vm.warp(LOCK - 1);
        vm.prank(owner);
        m.cancelMarket(id);
        vm.expectRevert(EventMarket.CallsClosed.selector);
        vm.prank(ann);
        m.placeCall(id, true, 1e6, 0);
        vm.expectRevert(abi.encodeWithSelector(EventMarket.WrongStatus.selector, EventMarket.Status.Refunded));
        vm.prank(owner);
        m.cancelMarket(id);
        assertEq(_claim(id, ann), 5e6);
        assertEq(_claim(id, bob), 5e6);
        assertEq(_claim(id, cat), 3e6);
        assertEq(m.vaultFree(), 100e6);
        assertEq(m.reserved(), 0);
    }

    function test_deadline_resolverSilent_exactRefunds() public {
        uint256 id = _resolverMarket();
        vm.warp(DEADLINE);
        _status(id, EventMarket.Status.Open);
        vm.warp(DEADLINE + 1);
        _status(id, EventMarket.Status.Refunded);
        (uint256 paid,,) = m.claimable(id, ann);
        assertEq(paid, 5e6);
        assertEq(_claim(id, ann), 5e6);
        assertEq(_claim(id, bob), 5e6);
        assertEq(_claim(id, cat), 3e6);
        assertEq(m.vaultFree(), 100e6);
    }

    function test_marketsDoNotTouchEachOther() public {
        uint256 a = _resolverMarket();
        uint256 b = _resolverMarket();
        vm.prank(owner);
        m.cancelMarket(a);
        _claim(a, ann);
        assertEq(m.reserved(), 8e6 + LIMIT + 13e6);
        _status(b, EventMarket.Status.Open);
    }

    // ---- reentrancy: a token that calls back ----

    function test_reentrancyIsBlocked() public {
        CallbackUSDC evil = new CallbackUSDC();
        EventMarket em = new EventMarket(address(evil), owner);
        evil.mint(owner, 100e6);
        evil.mint(address(evil), 10e6);
        vm.startPrank(owner);
        evil.approve(address(em), type(uint256).max);
        em.depositVault(100e6);
        em.createMarket(_resolverTerms());
        vm.stopPrank();
        evil.callFrom(em, 1e6);
        vm.prank(owner);
        em.cancelMarket(0);
        evil.arm(em);
        vm.prank(address(evil));
        em.claim(0);
        assertEq(evil.lastError(), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(evil.balanceOf(address(evil)), 10e6);
    }

    // ---- fuzz: a whole market ----

    /// Random calls, any result: the vault never loses more than the limit, everyone is paid what their quote said,
    /// and nothing is left that belongs to a player.
    function testFuzz_wholeMarket(uint256 seed, uint256 limit, uint256 start, uint8 result) public {
        EventMarket.Terms memory t = _resolverTerms();
        t.lossLimit = uint128(_bound(limit, 1e6, 10_000e6));
        t.startYesBps = uint16(_bound(start, 500, 9500));
        t.maxStake = 1_000_000e6;
        usdc.mint(owner, 10_000e6);
        vm.prank(owner);
        m.depositVault(10_000e6);
        uint256 vault0 = m.vaultFree();
        uint256 id = _create(t);

        address[] memory who = new address[](12);
        uint256[] memory quoted = new uint256[](12);
        uint256[] memory staked = new uint256[](12);
        for (uint256 i; i < 40; i++) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            uint256 k = r % 12;
            bool yes = k % 2 == 0;
            who[k] = address(uint160(0x1000 + k));
            uint256 amount = _bound(r >> 8, 500_000, 500_000 + uint256(t.lossLimit) * 2);
            usdc.mint(who[k], amount);
            vm.prank(who[k]);
            usdc.approve(address(m), type(uint256).max);
            try m.quoteCall(id, who[k], yes, amount) returns (uint256 shares, uint256 payout, uint256) {
                assertEq(_call(id, who[k], yes, amount), shares);
                quoted[k] = payout;
                staked[k] += amount;
            } catch (bytes memory e) {
                assertEq(bytes4(e), LmsrMath.PriceTooHigh.selector);
            }
        }

        result = result % 3;
        if (result < 2) {
            _post(id, result == 0);
            vm.warp(RESULT + 24 hours);
        } else {
            vm.warp(DEADLINE + 1);
        }
        m.finalize(id);
        assertGe(m.vaultFree() + t.lossLimit, vault0, "vault lost more than its limit");
        uint256 all = m.vaultFree(); // the owner takes everything they can BEFORE any player claims
        vm.prank(owner);
        m.withdrawVault(owner, all);
        for (uint256 k; k < 12; k++) {
            if (staked[k] == 0) continue;
            if (result == 2) assertEq(_claim(id, who[k]), staked[k]);
            else if ((k % 2 == 0) == (result == 0)) assertEq(_claim(id, who[k]), quoted[k]);
        }
        assertEq(m.reserved(), 0);
        _solvent();
    }
}

/// @dev A token that, when it pays its own address, tries to claim a second time.
contract CallbackUSDC is MockUSDC {
    EventMarket target;
    bytes4 public lastError;

    function arm(EventMarket t) external {
        target = t;
    }

    function callFrom(EventMarket t, uint256 amount) external {
        _approve(address(this), address(t), amount);
        t.placeCall(0, true, amount, 0);
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (address(target) != address(0) && to == address(this)) {
            try target.claim(0) {}
            catch (bytes memory e) {
                lastError = bytes4(e);
            }
        }
    }
}

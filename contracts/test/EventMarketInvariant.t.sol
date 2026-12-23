// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {EventMarket} from "../EventMarket.sol";
import {LmsrMath} from "../LmsrMath.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";
import {MockPriceFeed} from "../mocks/MockPriceFeed.sol";
import {MockUSDC} from "./MockUSDC.sol";

// Random players, a random owner, a random resolver and a random feed act on several markets in any order.
// The handler keeps its own books (g...), so the contract is not checked against its own counters.
// fail_on_revert is on for this file: any revert the handler did not expect fails the run.
contract EventMarketHandler is Test {
    EventMarket public m;
    MockUSDC public usdc;
    MockPriceFeed public feed;
    address public owner = makeAddr("owner");
    address public resolver = makeAddr("resolver");
    address public desk = makeAddr("desk"); // the creator: makes some of the markets, inside its limits
    address[5] public players;

    uint256 constant MAX_MARKETS = 6;

    struct G {
        uint256 limit;
        uint256 bond;
        bool isFeed;
        uint256 lock;
        uint256 result;
        uint256 deadline;
        uint256 staked;
        uint256 yes;
        uint256 no;
        uint256 paid; // everything paid out to players, bonds not counted
        uint256 bondIn;
        uint256 bondOut;
    }

    G[] public g;
    mapping(uint256 => mapping(address => uint256)) public gStake;
    mapping(uint256 => mapping(address => uint256)) public gShares;
    mapping(uint256 => mapping(address => bool)) public gYes;
    mapping(uint256 => mapping(address => bool)) public gClaimed;
    uint256 public deposited;
    uint256 public withdrawn;
    uint80[] public rounds;
    uint256[] public roundAt;
    mapping(bytes32 => uint256) public seen;

    constructor(uint256 start) {
        usdc = new MockUSDC();
        m = new EventMarket(address(usdc), owner);
        feed = new MockPriceFeed(address(this), 8, "TEST PRICES - NOT REAL DATA");
        for (uint256 i; i < 5; i++) {
            players[i] = address(uint160(0xA000 + i));
            vm.prank(players[i]);
            usdc.approve(address(m), type(uint256).max);
        }
        vm.prank(owner);
        usdc.approve(address(m), type(uint256).max);
        vm.startPrank(owner);
        m.setCreator(desk, resolver, EventMarket.CreatorLimits(4, 3, type(uint128).max, type(uint128).max));
        m.setCreatorFeed(address(feed), true);
        vm.stopPrank();
        push(0, 0);
        deposit(200e6);
        // a feed market and a resolver market, with different limits and starting probabilities in each half
        create(0, start == 0 ? 5000 : 7000, start == 0 ? 20e6 : 60e6);
        create(1, start == 0 ? 3000 : 900, start == 0 ? 20e6 : 90e6);
    }

    function count() public view returns (uint256) {
        return g.length;
    }

    function _pick(uint256 seed) internal view returns (uint256) {
        return seed % g.length;
    }

    function _st(uint256 id) internal view returns (EventMarket.Status) {
        return m.currentStatus(id);
    }

    // ---- actions ----

    function wait_(uint256 secs) external {
        vm.warp(block.timestamp + _bound(secs, 1, 30 hours));
    }

    function push(uint256 price, uint256 secs) public {
        vm.warp(block.timestamp + _bound(secs, 0, 2 hours));
        feed.setPrice(int256(_bound(price, 50, 150)));
        (uint80 id,,,,) = feed.latestRoundData();
        rounds.push(id);
        roundAt.push(block.timestamp);
    }

    function deposit(uint256 amount) public {
        amount = _bound(amount, 1, 1_000e6);
        usdc.mint(owner, amount);
        vm.prank(owner);
        m.depositVault(amount);
        deposited += amount;
    }

    /// The owner always tries to take a lot: often everything the contract allows.
    function withdraw(uint256 amount) external {
        uint256 free = m.vaultFree();
        if (free == 0) return;
        amount = amount % 2 == 0 ? free : _bound(amount, 1, free);
        vm.prank(owner);
        m.withdrawVault(owner, amount);
        withdrawn += amount;
        seen["withdraw"]++;
    }

    function create(uint256 a, uint256 b, uint256 c) public {
        if (g.length >= MAX_MARKETS || m.vaultFree() < 1e6) return;
        EventMarket.Terms memory t;
        t.question = "q";
        t.rules = "r";
        t.source = "s";
        t.startYesBps = uint16(_bound(b, 500, 9500));
        t.lossLimit = uint128(_bound(c, 1e6, m.vaultFree() < 100e6 ? m.vaultFree() : 100e6));
        t.maxStake = uint128(_bound(a >> 8, 5e6, 500e6));
        t.lockTime = uint40(block.timestamp + _bound(a >> 16, 1 hours, 4 days));
        t.resultTime = t.lockTime + 1 hours;
        t.deadline = t.resultTime + uint40(_bound(a >> 24, 1 days, 4 days));
        if (a % 2 == 0) {
            t.settlement = EventMarket.Settlement.Feed;
            t.feed = AggregatorV3Interface(address(feed));
            t.strike = 100;
            t.maxPriceAge = 2 days;
        } else {
            t.settlement = EventMarket.Settlement.Resolver;
            t.resolver = resolver;
            t.challengeBond = uint128(_bound(c >> 8, 500_000, 10e6));
        }
        bool byDesk = (a >> 40) % 2 == 0 && m.creatorOpen() < 4 && m.creatorMadeOn(block.timestamp / 1 days) < 3;
        if (byDesk) seen["byDesk"]++;
        vm.prank(byDesk ? desk : owner);
        m.createMarket(t);
        G storage x = g.push();
        x.limit = t.lossLimit;
        x.bond = t.challengeBond;
        x.isFeed = a % 2 == 0;
        x.lock = t.lockTime;
        x.result = t.resultTime;
        x.deadline = t.deadline;
    }

    function call_(uint256 seed, uint256 who, bool yes, uint256 amount) public {
        uint256 id = _pick(seed);
        address p = players[who % 5];
        if (_st(id) != EventMarket.Status.Open || block.timestamp >= g[id].lock) return;
        if (gStake[id][p] != 0) yes = gYes[id][p];
        (EventMarket.Terms memory t,) = m.getMarket(id);
        if (gStake[id][p] + 500_000 > t.maxStake) return;
        amount = _bound(amount, 500_000, t.maxStake - gStake[id][p]);
        try m.quoteCall(id, p, yes, amount) returns (uint256 quoted, uint256, uint256) {
            usdc.mint(p, amount);
            vm.prank(p);
            uint256 shares = m.placeCall(id, yes, amount, quoted);
            assertEq(shares, quoted);
            gStake[id][p] += amount;
            gShares[id][p] += shares;
            gYes[id][p] = yes;
            g[id].staked += amount;
            if (yes) g[id].yes += shares;
            else g[id].no += shares;
            seen["call"]++;
        } catch (bytes memory e) {
            assertEq(bytes4(e), LmsrMath.PriceTooHigh.selector);
            seen["priceLimit"]++;
        }
    }

    /// A second call action, so that runs are mostly calls.
    function callAgain(uint256 seed, uint256 who, bool yes, uint256 amount) external {
        call_(seed, who, yes, amount % 20e6);
    }

    function cancel(uint256 seed) external {
        uint256 id = _pick(seed);
        if (seed % 5 != 0 || _st(id) != EventMarket.Status.Open || block.timestamp >= g[id].lock) return;
        vm.prank(owner);
        m.cancelMarket(id);
        seen["cancel"]++;
    }

    function settleFeed(uint256 seed) external {
        uint256 id = _pick(seed);
        if (!g[id].isFeed || _st(id) != EventMarket.Status.Open || block.timestamp <= g[id].result) return;
        uint256 best = type(uint256).max;
        for (uint256 i; i < rounds.length; i++) {
            if (roundAt[i] <= g[id].result) best = i;
        }
        if (best == type(uint256).max || roundAt[best] + 2 days < g[id].result) return;
        m.settleFromFeed(id, rounds[best]);
        seen["feed"]++;
    }

    function post(uint256 seed, bool yes) external {
        uint256 id = _pick(seed);
        if (g[id].isFeed || _st(id) != EventMarket.Status.Open) return;
        if (block.timestamp < g[id].result) vm.warp(g[id].result);
        vm.prank(resolver);
        m.postResult(id, yes, "e");
        seen["post"]++;
    }

    function challenge(uint256 seed, uint256 who) external {
        uint256 id = _pick(seed);
        address p = players[who % 5];
        if (_st(id) != EventMarket.Status.Proposed || gStake[id][p] == 0) return;
        usdc.mint(p, g[id].bond);
        vm.prank(p);
        m.challengeResult(id);
        g[id].bondIn = g[id].bond;
        seen["challenge"]++;
    }

    function rule(uint256 seed, bool yes) external {
        uint256 id = _pick(seed);
        if (_st(id) != EventMarket.Status.Challenged) return;
        vm.prank(owner);
        m.ruleOnChallenge(id, yes, "e");
        seen["rule"]++;
    }

    function finalize(uint256 seed) external {
        uint256 id = _pick(seed);
        (, EventMarket.State memory s) = m.getMarket(id);
        if (_st(id) == s.status) return;
        m.finalize(id);
        seen["finalize"]++;
    }

    function claim(uint256 seed, uint256 who) external {
        claimFor(_pick(seed), players[who % 5]);
    }

    function claimFor(uint256 id, address p) public {
        (uint256 want, uint256 bondShare) = owed(id, p);
        if (want == 0) return;
        uint256 before = usdc.balanceOf(p);
        vm.prank(p);
        m.claim(id);
        // the exact amount from the handler's own books
        assertEq(usdc.balanceOf(p) - before, want + bondShare, "wrong payout");
        gClaimed[id][p] = true;
        g[id].paid += want;
        g[id].bondOut += bondShare;
        seen[m.currentStatus(id) == EventMarket.Status.Refunded ? bytes32("refundClaim") : bytes32("winClaim")]++;
    }

    function claimBond(uint256 seed) external {
        claimBondFor(_pick(seed));
    }

    function claimBondFor(uint256 id) public {
        if (!bondDue(id)) return;
        (, EventMarket.State memory s) = m.getMarket(id);
        uint256 before = usdc.balanceOf(s.challenger);
        vm.prank(s.challenger);
        m.claimBond(id);
        assertEq(usdc.balanceOf(s.challenger) - before, g[id].bond);
        g[id].bondOut += g[id].bond;
        seen["bond"]++;
    }

    // ---- the handler's own sums ----

    function _bondShared(uint256 id) internal view returns (bool) {
        (, EventMarket.State memory s) = m.getMarket(id);
        if (g[id].bondIn == 0 || !(s.status == EventMarket.Status.Yes || s.status == EventMarket.Status.No)) return false;
        bool yes = s.status == EventMarket.Status.Yes;
        return yes == s.proposedYes && (yes ? g[id].yes : g[id].no) != 0;
    }

    function bondDue(uint256 id) public view returns (bool) {
        EventMarket.Status st = _st(id);
        if (g[id].bondIn == 0 || g[id].bondOut != 0) return false;
        if (st == EventMarket.Status.Refunded) return true;
        return (st == EventMarket.Status.Yes || st == EventMarket.Status.No) && !_bondShared(id);
    }

    /// What `p` must get now: after the fee, and their part of a lost bond.
    function owed(uint256 id, address p) public view returns (uint256 amount, uint256 bondShare) {
        EventMarket.Status st = _st(id);
        if (gClaimed[id][p] || gStake[id][p] == 0) return (0, 0);
        if (st == EventMarket.Status.Refunded) return (gStake[id][p], 0);
        if (st != (gYes[id][p] ? EventMarket.Status.Yes : EventMarket.Status.No)) return (0, 0);
        uint256 profit = gShares[id][p] - gStake[id][p];
        amount = gShares[id][p] - (profit / 50 + (profit % 50 == 0 ? 0 : 1)); // 2 %, rounded up
        if (_bondShared(id)) bondShare = g[id].bond * gShares[id][p] / (gYes[id][p] ? g[id].yes : g[id].no);
    }

    /// The most this market could still have to pay, whatever happens next.
    function worstCase(uint256 id) public view returns (uint256 sum) {
        EventMarket.Status st = _st(id);
        G storage x = g[id];
        if (uint256(st) <= uint256(EventMarket.Status.Challenged)) {
            sum = x.yes > x.no ? x.yes : x.no;
            if (x.staked > sum) sum = x.staked;
            return sum + x.bondIn;
        }
        for (uint256 i; i < 5; i++) {
            (uint256 a, uint256 b) = owed(id, players[i]);
            sum += a + b;
        }
        if (bondDue(id)) sum += x.bond;
    }

    function getG(uint256 id) external view returns (G memory) {
        return g[id];
    }
}

abstract contract EventMarketInvariantBase is Test {
    EventMarketHandler h;
    EventMarket m;
    MockUSDC usdc;

    function _start() internal pure virtual returns (uint256);

    function setUp() public {
        vm.warp(1_800_000_000);
        h = new EventMarketHandler(_start());
        m = h.m();
        usdc = h.usdc();
        targetContract(address(h));
        bytes4[] memory s = new bytes4[](15);
        s[0] = h.wait_.selector;
        s[1] = h.push.selector;
        s[2] = h.deposit.selector;
        s[3] = h.withdraw.selector;
        s[4] = h.create.selector;
        s[5] = h.call_.selector;
        s[6] = h.callAgain.selector;
        s[7] = h.cancel.selector;
        s[8] = h.settleFeed.selector;
        s[9] = h.post.selector;
        s[10] = h.challenge.selector;
        s[11] = h.rule.selector;
        s[12] = h.finalize.selector;
        s[13] = h.claim.selector;
        s[14] = h.claimBond.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: s}));
    }

    /// The creator's open count is exactly its markets that are not written down as final, and never over its limit.
    function invariant_creatorOpenCount() public view {
        EventMarket m = h.m();
        uint256 open;
        for (uint256 i; i < h.count(); i++) {
            (, EventMarket.State memory st) = m.getMarket(i);
            if (m.madeByCreator(i) && uint256(st.status) <= uint256(EventMarket.Status.Challenged)) open++;
        }
        assertEq(m.creatorOpen(), open);
        assertLe(open, 4);
    }

    /// After every step: the money is there for the worst result of every market at once, the vault cannot lose more than
    /// each limit, and the contract's counters match its real balance.
    function invariant_alwaysCovered_andLossLimited() public view virtual {
        uint256 bal = usdc.balanceOf(address(m));
        assertEq(bal, m.vaultFree() + m.reserved(), "counters do not match the balance");
        uint256 worst;
        for (uint256 id; id < h.count(); id++) {
            EventMarketHandler.G memory x = h.getG(id);
            worst += h.worstCase(id);
            assertLe(x.yes, x.staked + x.limit, "YES could cost more than the limit");
            assertLe(x.no, x.staked + x.limit, "NO could cost more than the limit");
            assertLe(x.paid, x.staked + x.limit, "paid out more than the limit allows");
            assertLe(x.bondOut, x.bondIn, "more bond out than in");
        }
        assertGe(m.reserved(), worst, "reserved does not cover the worst case");
    }

    /// At the end of every run: the owner first takes everything the contract allows, then every market ends and every
    /// player claims. Each claim must be exact, and only rounding dust from shared bonds may stay behind.
    function afterInvariant() public {
        _takeAll();
        vm.warp(block.timestamp + 40 days);
        for (uint256 id; id < h.count(); id++) {
            (, EventMarket.State memory s) = m.getMarket(id);
            if (m.currentStatus(id) != s.status) m.finalize(id);
        }
        // proposed or challenged markets became final or refunded by time; the owner is first at the door again
        _takeAll();
        for (uint256 id; id < h.count(); id++) {
            for (uint256 i; i < 5; i++) h.claimFor(id, h.players(i));
            h.claimBondFor(id);
        }
        _takeAll();
        assertLe(usdc.balanceOf(address(m)), 5 * h.count(), "money left behind");
    }

    function _takeAll() internal {
        uint256 free = m.vaultFree();
        if (free == 0) return;
        address owner = h.owner();
        vm.prank(owner);
        m.withdrawVault(owner, free);
    }

    /// The random runs are only worth something if the handler really reaches every path. This drives each one by hand.
    function test_handlerReachesEveryPath() public {
        // market 0 is a feed market, market 1 a resolver market (see the handler's constructor)
        for (uint256 i; i < 5; i++) {
            h.call_(0, i, i % 2 == 0, 5e6);
            h.call_(1, i, i % 2 == 0, 5e6);
        }
        h.create(3, 5000, 10e6); // 2: will be cancelled
        h.create(5, 5000, 10e6); // 3: challenge, no ruling
        h.call_(2, 0, true, 1e6);
        h.call_(3, 0, true, 1e6);
        uint256 n = h.count();
        assertEq(n, 4);
        h.cancel(10); // 10 % 4 == 2 and 10 % 5 == 0
        h.push(100, 0);
        h.post(1, true);
        h.challenge(1, 1);
        h.rule(1, true);
        h.post(3, true);
        h.challenge(3, 0);
        h.wait_(1); // strictly after resultTime
        h.settleFeed(0);
        vm.warp(block.timestamp + 5 days);
        h.finalize(3);
        for (uint256 id; id < n; id++) {
            for (uint256 i; i < 5; i++) h.claim(id, i);
            h.claimBond(id);
        }
        h.withdraw(0);
        bytes32[12] memory all = [
            bytes32("call"), "cancel", "feed", "post", "challenge", "rule", "finalize", "refundClaim", "winClaim", "bond",
            "withdraw", "call"
        ];
        for (uint256 i; i < all.length; i++) assertGt(h.seen(all[i]), 0, string(abi.encodePacked(all[i])));
    }
}

// Two halves of 128 runs, from different starting markets, so Foundry runs them side by side.
// Foundry reads forge-config lines only on the final contract, not on an inherited function: keep them here.
contract EventMarketInvariantTestA is EventMarketInvariantBase {
    function _start() internal pure override returns (uint256) {
        return 0;
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 100
    /// forge-config: default.invariant.fail-on-revert = true
    function invariant_alwaysCovered_andLossLimited() public view override {
        super.invariant_alwaysCovered_andLossLimited();
    }
}

contract EventMarketInvariantTestB is EventMarketInvariantBase {
    function _start() internal pure override returns (uint256) {
        return 1;
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 100
    /// forge-config: default.invariant.fail-on-revert = true
    function invariant_alwaysCovered_andLossLimited() public view override {
        super.invariant_alwaysCovered_andLossLimited();
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";
import {LmsrMath} from "./LmsrMath.sol";

// =============================================================
//  EventMarket: YES / NO questions about the real world
//
//  Players call YES or NO. They buy shares from this contract's own vault, at a price set by a formula (LmsrMath).
//  A share of the right side pays 1 USDC. The vault takes the other side of every call, and can lose at most the
//  market's lossLimit, which is locked in the contract when the market is created.
//
//  Life of a market
//    Open        calls until lockTime; the result can be known from resultTime (at least 1 hour later)
//    Yes / No    final: winners claim, for ever
//    Refunded    final: everyone claims their exact stake back, for ever
//  Settlement.Feed      anyone proves the Chainlink price that was in force at resultTime -> Yes / No
//  Settlement.Resolver  the resolver posts a result with an evidence link -> Proposed
//                       nobody challenges for 24 h -> Yes / No
//                       a player challenges (with a bond) -> Challenged -> the owner rules within 72 h -> Yes / No,
//                       or does nothing -> Refunded
//  No result by the deadline -> Refunded.  Cancelled by the owner before lockTime -> Refunded.
//
//  Where the money is (USDC, 6 decimals; the ERC-20 view of Arc USDC only, never msg.value)
//    vaultFree   the owner's: the only money the owner can withdraw
//    reserved    players': every open market's lossLimit + stakes, and after the end whatever players can still claim
//    The contract's balance is always at least vaultFree + reserved.
//
//  Who can do what
//    owner     everything below, and: withdraw free vault money, rule on challenges, cancel, choose the creator and its limits
//    creator   only createMarket, inside the owner's limits (setCreator). For a server that opens markets by itself: it can
//              never withdraw, rule, cancel, post a result or call. The owner can switch it off at any time.
//    resolver  only postResult, in the markets that name it
// =============================================================

contract EventMarket is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for uint256;

    // ---------------------------------------------------------
    //  Constants
    // ---------------------------------------------------------

    /// @notice Fee on profit only (2 %), taken when a winner claims. No fee on a loss or a refund.
    uint256 public constant FEE_BPS = 200;
    uint256 public constant BPS = 10_000;

    /// @notice The smallest call: 0.50 USDC.
    uint256 public constant MIN_CALL = 500_000;

    /// @notice The starting YES probability must be 5 % to 95 %.
    uint256 public constant MIN_START_BPS = 500;
    uint256 public constant MAX_START_BPS = 9_500;

    /// @notice The loss limit of one market: 1 USDC to 1,000,000 USDC (the range the maths is tested for).
    uint256 public constant MIN_LOSS_LIMIT = 1e6;
    uint256 public constant MAX_LOSS_LIMIT = 1e12;

    /// @notice Calls stop at least this long before the result can be known.
    uint256 public constant MIN_LOCK_GAP = 1 hours;
    /// @notice A result can be at most this far away when a market is created.
    uint256 public constant MAX_RESULT_DELAY = 365 days;
    /// @notice The deadline for a result is this long after resultTime (minimum, maximum).
    uint256 public constant MIN_RESULT_WINDOW = 1 days;
    uint256 public constant MAX_RESULT_WINDOW = 30 days;

    /// @notice How long players can challenge a posted result.
    uint256 public constant CHALLENGE_WINDOW = 24 hours;
    /// @notice How long the owner has to rule on a challenge before everyone is refunded.
    uint256 public constant RULING_WINDOW = 72 hours;
    /// @notice The challenge bond must stay small: 0.50 to 10 USDC.
    uint256 public constant MIN_BOND = 500_000;
    uint256 public constant MAX_BOND = 10e6;

    /// @notice Longest text stored for one field.
    uint256 public constant MAX_TEXT = 1_000;

    // ---------------------------------------------------------
    //  Types
    // ---------------------------------------------------------

    enum Topic { Crypto, AI, EconomyAndMarkets, News }
    enum Settlement { Feed, Resolver }
    enum Status { Open, Proposed, Challenged, Yes, No, Refunded }
    enum RefundReason { Cancelled, NoResultByDeadline, NoRulingInTime }
    enum BondState { None, Held, Returned, SharedWithWinners, Paid }

    /// @notice What the owner chooses when creating a market. None of it can be changed later.
    struct Terms {
        string question;       // the YES / NO question
        string rules;          // exactly what counts as YES
        string source;         // link to the one official source
        Topic topic;
        Settlement settlement;
        uint16 startYesBps;    // starting YES probability, 5000 = 50 %
        uint40 lockTime;       // calls stop at this time
        uint40 resultTime;     // Feed: the price in force at this time decides. Resolver: no result can be posted before it
        uint40 deadline;       // last moment for a result; later everyone can claim a refund
        uint128 lossLimit;     // the most the vault can lose
        uint128 maxStake;      // most one wallet can stake in this market
        // Settlement.Feed only (all zero otherwise)
        AggregatorV3Interface feed;
        int256 strike;         // YES if the price is at or above this, in the feed's decimals
        uint32 maxPriceAge;    // the price must have been updated within this many seconds before resultTime
        // Settlement.Resolver only (all zero otherwise)
        address resolver;
        uint128 challengeBond;
    }

    /// @notice What happened in a market so far.
    struct State {
        Status status;
        bool proposedYes;
        BondState bondState;
        uint40 proposedAt;
        uint40 challengedAt;
        address challenger;
        uint128 yesShares;
        uint128 noShares;
        uint128 totalStake;
        uint256 liquidity;     // the LMSR b (LmsrMath)
        uint80 feedRoundId;    // Feed: the Chainlink round that decided
        int256 feedPrice;
        string evidence;       // Resolver: link posted with the result
        string rulingEvidence; // Resolver: link posted with the owner's ruling
    }

    /// @notice What the creator may do. Its markets also only use feeds and the resolver the owner approved.
    struct CreatorLimits {
        uint16 maxOpen;        // markets it made that are not finished yet
        uint16 maxPerDay;      // new markets per UTC day
        uint128 maxLoss;       // the largest lossLimit of one market
        uint128 maxStake;      // the largest maxStake of one market
    }

    struct Position {
        uint128 stake;
        uint128 shares;
        bool yes;
        bool claimed;
    }

    // ---------------------------------------------------------
    //  Storage
    // ---------------------------------------------------------

    IERC20 public immutable USDC;

    /// @notice Vault money that is not backing any market. The only money the owner can withdraw.
    uint256 public vaultFree;
    /// @notice Money that backs open markets or that players can still claim.
    uint256 public reserved;

    uint256 public marketCount;
    mapping(uint256 => Terms) private _terms;
    mapping(uint256 => State) private _states;
    mapping(uint256 => mapping(address => Position)) public positions;

    /// @notice A second wallet that may create markets, inside creatorLimits. address(0) = switched off.
    address public creator;
    /// @notice The only resolver the creator may name.
    address public creatorResolver;
    CreatorLimits public creatorLimits;
    /// @notice Price feeds the creator may use. Without this list it could name a feed of its own and set the result.
    mapping(address => bool) public creatorFeeds;
    /// @notice Markets made by a creator that are not finished (written down as final) yet.
    uint256 public creatorOpen;
    /// @notice Markets made by a creator on each UTC day (unix time / 1 days).
    mapping(uint256 => uint256) public creatorMadeOn;
    mapping(uint256 => bool) public madeByCreator;

    // ---------------------------------------------------------
    //  Errors
    // ---------------------------------------------------------

    error ZeroAddress();
    error ZeroAmount();
    error RenounceOwnershipDisabled();
    error MarketNotFound(uint256 marketId);
    error BadText();
    error BadStartProbability();
    error BadLossLimit();
    error BadMaxStake();
    error BadTimes();
    error BadFeedSettings();
    error BadResolverSettings();
    error VaultTooSmall(uint256 needed, uint256 free);
    error WrongStatus(Status status);
    error WrongSettlement();
    error CallsClosed();
    error OwnerCannotCall();
    error CallTooSmall();
    error OverWalletLimit(uint256 total, uint256 limit);
    error OneSidePerWallet();
    error SharesBelowMinimum(uint256 shares, uint256 minShares);
    error NoProfitPossible();
    error LossLimitBroken();
    error TooEarly();
    error TooLate();
    error BadFeedRound();
    error NotResolver();
    error NotAPlayer();
    error NothingToFinalize();
    error NothingToClaim();
    error PlayerFundsAtRisk();
    error BadCreatorSettings();
    error CreatorTooManyOpen(uint256 limit);
    error CreatorTooManyToday(uint256 limit);
    error CreatorOverLimit();
    error CreatorNotApproved();

    // ---------------------------------------------------------
    //  Events
    // ---------------------------------------------------------

    event VaultDeposited(address indexed from, uint256 amount);
    event VaultWithdrawn(address indexed to, uint256 amount);
    event MarketCreated(uint256 indexed marketId, Topic indexed topic, Settlement settlement, string question);
    event CallPlaced(uint256 indexed marketId, address indexed player, bool yes, uint256 amount, uint256 shares);
    event ResultPosted(uint256 indexed marketId, bool yes, string evidence);
    event ResultChallenged(uint256 indexed marketId, address indexed challenger, uint256 bond);
    event ChallengeRuled(uint256 indexed marketId, bool yes, bool overturned, string evidence);
    event FeedResult(uint256 indexed marketId, uint80 roundId, int256 price, uint256 updatedAt);
    /// @param backToVault what the vault got back at once; winners' payouts stay reserved
    event MarketFinal(uint256 indexed marketId, Status status, uint256 backToVault);
    event MarketRefunded(uint256 indexed marketId, RefundReason reason);
    event Claimed(uint256 indexed marketId, address indexed player, uint256 paid, uint256 fee, uint256 bondShare);
    event BondReturned(uint256 indexed marketId, address indexed challenger, uint256 amount);
    event CreatorSet(address indexed creator, address indexed resolver, CreatorLimits limits);
    event CreatorFeedSet(address indexed feed, bool allowed);

    // ---------------------------------------------------------
    //  Set-up
    // ---------------------------------------------------------

    constructor(address usdc, address owner_) Ownable(owner_) {
        if (usdc == address(0)) revert ZeroAddress();
        USDC = IERC20(usdc);
    }

    /// @notice Disabled: without an owner nobody could rule on challenges or withdraw the vault.
    function renounceOwnership() public pure override {
        revert RenounceOwnershipDisabled();
    }

    // ---------------------------------------------------------
    //  The vault
    // ---------------------------------------------------------

    /// @notice Add money to the vault. Anyone can, but only the owner can take vault money out: players should not use this.
    function depositVault(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        USDC.safeTransferFrom(msg.sender, address(this), amount);
        vaultFree += amount;
        emit VaultDeposited(msg.sender, amount);
    }

    /// @notice Take out vault money that backs no market. Player money (`reserved`) can never leave this way.
    function withdrawVault(address to, uint256 amount) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (amount > vaultFree) revert VaultTooSmall(amount, vaultFree);
        vaultFree -= amount;
        // Second lock on the same door: even if the counters were wrong, players' money must still be here afterwards.
        if (USDC.balanceOf(address(this)) < reserved + vaultFree + amount) revert PlayerFundsAtRisk();
        USDC.safeTransfer(to, amount);
        emit VaultWithdrawn(to, amount);
    }

    // ---------------------------------------------------------
    //  The creator: a wallet that can only open markets
    // ---------------------------------------------------------

    /// @notice Choose the creator, the resolver its markets must name, and its limits. creator_ = address(0) switches it off.
    ///         The creator's open markets keep counting against maxOpen after a change.
    function setCreator(address creator_, address resolver_, CreatorLimits calldata limits) external onlyOwner {
        if (creator_ != address(0)) {
            if (creator_ == owner() || resolver_ == address(0) || resolver_ == owner() || resolver_ == creator_) revert BadCreatorSettings();
            if (limits.maxOpen == 0 || limits.maxPerDay == 0 || limits.maxLoss < MIN_LOSS_LIMIT || limits.maxStake < MIN_CALL) {
                revert BadCreatorSettings();
            }
        }
        creator = creator_;
        creatorResolver = resolver_;
        creatorLimits = limits;
        emit CreatorSet(creator_, resolver_, limits);
    }

    /// @notice Allow (or stop allowing) the creator to use a price feed.
    function setCreatorFeed(address feed, bool allowed) external onlyOwner {
        if (feed == address(0)) revert ZeroAddress();
        creatorFeeds[feed] = allowed;
        emit CreatorFeedSet(feed, allowed);
    }

    /// @dev Everything a creator's market must keep to, on top of the checks every market gets. Counts the market.
    function _useCreatorLimits(Terms calldata t) private {
        if (msg.sender != creator) revert OwnableUnauthorizedAccount(msg.sender);
        CreatorLimits memory l = creatorLimits;
        uint256 today = block.timestamp / 1 days;
        if (creatorOpen >= l.maxOpen) revert CreatorTooManyOpen(l.maxOpen);
        if (creatorMadeOn[today] >= l.maxPerDay) revert CreatorTooManyToday(l.maxPerDay);
        if (t.lossLimit > l.maxLoss || t.maxStake > l.maxStake) revert CreatorOverLimit();
        if (t.settlement == Settlement.Feed ? !creatorFeeds[address(t.feed)] : t.resolver != creatorResolver) revert CreatorNotApproved();
        creatorOpen++;
        creatorMadeOn[today]++;
        madeByCreator[marketCount] = true;
    }

    // ---------------------------------------------------------
    //  Creating (owner or creator) and cancelling (owner) a market
    // ---------------------------------------------------------

    /// @notice Open a market. Its whole loss limit moves from vaultFree to reserved now, or this fails.
    function createMarket(Terms calldata t) external nonReentrant returns (uint256 marketId) {
        if (msg.sender != owner()) _useCreatorLimits(t);
        _checkText(t.question);
        _checkText(t.rules);
        _checkText(t.source);
        if (t.startYesBps < MIN_START_BPS || t.startYesBps > MAX_START_BPS) revert BadStartProbability();
        if (t.lossLimit < MIN_LOSS_LIMIT || t.lossLimit > MAX_LOSS_LIMIT) revert BadLossLimit();
        if (t.maxStake < MIN_CALL) revert BadMaxStake();
        if (
            t.lockTime <= block.timestamp
                || t.resultTime < uint256(t.lockTime) + MIN_LOCK_GAP
                || t.resultTime > block.timestamp + MAX_RESULT_DELAY
                || t.deadline < uint256(t.resultTime) + MIN_RESULT_WINDOW
                || t.deadline > uint256(t.resultTime) + MAX_RESULT_WINDOW
        ) revert BadTimes();

        if (t.settlement == Settlement.Feed) {
            if (address(t.feed) == address(0) || t.strike <= 0 || t.maxPriceAge == 0) revert BadFeedSettings();
            if (t.resolver != address(0) || t.challengeBond != 0) revert BadFeedSettings();
            (, int256 answer,,,) = t.feed.latestRoundData(); // the feed must be alive
            if (answer <= 0) revert BadFeedSettings();
        } else {
            if (t.resolver == address(0) || t.resolver == owner()) revert BadResolverSettings(); // two separate wallets
            if (t.challengeBond < MIN_BOND || t.challengeBond > MAX_BOND) revert BadResolverSettings();
            if (address(t.feed) != address(0) || t.strike != 0 || t.maxPriceAge != 0) revert BadResolverSettings();
        }

        if (t.lossLimit > vaultFree) revert VaultTooSmall(t.lossLimit, vaultFree);
        vaultFree -= t.lossLimit;
        reserved += t.lossLimit;

        marketId = marketCount++;
        _terms[marketId] = t;
        _states[marketId].liquidity = LmsrMath.liquidity(t.lossLimit, t.startYesBps);
        emit MarketCreated(marketId, t.topic, t.settlement, t.question);
    }

    /// @notice Cancel a market: everyone gets their exact stake back. Only before lockTime, so the owner cannot wait for
    ///         the result and then cancel a market the vault is losing.
    function cancelMarket(uint256 marketId) external onlyOwner nonReentrant {
        (Terms storage t, State storage s) = _load(marketId);
        if (s.status != Status.Open) revert WrongStatus(s.status);
        if (block.timestamp >= t.lockTime) revert TooLate();
        _refund(marketId, t, s, RefundReason.Cancelled);
    }

    // ---------------------------------------------------------
    //  Calling YES or NO
    // ---------------------------------------------------------

    /// @notice What a call would get right now.
    /// @return shares      shares this call buys
    /// @return payoutIfWin what `player` can claim if this side wins, after the fee, for all their calls in this market
    /// @return newPrice    the price of this side after the call (1e18 = 100 %)
    function quoteCall(uint256 marketId, address player, bool yes, uint256 amount)
        external
        view
        returns (uint256 shares, uint256 payoutIfWin, uint256 newPrice)
    {
        (Terms storage t, State storage s) = _load(marketId);
        Position storage p = positions[marketId][player];
        _checkCall(t, s, p, player, yes, amount);
        shares = _shares(t, s, yes, amount);
        uint256 total = p.shares + shares;
        payoutIfWin = total - feeOn(p.stake + amount, total);
        newPrice = yes
            ? LmsrMath.price(s.liquidity, t.startYesBps, s.yesShares + shares, s.noShares)
            : LmsrMath.price(s.liquidity, BPS - t.startYesBps, s.noShares + shares, s.yesShares);
    }

    /// @notice Call YES or NO with `amount` USDC. Approve this contract for `amount` first.
    /// @param  minShares slippage limit: the call fails if other calls moved the price and it would buy fewer shares
    function placeCall(uint256 marketId, bool yes, uint256 amount, uint256 minShares)
        external
        nonReentrant
        returns (uint256 shares)
    {
        (Terms storage t, State storage s) = _load(marketId);
        Position storage p = positions[marketId][msg.sender];
        _checkCall(t, s, p, msg.sender, yes, amount);

        shares = _shares(t, s, yes, amount);
        if (shares < minShares) revert SharesBelowMinimum(shares, minShares);

        p.yes = yes;
        p.stake += amount.toUint128();
        p.shares += shares.toUint128();
        s.totalStake += amount.toUint128();
        if (yes) s.yesShares += shares.toUint128();
        else s.noShares += shares.toUint128();
        reserved += amount;

        // The formula already guarantees this. Checking it with plain whole numbers means that even a mistake in the
        // logarithms could not sell more than the contract holds: both results are always fully covered.
        uint256 pot = uint256(t.lossLimit) + s.totalStake;
        if (s.yesShares > pot || s.noShares > pot) revert LossLimitBroken();

        USDC.safeTransferFrom(msg.sender, address(this), amount);
        emit CallPlaced(marketId, msg.sender, yes, amount, shares);
    }

    function _checkCall(Terms storage t, State storage s, Position storage p, address player, bool yes, uint256 amount)
        private
        view
    {
        if (s.status != Status.Open || block.timestamp >= t.lockTime) revert CallsClosed();
        if (player == owner() || player == t.resolver || player == creator) revert OwnerCannotCall();
        if (amount < MIN_CALL) revert CallTooSmall();
        if (p.stake != 0 && p.yes != yes) revert OneSidePerWallet();
        // Written this way round so that a huge `amount` cannot overflow.
        if (amount > t.maxStake || p.stake + amount > t.maxStake) revert OverWalletLimit(amount, t.maxStake);
    }

    function _shares(Terms storage t, State storage s, bool yes, uint256 amount) private view returns (uint256 shares) {
        shares = yes
            ? LmsrMath.sharesFor(s.liquidity, t.startYesBps, s.yesShares, s.noShares, amount)
            : LmsrMath.sharesFor(s.liquidity, BPS - t.startYesBps, s.noShares, s.yesShares, amount);
        if (shares <= amount) revert NoProfitPossible();
    }

    /// @notice The fee a winner pays: 2 % of the profit, rounded up.
    function feeOn(uint256 stake, uint256 shares) public pure returns (uint256) {
        return shares <= stake ? 0 : ((shares - stake) * FEE_BPS + BPS - 1) / BPS;
    }

    // ---------------------------------------------------------
    //  Settlement A: a Chainlink feed
    // ---------------------------------------------------------

    /// @notice Settle with the price that was in force at resultTime: the last update at or before it. Anyone can call this.
    /// @param  roundId that update. The contract proves it is the last one, so a wrong id only reverts. When the feed moved
    ///         to a new phase (Chainlink replaced its aggregator), only rounds of the feed's current phase are accepted; if
    ///         that makes proof impossible, the market is refunded at the deadline.
    function settleFromFeed(uint256 marketId, uint80 roundId) external nonReentrant {
        (Terms storage t, State storage s) = _load(marketId);
        if (t.settlement != Settlement.Feed) revert WrongSettlement();
        if (s.status != Status.Open) revert WrongStatus(s.status);
        // Strictly after: several Arc blocks can share one timestamp, so an update at resultTime could still come.
        if (block.timestamp <= t.resultTime) revert TooEarly();
        if (block.timestamp > t.deadline) revert TooLate();

        (uint80 latestId,,,,) = t.feed.latestRoundData();
        if (roundId >> 64 != latestId >> 64 || roundId > latestId) revert BadFeedRound();

        (, int256 price,, uint256 updatedAt,) = t.feed.getRoundData(roundId);
        if (updatedAt == 0 || updatedAt > t.resultTime || updatedAt + t.maxPriceAge < t.resultTime || price <= 0) {
            revert BadFeedRound();
        }
        if (roundId != latestId) {
            (,,, uint256 nextAt,) = t.feed.getRoundData(roundId + 1);
            if (nextAt <= t.resultTime) revert BadFeedRound();
        }

        s.feedRoundId = roundId;
        s.feedPrice = price;
        emit FeedResult(marketId, roundId, price, updatedAt);
        _final(marketId, t, s, price >= t.strike);
    }

    // ---------------------------------------------------------
    //  Settlement B: a resolver, then a challenge window
    // ---------------------------------------------------------

    /// @notice The resolver posts the result with a link to the evidence. The 24-hour challenge window starts now.
    function postResult(uint256 marketId, bool yes, string calldata evidence) external nonReentrant {
        (Terms storage t, State storage s) = _load(marketId);
        if (t.settlement != Settlement.Resolver) revert WrongSettlement();
        if (msg.sender != t.resolver) revert NotResolver();
        if (s.status != Status.Open) revert WrongStatus(s.status);
        if (block.timestamp < t.resultTime) revert TooEarly();
        if (block.timestamp > t.deadline) revert TooLate();
        _checkText(evidence);

        s.status = Status.Proposed;
        s.proposedYes = yes;
        s.proposedAt = uint40(block.timestamp);
        s.evidence = evidence;
        emit ResultPosted(marketId, yes, evidence);
    }

    /// @notice Challenge a posted result. Only a player in this market, only within 24 hours, with the market's bond.
    ///         The bond comes back if the owner changes the result or does not rule in time. If the owner confirms the
    ///         result, the bond is shared among the winners; the vault never gets it.
    function challengeResult(uint256 marketId) external nonReentrant {
        (Terms storage t, State storage s) = _load(marketId);
        if (s.status != Status.Proposed) revert WrongStatus(s.status);
        if (block.timestamp >= s.proposedAt + CHALLENGE_WINDOW) revert TooLate();
        if (positions[marketId][msg.sender].stake == 0) revert NotAPlayer();

        s.status = Status.Challenged;
        s.challenger = msg.sender;
        s.challengedAt = uint40(block.timestamp);
        s.bondState = BondState.Held;
        reserved += t.challengeBond;
        USDC.safeTransferFrom(msg.sender, address(this), t.challengeBond);
        emit ResultChallenged(marketId, msg.sender, t.challengeBond);
    }

    /// @notice The owner decides a challenged market, within 72 hours, with a link to the evidence.
    function ruleOnChallenge(uint256 marketId, bool yes, string calldata evidence) external onlyOwner nonReentrant {
        (Terms storage t, State storage s) = _load(marketId);
        if (s.status != Status.Challenged) revert WrongStatus(s.status);
        if (block.timestamp >= s.challengedAt + RULING_WINDOW) revert TooLate();
        _checkText(evidence);

        bool overturned = yes != s.proposedYes;
        uint256 winningShares = yes ? s.yesShares : s.noShares;
        s.bondState = overturned || winningShares == 0 ? BondState.Returned : BondState.SharedWithWinners;
        s.rulingEvidence = evidence;
        emit ChallengeRuled(marketId, yes, overturned, evidence);
        _final(marketId, t, s, yes);
    }

    // ---------------------------------------------------------
    //  The end of a market
    // ---------------------------------------------------------

    /// @notice The status right now, including changes that only needed time to pass.
    function currentStatus(uint256 marketId) public view returns (Status) {
        (Terms storage t, State storage s) = _load(marketId);
        if (s.status == Status.Open && block.timestamp > t.deadline) return Status.Refunded;
        if (s.status == Status.Proposed && block.timestamp >= s.proposedAt + CHALLENGE_WINDOW) {
            return s.proposedYes ? Status.Yes : Status.No;
        }
        if (s.status == Status.Challenged && block.timestamp >= s.challengedAt + RULING_WINDOW) return Status.Refunded;
        return s.status;
    }

    /// @notice Write down a change that only needed time to pass. Anyone can call this; claim() does it too.
    function finalize(uint256 marketId) external nonReentrant {
        if (!_finalizeIfDue(marketId)) revert NothingToFinalize();
    }

    function _finalizeIfDue(uint256 marketId) private returns (bool) {
        Status now_ = currentStatus(marketId);
        (Terms storage t, State storage s) = _load(marketId);
        if (now_ == s.status) return false;
        if (now_ == Status.Refunded) {
            bool noRuling = s.status == Status.Challenged;
            if (noRuling) s.bondState = BondState.Returned;
            _refund(marketId, t, s, noRuling ? RefundReason.NoRulingInTime : RefundReason.NoResultByDeadline);
        } else {
            _final(marketId, t, s, now_ == Status.Yes);
        }
        return true;
    }

    /// @dev YES or NO is final. The winners' full shares stay reserved; only the rest goes back to the vault.
    function _final(uint256 marketId, Terms storage t, State storage s, bool yes) private {
        s.status = yes ? Status.Yes : Status.No;
        if (madeByCreator[marketId]) creatorOpen--;
        uint256 back = uint256(t.lossLimit) + s.totalStake - (yes ? s.yesShares : s.noShares);
        reserved -= back;
        vaultFree += back;
        emit MarketFinal(marketId, s.status, back);
    }

    /// @dev All stakes stay reserved for the players; the untouched loss limit goes back to the vault.
    function _refund(uint256 marketId, Terms storage t, State storage s, RefundReason reason) private {
        s.status = Status.Refunded;
        if (madeByCreator[marketId]) creatorOpen--;
        reserved -= t.lossLimit;
        vaultFree += t.lossLimit;
        emit MarketRefunded(marketId, reason);
        emit MarketFinal(marketId, Status.Refunded, t.lossLimit);
    }

    // ---------------------------------------------------------
    //  Claiming (no time limit)
    // ---------------------------------------------------------

    /// @notice What `player` can claim now (without a returned bond).
    /// @return paid      USDC the player gets, bondShare included
    /// @return fee       2 % of the profit, already taken off
    /// @return bondShare the player's part of a lost challenge bond, included in `paid`
    function claimable(uint256 marketId, address player)
        public
        view
        returns (uint256 paid, uint256 fee, uint256 bondShare)
    {
        Status status = currentStatus(marketId);
        Position storage p = positions[marketId][player];
        if (p.stake == 0 || p.claimed) return (0, 0, 0);
        if (status == Status.Refunded) return (p.stake, 0, 0);
        if (!(status == Status.Yes && p.yes) && !(status == Status.No && !p.yes)) return (0, 0, 0);

        fee = feeOn(p.stake, p.shares);
        State storage s = _states[marketId];
        if (s.bondState == BondState.SharedWithWinners) {
            bondShare = uint256(_terms[marketId].challengeBond) * p.shares / (p.yes ? s.yesShares : s.noShares);
        }
        paid = p.shares - fee + bondShare;
    }

    /// @notice Claim a payout or a refund. Claims never expire.
    function claim(uint256 marketId) external nonReentrant returns (uint256 paid) {
        _finalizeIfDue(marketId);
        uint256 fee;
        uint256 bondShare;
        (paid, fee, bondShare) = claimable(marketId, msg.sender);
        if (paid == 0) revert NothingToClaim();

        positions[marketId][msg.sender].claimed = true;
        reserved -= paid + fee;
        vaultFree += fee;
        USDC.safeTransfer(msg.sender, paid);
        emit Claimed(marketId, msg.sender, paid, fee, bondShare);
    }

    /// @notice The challenger takes the bond back, when it is due back. Never expires.
    function claimBond(uint256 marketId) external nonReentrant {
        _finalizeIfDue(marketId);
        State storage s = _states[marketId];
        if (msg.sender != s.challenger || s.bondState != BondState.Returned) revert NothingToClaim();
        uint256 bond = _terms[marketId].challengeBond;
        s.bondState = BondState.Paid;
        reserved -= bond;
        USDC.safeTransfer(msg.sender, bond);
        emit BondReturned(marketId, msg.sender, bond);
    }

    // ---------------------------------------------------------
    //  Reading
    // ---------------------------------------------------------

    /// @notice Everything about a market. `state.status` is what is written down; see currentStatus() for right now.
    function getMarket(uint256 marketId) external view returns (Terms memory terms, State memory state) {
        (Terms storage t, State storage s) = _load(marketId);
        return (t, s);
    }

    /// @notice The YES price now, 1e18 = 100 %. The NO price is 1e18 minus this.
    function yesPrice(uint256 marketId) external view returns (uint256) {
        (Terms storage t, State storage s) = _load(marketId);
        return LmsrMath.price(s.liquidity, t.startYesBps, s.yesShares, s.noShares);
    }

    function _load(uint256 marketId) private view returns (Terms storage t, State storage s) {
        if (marketId >= marketCount) revert MarketNotFound(marketId);
        t = _terms[marketId];
        s = _states[marketId];
    }

    function _checkText(string calldata text) private pure {
        if (bytes(text).length == 0 || bytes(text).length > MAX_TEXT) revert BadText();
    }
}

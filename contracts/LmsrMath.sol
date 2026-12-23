// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FixedPointMathLib} from "solady/utils/FixedPointMathLib.sol";

/// @title  LmsrMath
/// @notice The pricing maths for EventMarket: an LMSR (logarithmic market scoring rule) market maker for YES / NO shares.
///
/// The LMSR in one paragraph. `b` (the liquidity) says how slowly the price moves. With YES shares y and NO shares n sold,
/// and a starting YES probability p0, the vault has collected
///
///     C(y, n) = b * ln( p0 * e^(y/b) + (1 - p0) * e^(n/b) )
///
/// and the YES price is  p0 * e^(y/b) / ( p0 * e^(y/b) + (1 - p0) * e^(n/b) ).
/// A winning share pays 1, so if YES wins the vault loses y - C <= b * ln(1/p0), and if NO wins at most b * ln(1/(1-p0)).
/// Choosing b = lossLimit / ln(1 / min(p0, 1 - p0)) makes the worst case exactly the loss limit.
///
/// Spending m on a side whose price is p buys   s = b * ln( 1 + (e^(m/b) - 1) / p )   shares, and
/// 1/p = 1 + r * e^((other - same)/b)  where r = (1 - pStart) / pStart for that side.
///
/// Rounding: every step below rounds so that the player gets FEWER shares, never more. Solady's exp and ln are accurate to
/// about 1 part in 1e18 but do not promise a rounding direction, so ERR margins (far bigger than their error, far smaller
/// than one USDC base unit) are taken off as well.
library LmsrMath {
    using FixedPointMathLib for uint256;

    uint256 internal constant WAD = 1e18;
    uint256 internal constant BPS = 10_000;

    /// @dev Absolute safety margin on ln results (WAD units).
    uint256 internal constant LN_ERR = 1_000;
    /// @dev Relative safety margin on exp results: 1 part in 1e15 (plus 1 unit).
    uint256 internal constant EXP_ERR_DIV = 1e15;

    /// @dev A call may not push its side's price above 99 %. Largest (amount / b) that could ever pass: ln(99) < 5.
    uint256 internal constant MAX_SPEND_WAD = 5e18;
    /// @dev Price <= 99 % means (1 - price) / price >= 1/99 (rounded up).
    uint256 internal constant MIN_ODDS_AGAINST = 10_101_010_101_010_102;

    /// @notice Thrown when a call would push the price of its side above 99 %.
    error PriceTooHigh();

    /// @notice b, in USDC base units times 1e18, rounded down (a smaller b means a smaller worst case).
    function liquidity(uint256 lossLimit, uint256 startYesBps) internal pure returns (uint256 b) {
        uint256 small = startYesBps < BPS - startYesBps ? startYesBps : BPS - startYesBps;
        // small is 500..5000, so the ratio is 2e18..20e18.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 lnUp = uint256(FixedPointMathLib.lnWad(int256((BPS * WAD).divUp(small)))) + LN_ERR;
        b = lossLimit.fullMulDiv(WAD * WAD, lnUp);
    }

    /// @notice (1 - price) / price of one side, WAD, rounded down.
    /// @param  startBps  that side's starting probability
    /// @param  same      shares of that side sold so far
    /// @param  other     shares of the other side sold so far
    function oddsAgainst(uint256 b, uint256 startBps, uint256 same, uint256 other) internal pure returns (uint256) {
        uint256 r = (BPS - startBps) * WAD / startBps;
        int256 z;
        // The price limit keeps |other - same| / b below ln(99) + ln(19) < 8, so these casts are safe.
        // forge-lint: disable-start(unsafe-typecast)
        if (other >= same) z = int256((other - same).fullMulDiv(WAD * WAD, b));
        else z = -int256((same - other).fullMulDivUp(WAD * WAD, b));
        // forge-lint: disable-end(unsafe-typecast)
        return r.fullMulDiv(_expDown(z), WAD);
    }

    /// @notice The side's price now, WAD (1e18 = 100 %). For display; it is not used to pay anyone.
    function price(uint256 b, uint256 startBps, uint256 same, uint256 other) internal pure returns (uint256) {
        return WAD.fullMulDiv(WAD, WAD + oddsAgainst(b, startBps, same, other));
    }

    /// @notice Shares bought by spending `amount` on one side, rounded down. Reverts above the 99 % price limit.
    function sharesFor(uint256 b, uint256 startBps, uint256 same, uint256 other, uint256 amount)
        internal
        pure
        returns (uint256 shares)
    {
        uint256 u = amount.fullMulDiv(WAD * WAD, b);
        if (u > MAX_SPEND_WAD) revert PriceTooHigh();

        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 e = _expDown(int256(u));
        if (e <= WAD) return 0;
        uint256 inversePrice = WAD + oddsAgainst(b, startBps, same, other);
        uint256 y = WAD + (e - WAD).fullMulDiv(inversePrice, WAD);
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 l = uint256(FixedPointMathLib.lnWad(int256(y)));
        if (l <= LN_ERR) return 0;
        shares = (l - LN_ERR).fullMulDiv(b, WAD * WAD);

        if (oddsAgainst(b, startBps, same + shares, other) < MIN_ODDS_AGAINST) revert PriceTooHigh();
    }

    /// @dev e^x, never above the true value.
    function _expDown(int256 x) private pure returns (uint256 e) {
        // expWad never returns a negative number.
        // forge-lint: disable-next-line(unsafe-typecast)
        e = uint256(FixedPointMathLib.expWad(x));
        uint256 margin = e / EXP_ERR_DIV + 1;
        e = e > margin ? e - margin : 0;
    }
}

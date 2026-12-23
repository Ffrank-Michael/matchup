// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {FixedPointMathLib} from "solady/utils/FixedPointMathLib.sol";
import {LmsrMath} from "../LmsrMath.sol";

/// @notice Reference e^x with 36 decimals, written only for these tests (Taylor series), so that LmsrMath is checked
///         against maths that does not come from the library it uses.
library RefMath {
    using FixedPointMathLib for uint256; // only fullMulDiv, a whole-number multiply and divide
    uint256 internal constant ONE = 1e36;

    /// @dev e^(num * 1e18 / b), for num in USDC units and b as LmsrMath stores it
    function expOver(int256 num, uint256 b) internal pure returns (uint256) {
        uint256 a = uint256(num < 0 ? -num : num);
        uint256 x = a.fullMulDiv(1e54, b) / 1024;
        uint256 sum = ONE;
        uint256 term = ONE;
        for (uint256 i = 1; i < 30 && term != 0; i++) {
            term = term.fullMulDiv(x, ONE) / i;
            sum += term;
        }
        for (uint256 i; i < 10; i++) sum = sum.fullMulDiv(sum, ONE);
        return num < 0 ? ONE.fullMulDiv(ONE, sum) : sum;
    }
}

contract LmsrMathTest is Test {
    using FixedPointMathLib for uint256;

    uint256 constant ONE = 1e36;

    function sharesExt(uint256 b, uint256 bps, uint256 same, uint256 other, uint256 amount) external pure returns (uint256) {
        return LmsrMath.sharesFor(b, bps, same, other, amount);
    }

    /// Any reachable state: a loss limit, a starting probability, and sold shares that put the price at 1 % to 99 %.
    function _state(uint256 seedL, uint256 seedP, uint256 seedPrice, uint256 seedBase)
        internal
        pure
        returns (uint256 b, uint256 bps, uint256 same, uint256 other)
    {
        uint256 limit = _bound(seedL, 1e6, 1e12);
        bps = _bound(seedP, 500, 9500);
        b = LmsrMath.liquidity(limit, bps);
        uint256 now_ = _bound(seedPrice, 101, 9_890);
        int256 lnOdds = FixedPointMathLib.lnWad(int256((10_000 - now_) * 1e18 / now_))
            - FixedPointMathLib.lnWad(int256((10_000 - bps) * 1e18 / bps));
        uint256 gap = uint256(lnOdds < 0 ? -lnOdds : lnOdds).fullMulDiv(b, 1e36);
        uint256 base = _bound(seedBase, 0, limit * 100);
        (same, other) = lnOdds < 0 ? (base + gap, base) : (base, base + gap);
    }

    function test_ref_knownValues() public pure {
        // e and 1/e to 30+ digits
        assertApproxEqAbs(RefMath.expOver(1e6, 1e24), 2718281828459045235360287471352662498, 1e6);
        assertApproxEqAbs(RefMath.expOver(-1e6, 1e24), 367879441171442321595523770161460867, 1e6);
    }

    /// The main rounding proof: the exact price of the shares is never more than what the player paid, and the player is
    /// never short-changed by more than 2 units (0.000002 USDC).
    /// forge-config: default.fuzz.runs = 20000
    function testFuzz_sharesNeverFavourThePlayer(uint256 l, uint256 p, uint256 pr, uint256 base, uint256 amount) public view {
        (uint256 b, uint256 bps, uint256 same, uint256 other) = _state(l, p, pr, base);
        amount = _bound(amount, 500_000, 500_000 + b / 1e18 * 5);
        try this.sharesExt(b, bps, same, other, amount) returns (uint256 s) {
            assertGt(s, amount, "a winning share must be worth more than it cost");
            // exact rule: start * (e^(s/b) - 1) <= (e^(m/b) - 1) * (start + (1 - start) * e^((other - same)/b))
            uint256 paid = (RefMath.expOver(int256(amount), b) - ONE).fullMulDiv(
                bps * ONE + (10_000 - bps) * RefMath.expOver(int256(other) - int256(same), b), ONE
            );
            assertLe(bps * (RefMath.expOver(int256(s), b) - ONE), paid, "player got too many shares");
            assertGt(bps * (RefMath.expOver(int256(s + 2), b) - ONE), paid, "player got too few shares");
        } catch (bytes memory e) {
            assertEq(bytes4(e), LmsrMath.PriceTooHigh.selector);
        }
    }

    /// b is never big enough for the worst case to pass the loss limit: b * ln(1 / smaller probability) <= limit.
    function testFuzz_liquidityKeepsTheLossLimit(uint256 l, uint256 p) public pure {
        l = _bound(l, 1e6, 1e12);
        p = _bound(p, 500, 9500);
        uint256 small = p < 5000 ? p : 10_000 - p;
        uint256 b = LmsrMath.liquidity(l, p);
        assertGe(RefMath.expOver(int256(l), b) * small, 10_000 * ONE - 1e12);
        // and it is not needlessly small
        assertLe(RefMath.expOver(int256(l) - 1, b) * small, 10_000 * ONE);
    }

    /// No call can end above 99 %.
    function testFuzz_priceLimit(uint256 l, uint256 p, uint256 pr, uint256 base, uint256 amount) public view {
        (uint256 b, uint256 bps, uint256 same, uint256 other) = _state(l, p, pr, base);
        amount = _bound(amount, 500_000, type(uint128).max);
        try this.sharesExt(b, bps, same, other, amount) returns (uint256 s) {
            assertLe(LmsrMath.price(b, bps, same + s, other), 0.99e18);
        } catch (bytes memory e) {
            assertEq(bytes4(e), LmsrMath.PriceTooHigh.selector);
        }
    }

    function test_price_startsAtTheStartingProbability() public pure {
        for (uint256 p = 500; p <= 9500; p += 500) {
            assertApproxEqAbs(LmsrMath.price(LmsrMath.liquidity(5e6, p), p, 0, 0), p * 1e14, 1e6);
        }
    }

    /// The same price moves as scripts/simulate-vault.mjs prints and docs/REAL_WORLD_PLAN.md shows (start 50 %).
    function test_priceMovesOfTheSimulation() public pure {
        uint256[3] memory calls = [uint256(1e6), 5e6, 10e6];
        uint256[3] memory limit5 = [uint256(0.5647e18), 0.75e18, 0.875e18];
        uint256[3] memory limit20 = [uint256(0.517e18), 0.5796e18, 0.6464e18];
        for (uint256 i; i < 3; i++) {
            _checkMove(5e6, calls[i], limit5[i]);
            _checkMove(20e6, calls[i], limit20[i]);
        }
    }

    function _checkMove(uint256 limit, uint256 amount, uint256 want) internal pure {
        uint256 b = LmsrMath.liquidity(limit, 5000);
        uint256 s = LmsrMath.sharesFor(b, 5000, 0, 0, amount);
        assertApproxEqAbs(LmsrMath.price(b, 5000, s, 0), want, 0.0001e18);
    }

    /// Worked by hand: limit 5, start 50 %: b = 5 / ln 2 = 7.213475...; 1 USDC buys b * ln(1 + 2 (e^(1/b) - 1)) = 1.878098...
    function test_handWorkedExample() public pure {
        uint256 b = LmsrMath.liquidity(5e6, 5000);
        assertApproxEqAbs(b / 1e18, 7_213_475, 1);
        uint256 s = LmsrMath.sharesFor(b, 5000, 0, 0, 1e6);
        assertApproxEqAbs(s, 1_878_098, 1);
    }
}

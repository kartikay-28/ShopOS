package com.shopos.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class ReturnCalculatorTest {
    @Test
    void sequentialOneUnitReturnsSumToOriginalWithCumulativeRounding() {
        BigDecimal qty = new BigDecimal("3.000");
        BigDecimal one = BigDecimal.ONE;
        BigDecimal taxable = new BigDecimal("100.00");
        BigDecimal zero = BigDecimal.ZERO;

        var r1 = ReturnCalculator.calculate(
                List.of(new ReturnCalculator.Line(qty, BigDecimal.ZERO, one, taxable, zero, zero)),
                false, taxable, BigDecimal.ZERO);
        var r2 = ReturnCalculator.calculate(
                List.of(new ReturnCalculator.Line(qty, one, one, taxable, zero, zero)),
                false, taxable, r1.refundTotal());
        var r3 = ReturnCalculator.calculate(
                List.of(new ReturnCalculator.Line(qty, new BigDecimal("2"), one, taxable, zero, zero)),
                true, taxable, r1.refundTotal().add(r2.refundTotal()));

        assertThat(r1.refundTotal()).isEqualByComparingTo("33.33");
        assertThat(r2.refundTotal()).isEqualByComparingTo("33.34");
        assertThat(r3.refundTotal()).isEqualByComparingTo("33.33");
    }

    @Test
    void capsRefundAtRemainingGrandTotalWhenInvoiceHadRoundOff() {
        BigDecimal grandTotal = new BigDecimal("100.00");

        var first = ReturnCalculator.calculate(
                List.of(new ReturnCalculator.Line(
                        BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE,
                        new BigDecimal("100.10"), BigDecimal.ZERO, BigDecimal.ZERO)),
                false, grandTotal, BigDecimal.ZERO);
        assertThat(first.refundTotal()).isEqualByComparingTo("100.00");

        var second = ReturnCalculator.calculate(
                List.of(new ReturnCalculator.Line(
                        BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE,
                        new BigDecimal("0.30"), BigDecimal.ZERO, BigDecimal.ZERO)),
                true, grandTotal, first.refundTotal());
        assertThat(second.refundTotal()).isEqualByComparingTo("0.00");
        assertThat(second.roundOff()).isEqualByComparingTo("-0.30");
    }
}

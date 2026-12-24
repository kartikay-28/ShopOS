package com.shopos.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.shopos.common.model.DiscountType;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class InvoiceCalculatorTest {
    private static InvoiceCalculator.LineInput line(int no, String price, String qty, String discount,
                                                      String rate, boolean inclusive) {
        return new InvoiceCalculator.LineInput(no, new BigDecimal(price), new BigDecimal(qty),
                new BigDecimal(discount), new BigDecimal(rate), inclusive);
    }

    @Test
    void matchesThePrdWorkedExample() {
        var totals = InvoiceCalculator.calculate(
                List.of(line(1, "265", "2", "0", "5", true), line(2, "120", "1", "10", "18", true)),
                DiscountType.AMOUNT, new BigDecimal("20"), true, true);
        assertThat(totals.subtotal()).isEqualByComparingTo("650.00");
        assertThat(totals.taxableAmount()).isEqualByComparingTo("579.30");
        assertThat(totals.cgstAmount()).isEqualByComparingTo("20.36");
        assertThat(totals.sgstAmount()).isEqualByComparingTo("20.34");
        assertThat(totals.grandTotal()).isEqualByComparingTo("620.00");
        assertThat(totals.lines().get(0).billDiscountShare()).isEqualByComparingTo("16.56");
        assertThat(totals.lines().get(1).billDiscountShare()).isEqualByComparingTo("3.44");
    }

    @Test
    void handlesExclusiveTaxFractionalQuantitiesAndPercentDiscount() {
        var totals = InvoiceCalculator.calculate(
                List.of(line(1, "100.00", "1.500", "0", "18", false),
                        line(2, "50.00", "2.000", "10.00", "5", false)),
                DiscountType.PERCENT, new BigDecimal("10"), true, false);

        // net1 = 150.00, net2 = 90.00, netSum = 240.00, billDiscount = 24.00 (15.00 + 9.00)
        assertThat(totals.subtotal()).isEqualByComparingTo("250.00");
        assertThat(totals.lineDiscountTotal()).isEqualByComparingTo("10.00");
        assertThat(totals.billDiscountAmount()).isEqualByComparingTo("24.00");
        assertThat(totals.lines().get(0).taxableAmount()).isEqualByComparingTo("135.00");
        assertThat(totals.lines().get(0).cgstAmount()).isEqualByComparingTo("12.15");
        assertThat(totals.lines().get(0).sgstAmount()).isEqualByComparingTo("12.15");
        assertThat(totals.lines().get(0).lineTotal()).isEqualByComparingTo("159.30");
        assertThat(totals.lines().get(1).taxableAmount()).isEqualByComparingTo("81.00");
        assertThat(totals.lines().get(1).cgstAmount()).isEqualByComparingTo("2.03");
        assertThat(totals.lines().get(1).sgstAmount()).isEqualByComparingTo("2.02");
        assertThat(totals.lines().get(1).lineTotal()).isEqualByComparingTo("85.05");
        assertThat(totals.grandTotal()).isEqualByComparingTo("244.35");
        assertThat(totals.roundOff()).isEqualByComparingTo("0.00");
    }

    @Test
    void appliesZeroTaxForUnregisteredShops() {
        var totals = InvoiceCalculator.calculate(
                List.of(line(1, "100.00", "1", "0", "18", false)),
                null, null, false, true);
        assertThat(totals.taxableAmount()).isEqualByComparingTo("100.00");
        assertThat(totals.taxAmount()).isEqualByComparingTo("0.00");
        assertThat(totals.grandTotal()).isEqualByComparingTo("100.00");
        assertThat(totals.lines().getFirst().taxRate()).isEqualByComparingTo("0.00");
    }

    @Test
    void rejectsExcessiveDiscounts() {
        assertThatThrownBy(() -> InvoiceCalculator.calculate(
                List.of(line(1, "50", "1", "60", "5", true)),
                null, null, true, true))
                .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> InvoiceCalculator.calculate(
                List.of(line(1, "50", "1", "0", "5", true)),
                DiscountType.AMOUNT, new BigDecimal("60"), true, true))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

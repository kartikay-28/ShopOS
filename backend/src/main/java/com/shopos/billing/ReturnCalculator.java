package com.shopos.billing;

import com.shopos.common.util.Money;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

public final class ReturnCalculator {
    /** One invoice line being returned. taxable/cgst/sgst are the ORIGINAL line values. */
    public record Line(BigDecimal quantity, BigDecimal returnedQuantity, BigDecimal returnQuantity,
            BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount) {}

    public record Amounts(BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount,
            BigDecimal lineTotal) {}

    public record Result(List<Amounts> lines, BigDecimal taxableAmount, BigDecimal cgstAmount,
            BigDecimal sgstAmount, BigDecimal taxAmount, BigDecimal roundOff, BigDecimal refundTotal) {}

    private ReturnCalculator() {}

    public static Result calculate(List<Line> lines, boolean emptiesInvoice, BigDecimal grandTotal,
                                   BigDecimal previouslyRefunded) {
        List<Amounts> out = new ArrayList<>(lines.size());
        BigDecimal taxable = Money.ZERO;
        BigDecimal cgst = Money.ZERO;
        BigDecimal sgst = Money.ZERO;
        for (Line l : lines) {
            BigDecimal t = portion(l.taxableAmount(), l);
            BigDecimal c = portion(l.cgstAmount(), l);
            BigDecimal s = portion(l.sgstAmount(), l);
            out.add(new Amounts(t, c, s, t.add(c).add(s)));
            taxable = taxable.add(t);
            cgst = cgst.add(c);
            sgst = sgst.add(s);
        }
        BigDecimal lineSum = taxable.add(cgst).add(sgst);
        BigDecimal remaining = grandTotal.subtract(previouslyRefunded);
        // The last return pays exactly what is left; earlier ones can never pay more than that.
        BigDecimal refund = emptiesInvoice ? remaining : lineSum.min(remaining);
        return new Result(List.copyOf(out), taxable, cgst, sgst, cgst.add(sgst),
                refund.subtract(lineSum), refund);
    }

    /** Cumulative rounding: parts always add up to the original and are never negative. */
    private static BigDecimal portion(BigDecimal value, Line l) {
        BigDecimal after = value.multiply(l.returnedQuantity().add(l.returnQuantity()))
                .divide(l.quantity(), 2, RoundingMode.HALF_UP);
        BigDecimal before = value.multiply(l.returnedQuantity())
                .divide(l.quantity(), 2, RoundingMode.HALF_UP);
        return after.subtract(before);
    }
}

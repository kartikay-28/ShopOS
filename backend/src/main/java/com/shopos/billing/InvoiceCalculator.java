package com.shopos.billing;

import com.shopos.common.model.DiscountType;
import com.shopos.common.util.Money;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public final class InvoiceCalculator {
    private static final BigDecimal HUNDRED = new BigDecimal("100");

    public record LineInput(int lineNo, BigDecimal unitPrice, BigDecimal quantity,
            BigDecimal lineDiscountAmount, BigDecimal taxRate, boolean taxInclusive) {}

    public record LineResult(int lineNo, BigDecimal grossAmount, BigDecimal lineDiscountAmount,
            BigDecimal billDiscountShare, BigDecimal taxRate, BigDecimal taxableAmount,
            BigDecimal cgstAmount, BigDecimal sgstAmount, BigDecimal lineTotal) {}

    public record Totals(List<LineResult> lines, BigDecimal subtotal, BigDecimal lineDiscountTotal,
            BigDecimal billDiscountAmount, BigDecimal taxableAmount, BigDecimal cgstAmount,
            BigDecimal sgstAmount, BigDecimal taxAmount, BigDecimal roundOff, BigDecimal grandTotal) {}

    private InvoiceCalculator() {}

    /** discountType may be null (no bill discount). Throws IllegalArgumentException on bad discounts. */
    public static Totals calculate(List<LineInput> lines, DiscountType discountType, BigDecimal discountValue,
                                   boolean taxApplies, boolean roundOffToRupee) {
        int n = lines.size();
        BigDecimal[] gross = new BigDecimal[n];
        BigDecimal[] net = new BigDecimal[n];
        BigDecimal netSum = Money.ZERO;
        for (int i = 0; i < n; i++) {
            LineInput in = lines.get(i);
            gross[i] = Money.round2(in.unitPrice().multiply(in.quantity()));
            net[i] = gross[i].subtract(Money.round2(in.lineDiscountAmount()));
            if (net[i].signum() < 0) {
                throw new IllegalArgumentException("Line discount exceeds line amount");
            }
            netSum = netSum.add(net[i]);
        }
        BigDecimal billDiscount = Money.ZERO;
        if (discountType == DiscountType.AMOUNT) {
            billDiscount = Money.round2(discountValue);
        } else if (discountType == DiscountType.PERCENT) {
            billDiscount = netSum.multiply(discountValue).divide(HUNDRED, 2, RoundingMode.HALF_UP);
        }
        if (billDiscount.signum() < 0 || billDiscount.compareTo(netSum) > 0) {
            throw new IllegalArgumentException("Bill discount must be between 0 and the bill amount");
        }
        BigDecimal[] share = apportion(billDiscount, net, netSum);

        List<LineResult> results = new ArrayList<>(n);
        BigDecimal subtotal = Money.ZERO;
        BigDecimal lineDiscounts = Money.ZERO;
        BigDecimal taxable = Money.ZERO;
        BigDecimal cgst = Money.ZERO;
        BigDecimal sgst = Money.ZERO;
        BigDecimal total = Money.ZERO;
        for (int i = 0; i < n; i++) {
            LineInput in = lines.get(i);
            BigDecimal rate = taxApplies ? in.taxRate() : BigDecimal.ZERO;
            BigDecimal d = net[i].subtract(share[i]);
            BigDecimal lineTaxable;
            BigDecimal tax;
            BigDecimal lineTotal;
            if (in.taxInclusive()) {
                lineTaxable = d.multiply(HUNDRED).divide(HUNDRED.add(rate), 2, RoundingMode.HALF_UP);
                tax = d.subtract(lineTaxable);
                lineTotal = d;
            } else {
                lineTaxable = d;
                tax = d.multiply(rate).divide(HUNDRED, 2, RoundingMode.HALF_UP);
                lineTotal = d.add(tax);
            }
            BigDecimal lineCgst = tax.divide(new BigDecimal("2"), 2, RoundingMode.HALF_UP);
            BigDecimal lineSgst = tax.subtract(lineCgst);
            BigDecimal lineDiscount = Money.round2(in.lineDiscountAmount());
            results.add(new LineResult(in.lineNo(), gross[i], lineDiscount, share[i], Money.round2(rate),
                    lineTaxable, lineCgst, lineSgst, lineTotal));
            subtotal = subtotal.add(gross[i]);
            lineDiscounts = lineDiscounts.add(lineDiscount);
            taxable = taxable.add(lineTaxable);
            cgst = cgst.add(lineCgst);
            sgst = sgst.add(lineSgst);
            total = total.add(lineTotal);
        }
        BigDecimal grand = roundOffToRupee ? total.setScale(0, RoundingMode.HALF_UP).setScale(2) : total;
        return new Totals(List.copyOf(results), subtotal, lineDiscounts, billDiscount, taxable, cgst, sgst,
                cgst.add(sgst), grand.subtract(total), grand);
    }

    private static BigDecimal[] apportion(BigDecimal discount, BigDecimal[] net, BigDecimal netSum) {
        int n = net.length;
        BigDecimal[] share = new BigDecimal[n];
        if (netSum.signum() == 0) {
            Arrays.fill(share, Money.ZERO);
            return share;
        }
        BigDecimal[] remainder = new BigDecimal[n];
        BigDecimal assigned = Money.ZERO;
        for (int i = 0; i < n; i++) {
            BigDecimal numerator = discount.multiply(net[i]);
            share[i] = numerator.divide(netSum, 2, RoundingMode.DOWN);
            remainder[i] = numerator.subtract(share[i].multiply(netSum));
            assigned = assigned.add(share[i]);
        }
        int leftoverPaise = discount.subtract(assigned).movePointRight(2).intValueExact();
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            order.add(i);
        }
        order.sort((a, b) -> {
            int byRemainder = remainder[b].compareTo(remainder[a]);
            return byRemainder != 0 ? byRemainder : Integer.compare(a, b);
        });
        for (int k = 0; k < leftoverPaise; k++) {
            int i = order.get(k);
            share[i] = share[i].add(new BigDecimal("0.01"));
        }
        return share;
    }
}

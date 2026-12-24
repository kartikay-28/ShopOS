package com.shopos.billing;

import com.shopos.billing.dto.PaymentDetails;
import com.shopos.billing.dto.PaymentSplit;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.util.Money;
import com.shopos.customer.Customer;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

record Payment(PaymentDetails details, PaymentMode paymentMode, BigDecimal paidAmount, BigDecimal creditAmount) {
    static Payment resolve(PaymentDetails input, BigDecimal grandTotal, Customer customer) {
        List<PaymentSplit> rawSplits = input.splits();
        Set<PaymentMode> seenModes = EnumSet.noneOf(PaymentMode.class);
        List<PaymentSplit> normalizedSplits = new ArrayList<>(rawSplits.size());
        BigDecimal splitSum = Money.ZERO;
        BigDecimal creditAmount = Money.ZERO;
        BigDecimal cashAmount = null;
        boolean zeroBill = grandTotal.signum() == 0;

        if (zeroBill && (rawSplits.size() != 1
                || rawSplits.getFirst().mode() != PaymentMode.CASH
                || rawSplits.getFirst().amount().compareTo(BigDecimal.ZERO) != 0)) {
            throw ApiException.invalid("paymentDetails.splits",
                    "A zero-total invoice must have a single CASH split of 0");
        }

        for (int i = 0; i < rawSplits.size(); i++) {
            PaymentSplit split = rawSplits.get(i);
            String field = "paymentDetails.splits[" + i + "]";
            if (split.mode() == PaymentMode.SPLIT) {
                throw ApiException.invalid(field + ".mode", "Split mode cannot be SPLIT");
            }
            if (!seenModes.add(split.mode())) {
                throw ApiException.invalid(field + ".mode", "Duplicate payment mode: " + split.mode());
            }
            BigDecimal amount = Money.round2(split.amount());
            if (!zeroBill && amount.signum() <= 0) {
                throw ApiException.invalid(field + ".amount", "Split amount must be positive");
            }
            splitSum = splitSum.add(amount);
            if (split.mode() == PaymentMode.CREDIT) {
                creditAmount = amount;
            } else if (split.mode() == PaymentMode.CASH) {
                cashAmount = amount;
            }
            String ref = split.reference() == null || split.reference().isBlank()
                    ? null : split.reference().strip();
            normalizedSplits.add(new PaymentSplit(split.mode(), amount, ref));
        }

        if (splitSum.compareTo(grandTotal) != 0) {
            throw ApiException.invalid("paymentDetails.splits",
                    "Payment splits must sum to grand total");
        }
        if (creditAmount.signum() > 0 && customer == null) {
            throw ApiException.invalid("customerId", "Customer is required for credit payment");
        }

        BigDecimal cashTendered = null;
        BigDecimal changeReturned = null;
        if (input.cashTendered() != null) {
            if (cashAmount == null) {
                throw ApiException.invalid("paymentDetails.cashTendered",
                        "cashTendered requires a CASH split");
            }
            cashTendered = Money.round2(input.cashTendered());
            if (cashTendered.compareTo(cashAmount) < 0) {
                throw ApiException.invalid("paymentDetails.cashTendered",
                        "cashTendered must be at least the CASH amount");
            }
            changeReturned = cashTendered.subtract(cashAmount);
        }

        PaymentMode paymentMode = normalizedSplits.size() == 1
                ? normalizedSplits.getFirst().mode()
                : PaymentMode.SPLIT;
        BigDecimal paidAmount = grandTotal.subtract(creditAmount);
        return new Payment(new PaymentDetails(List.copyOf(normalizedSplits), cashTendered, changeReturned),
                paymentMode, paidAmount, creditAmount);
    }
}

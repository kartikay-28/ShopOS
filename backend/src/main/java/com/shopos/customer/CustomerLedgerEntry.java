package com.shopos.customer;

import com.shopos.common.model.LedgerEntryType;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.model.ReferenceType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "customer_ledger_entries")
@Immutable
@Getter
@Setter
@NoArgsConstructor
public class CustomerLedgerEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID shopId;
    private UUID customerId;
    @Enumerated(EnumType.STRING)
    private LedgerEntryType entryType;
    private BigDecimal amount;
    private BigDecimal balanceAfter;
    @Enumerated(EnumType.STRING)
    private PaymentMode paymentMode;
    @Enumerated(EnumType.STRING)
    private ReferenceType referenceType;
    private UUID referenceId;
    private UUID idempotencyKey;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String requestHash;
    private String note;
    private UUID createdBy;
    private Instant createdAt;
}

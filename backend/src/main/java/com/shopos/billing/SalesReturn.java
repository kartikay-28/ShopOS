package com.shopos.billing;

import com.shopos.common.model.RefundMode;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "sales_returns")
@Getter
@Setter
@NoArgsConstructor
public class SalesReturn {
    @Id
    private UUID id;
    private UUID shopId;
    private UUID invoiceId;
    private String returnNumber;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String financialYear;
    private UUID idempotencyKey;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String requestHash;
    @Enumerated(EnumType.STRING)
    private RefundMode refundMode;
    private String reason;
    private BigDecimal taxableAmount;
    private BigDecimal cgstAmount;
    private BigDecimal sgstAmount;
    private BigDecimal taxAmount;
    private BigDecimal roundOff;
    private BigDecimal refundTotal;
    private UUID createdBy;
    private Instant createdAt;
}

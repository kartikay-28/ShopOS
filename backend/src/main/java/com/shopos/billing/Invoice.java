package com.shopos.billing;

import com.shopos.billing.dto.PaymentDetails;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.model.PaymentMode;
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
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "invoices")
@DynamicUpdate
@Getter
@Setter
@NoArgsConstructor
public class Invoice {
    @Id
    private UUID id;
    private UUID shopId;
    private String invoiceNumber;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String financialYear;
    private String publicToken;
    private UUID idempotencyKey;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String requestHash;
    private UUID customerId;
    private String customerNameSnapshot;
    private String customerPhoneSnapshot;
    private String customerGstinSnapshot;
    @Enumerated(EnumType.STRING)
    private GstRegistrationType gstRegistrationTypeSnapshot;
    private UUID createdBy;
    private BigDecimal subtotal;
    private BigDecimal lineDiscountTotal;
    private BigDecimal billDiscountAmount;
    private BigDecimal taxableAmount;
    private BigDecimal cgstAmount;
    private BigDecimal sgstAmount;
    private BigDecimal taxAmount;
    private BigDecimal roundOff;
    private BigDecimal grandTotal;
    @Enumerated(EnumType.STRING)
    private PaymentMode paymentMode;
    private BigDecimal paidAmount;
    private BigDecimal creditAmount;
    @JdbcTypeCode(SqlTypes.JSON)
    private PaymentDetails paymentDetails;
    @Enumerated(EnumType.STRING)
    private InvoiceStatus status;
    private Instant createdAt;
    private Instant updatedAt;
}

package com.shopos.billing;

import com.shopos.common.model.Unit;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "invoice_items")
@DynamicUpdate
@Getter
@Setter
@NoArgsConstructor
public class InvoiceItem {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID shopId;
    private UUID invoiceId;
    private UUID productId;
    @JdbcTypeCode(SqlTypes.SMALLINT)
    private short lineNo;
    private String productNameSnapshot;
    private String barcodeSnapshot;
    private String hsnCodeSnapshot;
    @Enumerated(EnumType.STRING)
    private Unit unitSnapshot;
    private BigDecimal quantity;
    private BigDecimal unitPrice;
    private BigDecimal mrpSnapshot;
    private BigDecimal costPriceSnapshot;
    private BigDecimal taxRate;
    private boolean taxInclusive;
    private BigDecimal grossAmount;
    private BigDecimal lineDiscountAmount;
    private BigDecimal billDiscountShare;
    private BigDecimal taxableAmount;
    private BigDecimal cgstAmount;
    private BigDecimal sgstAmount;
    private BigDecimal lineTotal;
    @JdbcTypeCode(SqlTypes.JSON)
    private List<String> serialNumbers = new ArrayList<>();
    private BigDecimal returnedQuantity = BigDecimal.ZERO;
}

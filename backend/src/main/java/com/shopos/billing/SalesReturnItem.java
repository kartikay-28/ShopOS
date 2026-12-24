package com.shopos.billing;

import jakarta.persistence.Entity;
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
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "sales_return_items")
@Getter
@Setter
@NoArgsConstructor
public class SalesReturnItem {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID shopId;
    private UUID returnId;
    private UUID invoiceId;
    private UUID invoiceItemId;
    private UUID productId;
    private BigDecimal quantity;
    private boolean restocked;
    private BigDecimal taxableAmount;
    private BigDecimal cgstAmount;
    private BigDecimal sgstAmount;
    private BigDecimal lineTotal;
    @JdbcTypeCode(SqlTypes.JSON)
    private List<String> serialNumbers = new ArrayList<>();
}

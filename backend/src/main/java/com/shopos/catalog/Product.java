package com.shopos.catalog;

import com.shopos.common.model.BarcodeSource;
import com.shopos.common.model.Unit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "products")
@DynamicUpdate
@Getter
@Setter
@NoArgsConstructor
public class Product {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    @Column(updatable = false)
    private UUID shopId;
    private String name;
    private String sku;
    private String barcode;
    @Enumerated(EnumType.STRING)
    private BarcodeSource barcodeSource;
    private String category;
    @Enumerated(EnumType.STRING)
    private Unit unit;
    private String hsnCode;
    private BigDecimal sellingPrice;
    private BigDecimal mrp;
    private BigDecimal costPrice;
    private BigDecimal taxRate;
    private boolean taxInclusive;
    @Column(updatable = false)
    private BigDecimal stockQty;
    private BigDecimal lowStockThreshold;
    private String imageUrl;
    private String imagePublicId;
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> attributesJson = new LinkedHashMap<>();
    @Column(name = "is_active")
    private boolean isActive = true;
    private Instant createdAt;
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
        updatedAt = createdAt;
    }
}

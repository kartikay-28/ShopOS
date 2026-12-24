package com.shopos.shop;

import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.ShopType;
import com.shopos.shop.dto.ShopConfig;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "shops")
@DynamicUpdate
@Getter
@Setter
@NoArgsConstructor
public class Shop {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private String name;
    @Enumerated(EnumType.STRING)
    private ShopType shopType;
    private String phone;
    private String addressLine;
    private String city;
    @JdbcTypeCode(SqlTypes.CHAR)
    private String stateCode;
    private String pincode;
    @Enumerated(EnumType.STRING)
    private GstRegistrationType gstRegistrationType;
    private String gstin;
    private String upiId;
    private String upiPayeeName;
    private String invoicePrefix;
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(insertable = false, updatable = false)
    private String invoiceFy;
    @Column(updatable = false)
    private int nextInvoiceSeq = 1;
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(insertable = false, updatable = false)
    private String returnFy;
    @Column(updatable = false)
    private int nextReturnSeq = 1;
    @Column(updatable = false)
    private long nextBarcodeSeq = 1;
    @JdbcTypeCode(SqlTypes.JSON)
    private ShopConfig configJson;
    private boolean onboardingCompleted;
    @Column(name = "is_demo")
    private boolean isDemo;
    private Instant demoResetAt;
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

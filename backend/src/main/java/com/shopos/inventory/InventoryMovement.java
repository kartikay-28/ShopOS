package com.shopos.inventory;

import com.shopos.common.model.MovementType;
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

@Entity
@Table(name = "inventory_movements")
@Immutable
@Getter
@Setter
@NoArgsConstructor
public class InventoryMovement {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID shopId;
    private UUID productId;
    @Enumerated(EnumType.STRING)
    private MovementType movementType;
    private BigDecimal quantityDelta;
    private BigDecimal stockBefore;
    private BigDecimal stockAfter;
    @Enumerated(EnumType.STRING)
    private ReferenceType referenceType;
    private UUID referenceId;
    private String note;
    private UUID createdBy;
    private Instant createdAt;
}

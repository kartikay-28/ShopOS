package com.shopos.inventory;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.MovementType;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.web.PageResponse;
import com.shopos.inventory.dto.MovementResponse;
import com.shopos.inventory.dto.StockAdjustmentRequest;
import com.shopos.inventory.dto.StockChangeResponse;
import com.shopos.inventory.dto.StockCountRequest;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InventoryService {
    public record StockChange(UUID productId, BigDecimal quantityDelta, BigDecimal stockBefore,
                              BigDecimal stockAfter) {}

    private final StockWriter stock;
    private final InventoryMovementRepository movements;
    private final JdbcClient jdbc;
    private final Clock clock;

    public InventoryService(StockWriter stock, InventoryMovementRepository movements,
                            JdbcClient jdbc, Clock clock) {
        this.stock = stock;
        this.movements = movements;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public StockChangeResponse recordStockCount(StockCountRequest request) {
        return change(request.productId(), request.countedQty(), request.expectedStockQty(),
                MovementType.AUDIT_ADJUSTMENT, ReferenceType.STOCK_COUNT, request.note());
    }

    @Transactional
    public StockChangeResponse adjustStock(StockAdjustmentRequest request) {
        MovementType type = request.movementType();
        if (type != MovementType.PURCHASE && type != MovementType.MANUAL_ADJUSTMENT) {
            throw ApiException.invalid("movementType", "Must be PURCHASE or MANUAL_ADJUSTMENT");
        }
        int direction = request.newStockQty().compareTo(request.expectedStockQty());
        if (direction == 0 || (type == MovementType.PURCHASE && direction < 0)) {
            throw ApiException.invalid("newStockQty", type == MovementType.PURCHASE
                    ? "A purchase must increase stock" : "Stock is unchanged");
        }
        return change(request.productId(), request.newStockQty(), request.expectedStockQty(),
                type, ReferenceType.PRODUCT, request.note());
    }

    @Transactional(readOnly = true)
    public PageResponse<MovementResponse> movements(UUID productId, MovementType movementType,
                                                    int page, int size) {
        UUID shopId = TenantContext.shopId();
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, 100);

        Specification<InventoryMovement> spec = (root, query, cb) -> cb.equal(root.get("shopId"), shopId);
        if (productId != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("productId"), productId));
        }
        if (movementType != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("movementType"), movementType));
        }

        Page<InventoryMovement> result = movements.findAll(
                spec, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));

        if (result.isEmpty()) {
            return PageResponse.of(result.map(m -> toResponse(m, null, null)));
        }

        Set<UUID> productIds = result.getContent().stream()
                .map(InventoryMovement::getProductId).collect(Collectors.toSet());
        Set<UUID> userIds = result.getContent().stream()
                .map(InventoryMovement::getCreatedBy).collect(Collectors.toSet());

        Map<UUID, String> productNames = loadNames(
                "SELECT id, name FROM products WHERE shop_id = :shopId AND id IN (:ids)",
                shopId, productIds, "name");
        Map<UUID, String> userNames = loadNames(
                "SELECT id, full_name FROM users WHERE shop_id = :shopId AND id IN (:ids)",
                shopId, userIds, "full_name");

        return PageResponse.of(result.map(m -> toResponse(
                m, productNames.get(m.getProductId()), userNames.get(m.getCreatedBy()))));
    }

    private StockChangeResponse change(UUID productId, BigDecimal target, BigDecimal expected,
                                       MovementType type, ReferenceType referenceType, String note) {
        CurrentUser me = TenantContext.require();
        var locked = stock.lock(me.shopId(), productId).orElseThrow(() -> ApiException.notFound("Product"));
        if (!locked.unit().fractional() && target.stripTrailingZeros().scale() > 0) {
            throw ApiException.invalid("quantity", locked.unit() + " needs a whole number");
        }
        if (locked.stockQty().compareTo(expected) != 0) {
            throw new ApiException(ErrorCode.STOCK_CHANGED, "Stock changed while you were counting",
                    Map.of("currentStockQty", locked.stockQty()));
        }
        stock.set(me.shopId(), productId, target);
        InventoryMovement m = append(me, new StockChange(productId, target.subtract(locked.stockQty()),
                locked.stockQty(), target), type, referenceType, null, note, clock.instant());
        return new StockChangeResponse(m.getId(), productId, locked.name(), m.getStockBefore(),
                m.getStockAfter(), m.getQuantityDelta(), m.getCreatedAt());
    }

    /** Callers invoke in ascending productId order. */
    @Transactional(propagation = Propagation.MANDATORY)
    public StockChange deductForSale(UUID productId, String productName, BigDecimal quantity) {
        UUID shopId = TenantContext.shopId();
        BigDecimal after = stock.deduct(shopId, productId, quantity).orElseThrow(() -> {
            var current = stock.lock(shopId, productId).orElseThrow(() -> ApiException.notFound("Product"));
            return new ApiException(ErrorCode.INSUFFICIENT_STOCK, "Not enough stock for " + productName,
                    Map.of("productId", productId, "productName", productName,
                            "availableQty", current.stockQty(), "requestedQty", quantity));
        });
        return new StockChange(productId, quantity.negate(), after.add(quantity), after);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public StockChange restock(UUID productId, BigDecimal quantity) {
        BigDecimal after = stock.add(TenantContext.shopId(), productId, quantity);
        return new StockChange(productId, quantity, after.subtract(quantity), after);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(List<StockChange> changes, MovementType type, ReferenceType referenceType,
                       UUID referenceId, Instant occurredAt) {
        CurrentUser me = TenantContext.require();
        changes.forEach(c -> append(me, c, type, referenceType, referenceId, null, occurredAt));
    }

    /** For a product just inserted with stockQty > 0. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void opening(UUID productId, BigDecimal quantity, ReferenceType referenceType, Instant occurredAt) {
        append(TenantContext.require(), new StockChange(productId, quantity, BigDecimal.ZERO, quantity),
                MovementType.OPENING, referenceType, null, null, occurredAt);
    }

    private InventoryMovement append(CurrentUser me, StockChange c, MovementType type,
            ReferenceType referenceType, UUID referenceId, String note, Instant at) {
        var m = new InventoryMovement();
        m.setShopId(me.shopId());
        m.setProductId(c.productId());
        m.setMovementType(type);
        m.setQuantityDelta(c.quantityDelta());
        m.setStockBefore(c.stockBefore());
        m.setStockAfter(c.stockAfter());
        m.setReferenceType(referenceType);
        m.setReferenceId(referenceId);
        m.setNote(note);
        m.setCreatedBy(me.userId());
        m.setCreatedAt(at);
        return movements.save(m);
    }

    private Map<UUID, String> loadNames(String sql, UUID shopId, Set<UUID> ids, String column) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> names = new HashMap<>();
        jdbc.sql(sql)
                .param("shopId", shopId)
                .param("ids", ids)
                .query(rs -> {
                    names.put(rs.getObject("id", UUID.class), rs.getString(column));
                });
        return names;
    }

    private static MovementResponse toResponse(InventoryMovement m, String productName, String createdByName) {
        return new MovementResponse(
                m.getId(),
                m.getProductId(),
                productName,
                m.getMovementType(),
                m.getQuantityDelta(),
                m.getStockBefore(),
                m.getStockAfter(),
                m.getReferenceType(),
                m.getReferenceId(),
                m.getNote(),
                m.getCreatedBy(),
                createdByName,
                m.getCreatedAt());
    }
}

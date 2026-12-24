package com.shopos.inventory;

import com.shopos.common.model.MovementType;
import com.shopos.common.web.PageResponse;
import com.shopos.inventory.dto.MovementResponse;
import com.shopos.inventory.dto.StockAdjustmentRequest;
import com.shopos.inventory.dto.StockChangeResponse;
import com.shopos.inventory.dto.StockCountRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/inventory")
public class InventoryController {
    private final InventoryService inventory;

    public InventoryController(InventoryService inventory) {
        this.inventory = inventory;
    }

    @PostMapping("/stock-counts")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StockChangeResponse recordStockCount(@Valid @RequestBody StockCountRequest request) {
        return inventory.recordStockCount(request);
    }

    @PostMapping("/adjustments")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StockChangeResponse adjustStock(@Valid @RequestBody StockAdjustmentRequest request) {
        return inventory.adjustStock(request);
    }

    @GetMapping("/movements")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public PageResponse<MovementResponse> movements(
            @RequestParam(required = false) UUID productId,
            @RequestParam(required = false) MovementType movementType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return inventory.movements(productId, movementType, page, size);
    }
}

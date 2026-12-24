package com.shopos.catalog;

import com.shopos.catalog.dto.ProductCreateRequest;
import com.shopos.catalog.dto.ProductImportRequest;
import com.shopos.catalog.dto.ProductImportResponse;
import com.shopos.catalog.dto.ProductImportRow;
import com.shopos.catalog.dto.RowError;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.model.Unit;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.BarcodeNormalizer;
import com.shopos.common.util.Money;
import com.shopos.inventory.InventoryService;
import com.shopos.shop.ConfigService;
import com.shopos.shop.ShopService;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductImportService {
    private final ProductRepository repo;
    private final ConfigService config;
    private final ShopService shopService;
    private final InventoryService inventory;
    private final Validator validator;
    private final Clock clock;

    public ProductImportService(ProductRepository repo, ConfigService config, ShopService shopService,
                                InventoryService inventory, Validator validator, Clock clock) {
        this.repo = repo;
        this.config = config;
        this.shopService = shopService;
        this.inventory = inventory;
        this.validator = validator;
        this.clock = clock;
    }

    @Transactional
    public ProductImportResponse importRows(ProductImportRequest request) {
        return importRows(request, clock.instant());
    }

    @Transactional
    public ProductImportResponse importRows(ProductImportRequest request, Instant occurredAt) {
        CurrentUser me = TenantContext.require();
        var shop = shopService.context(me.shopId());
        var defaults = shop.configJson().defaults();

        List<RowError> errors = new ArrayList<>();
        List<Product> prepared = new ArrayList<>();
        Set<String> seenBarcodes = new HashSet<>();
        Set<String> seenSkus = new HashSet<>();
        int validRows = 0;

        for (int i = 0; i < request.rows().size(); i++) {
            int rowNumber = i + 1;
            ProductImportRow row = request.rows().get(i);
            List<RowError> rowErrors = new ArrayList<>();

            Unit unit = defaults.unit();
            boolean validUnit = true;
            if (row.unit() != null && !row.unit().isBlank()) {
                try {
                    unit = Unit.valueOf(row.unit().strip().toUpperCase(Locale.ROOT));
                } catch (IllegalArgumentException e) {
                    rowErrors.add(new RowError(rowNumber, "unit", "Invalid unit: " + row.unit()));
                    validUnit = false;
                }
            }

            BigDecimal taxRate = row.taxRate() != null ? row.taxRate() : defaults.taxRate();
            boolean taxInclusive = row.taxInclusive() != null ? row.taxInclusive() : defaults.taxInclusive();
            BigDecimal lowStockThreshold = row.lowStockThreshold() != null
                    ? row.lowStockThreshold() : defaults.lowStockThreshold();
            BigDecimal costPrice = row.costPrice() != null ? row.costPrice() : Money.ZERO;
            BigDecimal stockQty = row.stockQty() != null ? row.stockQty() : BigDecimal.ZERO;
            Map<String, Object> attrs = row.attributesJson() != null ? row.attributesJson() : Map.of();
            String hsnCode = ProductService.blankToNull(row.hsnCode());
            String sku = ProductService.blankToNull(row.sku());
            String category = ProductService.blankToNull(row.category());
            String rawBarcode = ProductService.blankToNull(row.barcode());

            var createReq = new ProductCreateRequest(
                    row.name(), sku, rawBarcode, category, unit, hsnCode,
                    row.sellingPrice(), row.mrp(), costPrice, taxRate, taxInclusive,
                    stockQty, lowStockThreshold, attrs);

            for (ConstraintViolation<ProductCreateRequest> v : validator.validate(createReq)) {
                String field = v.getPropertyPath().toString();
                if (!validUnit && "unit".equals(field)) {
                    continue;
                }
                rowErrors.add(new RowError(rowNumber, field, v.getMessage()));
            }

            if (validUnit) {
                if (!unit.fractional() && stockQty.stripTrailingZeros().scale() > 0) {
                    rowErrors.add(new RowError(rowNumber, "stockQty", unit + " requires a whole number"));
                }
                if (!unit.fractional() && lowStockThreshold.stripTrailingZeros().scale() > 0) {
                    rowErrors.add(new RowError(rowNumber, "lowStockThreshold",
                            unit + " requires a whole number"));
                }
            }

            String normalizedBarcode = null;
            if (rawBarcode != null) {
                var parsed = BarcodeNormalizer.normalize(rawBarcode);
                if (parsed.isEmpty()) {
                    rowErrors.add(new RowError(rowNumber, "barcode", "Invalid barcode format"));
                } else {
                    normalizedBarcode = parsed.get();
                    if (!seenBarcodes.add(normalizedBarcode)
                            || repo.existsByShopIdAndBarcodeAndIsActiveTrue(me.shopId(), normalizedBarcode)) {
                        rowErrors.add(new RowError(rowNumber, "barcode", "Duplicate barcode"));
                    }
                }
            }

            if (sku != null) {
                String skuKey = sku.toLowerCase(Locale.ROOT);
                if (!seenSkus.add(skuKey)
                        || repo.findFirstByShopIdAndSkuIgnoreCaseAndIsActiveTrue(me.shopId(), sku).isPresent()) {
                    rowErrors.add(new RowError(rowNumber, "sku", "Duplicate SKU"));
                }
            }

            if (row.sellingPrice() != null && row.mrp() != null && taxRate != null) {
                try {
                    ProductService.validateMrp(row.sellingPrice(), row.mrp(), taxRate,
                            taxInclusive, shop.gstRegistrationType());
                } catch (ApiException e) {
                    rowErrors.add(new RowError(rowNumber, "mrp", e.getMessage()));
                }
            }

            Map<String, Object> cleanedAttrs = Map.of();
            try {
                cleanedAttrs = config.validateAttributes(attrs, shop.configJson());
            } catch (ApiException e) {
                rowErrors.add(extractAttributeError(rowNumber, e));
            }

            if (rowErrors.isEmpty()) {
                validRows++;
                var p = new Product();
                p.setShopId(me.shopId());
                p.setName(row.name().strip());
                p.setSku(sku);
                p.setBarcode(normalizedBarcode);
                p.setBarcodeSource(ProductService.barcodeSourceOf(normalizedBarcode));
                p.setCategory(category);
                p.setUnit(unit);
                p.setHsnCode(hsnCode);
                p.setSellingPrice(row.sellingPrice());
                p.setMrp(row.mrp());
                p.setCostPrice(costPrice);
                p.setTaxRate(taxRate);
                p.setTaxInclusive(taxInclusive);
                p.setStockQty(stockQty);
                p.setLowStockThreshold(lowStockThreshold);
                p.setAttributesJson(cleanedAttrs);
                p.setActive(true);
                p.setCreatedAt(occurredAt);
                p.setUpdatedAt(occurredAt);
                prepared.add(p);
            } else {
                errors.addAll(rowErrors);
            }
        }

        if (request.dryRun() || !errors.isEmpty()) {
            return new ProductImportResponse(request.dryRun(), request.rows().size(), validRows, 0,
                    List.copyOf(errors));
        }

        long currentActive = repo.countByShopIdAndIsActiveTrue(me.shopId());
        if (currentActive + prepared.size() > ProductService.MAX_ACTIVE_PRODUCTS) {
            throw new ApiException(ErrorCode.PRODUCT_LIMIT_REACHED,
                    "Import exceeds maximum of 5,000 active products");
        }

        repo.saveAllAndFlush(prepared);
        for (Product p : prepared) {
            if (p.getStockQty().signum() > 0) {
                inventory.opening(p.getId(), p.getStockQty(), ReferenceType.IMPORT, occurredAt);
            }
        }
        return new ProductImportResponse(false, request.rows().size(), validRows, prepared.size(), List.of());
    }

    @SuppressWarnings("unchecked")
    private static RowError extractAttributeError(int rowNumber, ApiException e) {
        Object errs = e.properties().get("errors");
        if (errs instanceof List<?> list && !list.isEmpty() && list.getFirst() instanceof Map<?, ?> m) {
            Object field = m.get("field");
            Object msg = m.get("message");
            return new RowError(rowNumber,
                    field != null ? field.toString() : "attributesJson",
                    msg != null ? msg.toString() : e.getMessage());
        }
        return new RowError(rowNumber, "attributesJson", e.getMessage());
    }
}

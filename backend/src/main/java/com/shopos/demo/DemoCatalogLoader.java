package com.shopos.demo;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.catalog.dto.ProductImportRow;
import com.shopos.common.model.ShopType;
import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class DemoCatalogLoader {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final TypeReference<List<ProductImportRow>> ROW_LIST = new TypeReference<>() {};

    private final Map<ShopType, List<ProductImportRow>> templates;
    private final Clock clock;

    public DemoCatalogLoader(ObjectMapper mapper, Clock clock) {
        this.clock = clock;
        Map<ShopType, List<ProductImportRow>> loaded = new EnumMap<>(ShopType.class);
        for (ShopType type : List.of(ShopType.GROCERY, ShopType.APPAREL, ShopType.ELECTRONICS)) {
            String path = "demo/" + type.name().toLowerCase(Locale.ROOT) + ".json";
            try (InputStream in = new ClassPathResource(path).getInputStream()) {
                loaded.put(type, List.copyOf(mapper.readValue(in, ROW_LIST)));
            } catch (IOException e) {
                throw new IllegalStateException("Failed to load demo catalog: " + path, e);
            }
        }
        this.templates = Map.copyOf(loaded);
    }

    public List<ProductImportRow> rowsFor(ShopType type) {
        List<ProductImportRow> base = templates.get(type);
        if (base == null) {
            throw new IllegalArgumentException("No demo catalog for shop type: " + type);
        }
        if (type != ShopType.GROCERY) {
            return base;
        }
        LocalDate today = LocalDate.ofInstant(clock.instant(), IST);
        String soonExpiry = today.plusDays(20).toString();
        String laterExpiry = today.plusDays(180).toString();

        List<ProductImportRow> enriched = new ArrayList<>(base.size());
        for (int i = 0; i < base.size(); i++) {
            ProductImportRow row = base.get(i);
            Map<String, Object> attrs = new LinkedHashMap<>(row.attributesJson());
            // Items 9 and 10 (0-based indices 8 and 9) expire in 20 days; others in 180 days.
            attrs.put("expiryDate", (i == 8 || i == 9) ? soonExpiry : laterExpiry);
            enriched.add(new ProductImportRow(
                    row.name(), row.barcode(), row.sku(), row.category(), row.unit(),
                    row.hsnCode(), row.sellingPrice(), row.mrp(), row.costPrice(),
                    row.taxRate(), row.taxInclusive(), row.stockQty(), row.lowStockThreshold(),
                    Map.copyOf(attrs)));
        }
        return List.copyOf(enriched);
    }
}

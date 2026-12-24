package com.shopos.billing;

import com.shopos.billing.dto.CartItemRequest;
import com.shopos.catalog.Product;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.security.TenantContext;
import com.shopos.shop.dto.ShopConfig;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class SerialRegistry {
    private final JdbcClient jdbc;

    public SerialRegistry(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void validate(ShopConfig config, List<Product> products, List<CartItemRequest> requests) {
        Set<String> allSerials = new LinkedHashSet<>();
        boolean trackSerialsFeature = config.features().trackSerialNumbers();

        for (int i = 0; i < products.size(); i++) {
            Product product = products.get(i);
            CartItemRequest req = requests.get(i);
            boolean productTracked = trackSerialsFeature
                    && Boolean.TRUE.equals(product.getAttributesJson().get("serialTracked"));

            if (productTracked) {
                if (req.quantity().stripTrailingZeros().scale() > 0) {
                    throw ApiException.invalid("items[" + i + "].quantity",
                            "Serial-tracked items require a whole quantity");
                }
                int expected = req.quantity().intValueExact();
                if (req.serialNumbers().size() != expected) {
                    throw ApiException.invalid("items[" + i + "].serialNumbers",
                            "Expected " + expected + " serial number(s) for " + product.getName());
                }
                for (String raw : req.serialNumbers()) {
                    String serial = raw.strip();
                    if (!allSerials.add(serial)) {
                        throw ApiException.invalid("items[" + i + "].serialNumbers",
                                "Duplicate serial number in request: " + serial);
                    }
                }
            } else if (!req.serialNumbers().isEmpty()) {
                throw ApiException.invalid("items[" + i + "].serialNumbers",
                        "Serial numbers are not tracked for " + product.getName());
            }
        }

        if (allSerials.isEmpty()) {
            return;
        }

        UUID shopId = TenantContext.shopId();
        List<String> alreadySold = jdbc.sql("""
                        SELECT s.serial
                        FROM invoice_items ii
                        CROSS JOIN LATERAL jsonb_array_elements_text(ii.serial_numbers) AS s(serial)
                        WHERE ii.shop_id = :shopId
                          AND ii.serial_numbers ??| ARRAY[:serials]::text[]
                          AND s.serial IN (:serials)
                        GROUP BY s.serial
                        HAVING count(*) > (SELECT count(*) FROM sales_return_items ri
                                           WHERE ri.shop_id = :shopId AND ri.serial_numbers @> to_jsonb(s.serial))
                        """)
                .param("shopId", shopId)
                .param("serials", new ArrayList<>(allSerials))
                .query(String.class)
                .list();

        if (!alreadySold.isEmpty()) {
            throw new ApiException(ErrorCode.SERIAL_ALREADY_SOLD,
                    "One or more serial numbers are already sold",
                    Map.of("serialNumbers", alreadySold));
        }
    }
}

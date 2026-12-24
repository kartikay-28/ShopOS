package com.shopos.shop;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.AttributeType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.shop.dto.ShopConfig;
import com.shopos.shop.dto.ShopResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ConfigService {
    private final ShopRepository shops;

    public ConfigService(ShopRepository shops) {
        this.shops = shops;
    }

    @Transactional
    public ShopResponse update(ShopConfig request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Settings cannot be changed in demo shops");
        }
        validateConfig(request);
        Shop shop = shops.findById(me.shopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        var normalized = new ShopConfig(
                1,
                request.features(),
                request.productAttributes(),
                request.categories(),
                request.defaults(),
                request.billing());
        shop.setConfigJson(normalized);
        shops.flush();
        return ShopService.toResponse(shop);
    }

    private void validateConfig(ShopConfig config) {
        Set<String> seenKeys = new HashSet<>();
        for (int i = 0; i < config.productAttributes().size(); i++) {
            var attr = config.productAttributes().get(i);
            String field = "productAttributes[" + i + "]";
            if (!seenKeys.add(attr.key())) {
                throw ApiException.invalid(field + ".key", "Duplicate attribute key: " + attr.key());
            }
            if (attr.type() == AttributeType.SELECT) {
                if (attr.options() == null || attr.options().isEmpty()) {
                    throw ApiException.invalid(field + ".options", "SELECT attribute needs non-empty options");
                }
            } else if (attr.options() != null) {
                throw ApiException.invalid(field + ".options", "Only SELECT attributes may define options");
            }
        }
    }

    public Map<String, Object> validateAttributes(Map<String, Object> attributes, ShopConfig config) {
        return validateAttributes(attributes, config, Map.of());
    }

    public Map<String, Object> validateAttributes(Map<String, Object> attributes, ShopConfig config,
                                                  Map<String, Object> existing) {
        Map<String, ShopConfig.AttributeDefinition> defs = new HashMap<>();
        for (var attr : config.productAttributes()) {
            defs.put(attr.key(), attr);
        }

        Map<String, Object> cleaned = new LinkedHashMap<>();
        if (attributes != null) {
            for (var entry : attributes.entrySet()) {
                String key = entry.getKey();
                Object value = entry.getValue();
                if (value == null || (value instanceof String s && s.isEmpty())) {
                    continue;
                }
                ShopConfig.AttributeDefinition def = defs.get(key);
                if (def == null) {
                    if (existing != null && existing.containsKey(key)
                            && Objects.equals(existing.get(key), value)) {
                        cleaned.put(key, value);
                        continue;
                    }
                    throw ApiException.invalid("attributesJson." + key, "Unknown attribute: " + key);
                }
                cleaned.put(key, validateValue(key, value, def));
            }
        }

        for (var attr : config.productAttributes()) {
            if (attr.required() && !cleaned.containsKey(attr.key())) {
                throw ApiException.invalid("attributesJson." + attr.key(),
                        attr.label() + " is required");
            }
        }
        return cleaned;
    }

    private Object validateValue(String key, Object value, ShopConfig.AttributeDefinition def) {
        String field = "attributesJson." + key;
        return switch (def.type()) {
            case TEXT -> {
                if (!(value instanceof String s) || s.length() > 120) {
                    throw ApiException.invalid(field, "Must be text up to 120 characters");
                }
                yield s;
            }
            case NUMBER -> {
                if (!(value instanceof Number n) || value instanceof Boolean) {
                    throw ApiException.invalid(field, "Must be a non-negative number");
                }
                BigDecimal bd = new BigDecimal(n.toString());
                if (bd.signum() < 0) {
                    throw ApiException.invalid(field, "Must be a non-negative number");
                }
                yield value;
            }
            case DATE -> {
                if (!(value instanceof String s)) {
                    throw ApiException.invalid(field, "Must be an ISO date (YYYY-MM-DD)");
                }
                try {
                    LocalDate.parse(s);
                } catch (DateTimeParseException e) {
                    throw ApiException.invalid(field, "Must be an ISO date (YYYY-MM-DD)");
                }
                yield s;
            }
            case SELECT -> {
                if (!(value instanceof String s) || def.options() == null || !def.options().contains(s)) {
                    throw ApiException.invalid(field, "Must be one of " + def.options());
                }
                yield s;
            }
            case BOOLEAN -> {
                if (!(value instanceof Boolean)) {
                    throw ApiException.invalid(field, "Must be true or false");
                }
                yield value;
            }
        };
    }
}

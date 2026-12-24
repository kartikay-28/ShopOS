package com.shopos.shop;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.model.ShopType;
import com.shopos.shop.dto.ShopConfig;
import com.shopos.shop.dto.ShopPresetResponse;
import java.io.IOException;
import java.io.InputStream;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class ConfigPresets {
    private final Map<ShopType, ShopConfig> presets;

    public ConfigPresets(ObjectMapper mapper) {
        Map<ShopType, ShopConfig> loaded = new EnumMap<>(ShopType.class);
        for (ShopType type : ShopType.values()) {
            String path = "presets/" + type.name().toLowerCase(Locale.ROOT) + ".json";
            try (InputStream in = new ClassPathResource(path).getInputStream()) {
                loaded.put(type, mapper.readValue(in, ShopConfig.class));
            } catch (IOException e) {
                throw new IllegalStateException("Failed to load preset: " + path, e);
            }
        }
        this.presets = Map.copyOf(loaded);
    }

    public ShopConfig get(ShopType type) {
        return presets.get(type);
    }

    public List<ShopPresetResponse> all() {
        return List.of(ShopType.values()).stream()
                .map(type -> new ShopPresetResponse(type, presets.get(type)))
                .toList();
    }
}

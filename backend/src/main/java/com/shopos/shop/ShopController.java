package com.shopos.shop;

import com.shopos.shop.dto.ShopConfig;
import com.shopos.shop.dto.ShopPresetResponse;
import com.shopos.shop.dto.ShopResponse;
import com.shopos.shop.dto.ShopTypeRequest;
import com.shopos.shop.dto.ShopUpdateRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/shop")
public class ShopController {
    private final ShopService shopService;
    private final ConfigService configService;
    private final ConfigPresets presets;

    public ShopController(ShopService shopService, ConfigService configService, ConfigPresets presets) {
        this.shopService = shopService;
        this.configService = configService;
        this.presets = presets;
    }

    @GetMapping
    public ShopResponse get() {
        return shopService.get();
    }

    @PutMapping
    @PreAuthorize("hasRole('OWNER')")
    public ShopResponse update(@Valid @RequestBody ShopUpdateRequest request) {
        return shopService.update(request);
    }

    @GetMapping("/presets")
    public List<ShopPresetResponse> presets() {
        return presets.all();
    }

    @PutMapping("/type")
    @PreAuthorize("hasRole('OWNER')")
    public ShopResponse changeType(@Valid @RequestBody ShopTypeRequest request) {
        return shopService.changeType(request);
    }

    @PutMapping("/config")
    @PreAuthorize("hasRole('OWNER')")
    public ShopResponse updateConfig(@Valid @RequestBody ShopConfig request) {
        return configService.update(request);
    }

    @PostMapping("/onboarding/complete")
    @PreAuthorize("hasRole('OWNER')")
    public ShopResponse completeOnboarding() {
        return shopService.completeOnboarding();
    }
}

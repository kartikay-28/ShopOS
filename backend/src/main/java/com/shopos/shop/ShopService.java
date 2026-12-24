package com.shopos.shop;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.FinancialYear;
import com.shopos.shop.dto.ShopConfig;
import com.shopos.shop.dto.ShopResponse;
import com.shopos.shop.dto.ShopTypeRequest;
import com.shopos.shop.dto.ShopUpdateRequest;
import java.time.Clock;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ShopService {
    public record ShopContext(GstRegistrationType gstRegistrationType, ShopConfig configJson) {}

    private final ShopRepository shops;
    private final ConfigPresets presets;
    private final JdbcClient jdbc;
    private final Clock clock;

    public ShopService(ShopRepository shops, ConfigPresets presets, JdbcClient jdbc, Clock clock) {
        this.shops = shops;
        this.presets = presets;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ShopContext context(UUID shopId) {
        Shop shop = shops.findById(shopId).orElseThrow(() -> ApiException.notFound("Shop"));
        return new ShopContext(shop.getGstRegistrationType(), shop.getConfigJson());
    }

    @Transactional(readOnly = true)
    public ShopResponse get() {
        Shop shop = shops.findById(TenantContext.shopId())
                .orElseThrow(() -> ApiException.notFound("Shop"));
        return toResponse(shop);
    }

    @Transactional
    public ShopResponse update(ShopUpdateRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Shop profile cannot be changed in demo shops");
        }
        validateGstin(request);

        Shop shop = shops.findById(me.shopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        if (shop.isDemo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Shop profile cannot be changed in demo shops");
        }

        if (!shop.getInvoicePrefix().equals(request.invoicePrefix())) {
            String fy = FinancialYear.of(clock.instant());
            boolean hasInvoices = jdbc.sql("""
                    SELECT EXISTS (
                        SELECT 1 FROM invoices
                        WHERE shop_id = :shopId AND financial_year = :fy
                    )
                    """)
                    .param("shopId", me.shopId())
                    .param("fy", fy)
                    .query(Boolean.class)
                    .single();
            if (hasInvoices) {
                throw new ApiException(ErrorCode.PREFIX_LOCKED,
                        "Invoice prefix cannot be changed after issuing invoices in the current financial year");
            }
        }

        shop.setName(request.name().strip());
        shop.setPhone(request.phone());
        shop.setAddressLine(blankToNull(request.addressLine()));
        shop.setCity(blankToNull(request.city()));
        shop.setStateCode(request.stateCode());
        shop.setPincode(request.pincode());
        shop.setGstRegistrationType(request.gstRegistrationType());
        shop.setGstin(request.gstin());
        shop.setUpiId(request.upiId());
        shop.setUpiPayeeName(blankToNull(request.upiPayeeName()));
        shop.setInvoicePrefix(request.invoicePrefix());
        shops.flush();
        return toResponse(shop);
    }

    @Transactional
    public ShopResponse changeType(ShopTypeRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Shop type cannot be changed in demo shops");
        }
        Shop shop = shops.findById(me.shopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        if (shop.isDemo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Shop type cannot be changed in demo shops");
        }

        boolean hasProducts = jdbc.sql("""
                SELECT EXISTS (
                    SELECT 1 FROM products
                    WHERE shop_id = :shopId
                )
                """)
                .param("shopId", me.shopId())
                .query(Boolean.class)
                .single();
        if (hasProducts) {
            throw new ApiException(ErrorCode.SHOP_TYPE_LOCKED,
                    "Shop type cannot be changed once products exist");
        }

        shop.setShopType(request.shopType());
        shop.setConfigJson(presets.get(request.shopType()));
        shops.flush();
        return toResponse(shop);
    }

    @Transactional
    public ShopResponse completeOnboarding() {
        Shop shop = shops.findById(TenantContext.shopId())
                .orElseThrow(() -> ApiException.notFound("Shop"));
        if (!shop.isOnboardingCompleted()) {
            shop.setOnboardingCompleted(true);
            shops.flush();
        }
        return toResponse(shop);
    }

    public static ShopResponse toResponse(Shop shop) {
        return new ShopResponse(
                shop.getId(),
                shop.getName(),
                shop.getShopType(),
                shop.getPhone(),
                shop.getAddressLine(),
                shop.getCity(),
                shop.getStateCode(),
                shop.getPincode(),
                shop.getGstRegistrationType(),
                shop.getGstin(),
                shop.getUpiId(),
                shop.getUpiPayeeName(),
                shop.getInvoicePrefix(),
                shop.getConfigJson(),
                shop.isOnboardingCompleted(),
                shop.isDemo());
    }

    private void validateGstin(ShopUpdateRequest request) {
        if (request.gstRegistrationType() != GstRegistrationType.UNREGISTERED) {
            if (request.gstin() == null) {
                throw ApiException.invalid("gstin", "GSTIN is required unless unregistered");
            }
            if (!request.gstin().startsWith(request.stateCode())) {
                throw ApiException.invalid("gstin", "GSTIN must start with the shop's state code");
            }
        } else if (request.gstin() != null && !request.gstin().startsWith(request.stateCode())) {
            throw ApiException.invalid("gstin", "GSTIN must start with the shop's state code");
        }
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}

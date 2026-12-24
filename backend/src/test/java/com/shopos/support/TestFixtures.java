package com.shopos.support;

import com.shopos.auth.User;
import com.shopos.auth.UserRepository;
import com.shopos.catalog.ProductService;
import com.shopos.catalog.dto.ProductCreateRequest;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.Role;
import com.shopos.common.model.ShopType;
import com.shopos.common.model.Unit;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.JwtService;
import com.shopos.common.security.TenantContext;
import com.shopos.shop.ConfigPresets;
import com.shopos.shop.Shop;
import com.shopos.shop.ShopRepository;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class TestFixtures {
    public record Tenant(CurrentUser owner, CurrentUser cashier, String cashierToken) {}

    private final ShopRepository shops;
    private final UserRepository users;
    private final ProductService products;
    private final ConfigPresets presets;
    private final JwtService jwt;

    public TestFixtures(ShopRepository shops, UserRepository users, ProductService products,
                        ConfigPresets presets, JwtService jwt) {
        this.shops = shops;
        this.users = users;
        this.products = products;
        this.presets = presets;
        this.jwt = jwt;
    }

    public Tenant tenant(String ownerPhone) {
        var shop = new Shop();
        shop.setName("Test " + ownerPhone);
        shop.setShopType(ShopType.GENERAL);
        shop.setStateCode("27");
        shop.setGstRegistrationType(GstRegistrationType.UNREGISTERED);
        shop.setInvoicePrefix("TST");
        shop.setConfigJson(presets.get(ShopType.GENERAL));
        shops.saveAndFlush(shop);
        User owner = user(shop.getId(), Role.OWNER, ownerPhone);
        User cashier = user(shop.getId(), Role.CASHIER, null);
        String token = jwt.issue(cashier.getId(), shop.getId(), Role.CASHIER, 0, false).token();
        return new Tenant(new CurrentUser(owner.getId(), shop.getId(), Role.OWNER, false),
                new CurrentUser(cashier.getId(), shop.getId(), Role.CASHIER, false), token);
    }

    public UUID product(Tenant t, String name, String price, String stock) {
        return TenantContext.runAs(t.owner(), () -> products.create(new ProductCreateRequest(
                name, null, null, null, Unit.NOS, null, new BigDecimal(price), null, BigDecimal.ZERO,
                BigDecimal.ZERO, true, new BigDecimal(stock), BigDecimal.ZERO, Map.of())).id());
    }

    private User user(UUID shopId, Role role, String phone) {
        var u = new User();
        u.setShopId(shopId);
        u.setFullName(role.name());
        u.setRole(role);
        u.setPhone(phone);
        u.setPasswordHash(role == Role.OWNER ? "!" : null);
        return users.saveAndFlush(u);
    }
}

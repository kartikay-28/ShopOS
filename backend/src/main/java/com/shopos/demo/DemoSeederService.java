package com.shopos.demo;

import com.shopos.auth.AuthService;
import com.shopos.auth.User;
import com.shopos.auth.UserRepository;
import com.shopos.auth.dto.AuthResponse;
import com.shopos.billing.BillingService;
import com.shopos.billing.dto.CartItemRequest;
import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.InvoicePreviewRequest;
import com.shopos.billing.dto.InvoicePreviewResponse;
import com.shopos.billing.dto.PaymentDetails;
import com.shopos.billing.dto.PaymentSplit;
import com.shopos.catalog.Product;
import com.shopos.catalog.ProductRepository;
import com.shopos.catalog.ProductImportService;
import com.shopos.catalog.dto.ProductImportRequest;
import com.shopos.catalog.dto.ProductImportResponse;
import com.shopos.catalog.dto.ProductImportRow;
import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.model.Role;
import com.shopos.common.model.ShopType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.customer.CustomerService;
import com.shopos.customer.dto.CustomerRequest;
import com.shopos.shop.ConfigPresets;
import com.shopos.shop.Shop;
import com.shopos.shop.ShopRepository;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class DemoSeederService {
    private record DemoMeta(String shopName, String stateCode, String prefix, String gstin,
                            String ownerPhone, String customerPhonePrefix, long nextBarcodeSeq) {}

    private static final Map<ShopType, DemoMeta> META = Map.of(
            ShopType.GROCERY, new DemoMeta("Sharma Kirana Store", "27", "SKS", "27ABCDE1234F1Z5",
                    "0000000001", "000000010", 2L),
            ShopType.APPAREL, new DemoMeta("Rang Boutique", "29", "RNG", "29ABCDE1234F1Z5",
                    "0000000002", "000000020", 9L),
            ShopType.ELECTRONICS, new DemoMeta("Volt Electronics", "07", "VLT", "07ABCDE1234F1Z5",
                    "0000000003", "000000030", 1L));

    private static final PaymentMode[] MODES = {
            PaymentMode.CASH, PaymentMode.UPI, PaymentMode.CASH,
            PaymentMode.UPI, PaymentMode.CARD, PaymentMode.CREDIT
    };

    private final ShopRepository shops;
    private final UserRepository users;
    private final CustomerService customers;
    private final ProductImportService importer;
    private final ProductRepository products;
    private final BillingService billing;
    private final AuthService auth;
    private final DemoCatalogLoader catalog;
    private final ConfigPresets presets;
    private final PasswordEncoder encoder;
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final EntityManager em;
    private final ShopOsProperties props;
    private final Clock clock;

    public DemoSeederService(ShopRepository shops, UserRepository users, CustomerService customers,
                             ProductImportService importer, ProductRepository products,
                             BillingService billing, AuthService auth, DemoCatalogLoader catalog,
                             ConfigPresets presets, PasswordEncoder encoder, JdbcClient jdbc,
                             TransactionTemplate tx, EntityManager em, ShopOsProperties props, Clock clock) {
        this.shops = shops;
        this.users = users;
        this.customers = customers;
        this.importer = importer;
        this.products = products;
        this.billing = billing;
        this.auth = auth;
        this.catalog = catalog;
        this.presets = presets;
        this.encoder = encoder;
        this.jdbc = jdbc;
        this.tx = tx;
        this.em = em;
        this.props = props;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void seedMissingShops() {
        if (!props.demo().enabled()) {
            return;
        }
        for (ShopType type : List.of(ShopType.GROCERY, ShopType.APPAREL, ShopType.ELECTRONICS)) {
            ensureFresh(type);
        }
    }

    public AuthResponse demoLogin(ShopType type) {
        if (!props.demo().enabled() || type == ShopType.GENERAL) {
            throw ApiException.notFound("Demo shop");
        }
        Shop shop = ensureFresh(type);
        User owner = users.findByShopIdAndRole(shop.getId(), Role.OWNER).getFirst();
        return auth.issueFor(owner, shop, true);
    }

    void reset(ShopType type) {
        tx.executeWithoutResult(status -> {
            jdbc.sql("SELECT pg_advisory_xact_lock(hashtext(:key))")
                    .param("key", "demo:" + type.name()).query((rs, n) -> 1).single();
            Shop shop = shops.findFirstByIsDemoTrueAndShopType(type)
                    .orElseThrow(() -> ApiException.notFound("Demo shop"));
            wipe(shop.getId());
            populate(shop);
        });
    }

    private Shop ensureFresh(ShopType type) {
        return tx.execute(status -> {
            jdbc.sql("SELECT pg_advisory_xact_lock(hashtext(:key))")
                    .param("key", "demo:" + type.name()).query((rs, n) -> 1).single();
            var found = shops.findFirstByIsDemoTrueAndShopType(type);
            if (found.isEmpty()) {
                return create(type);
            }
            Shop shop = found.get();
            if (shop.getDemoResetAt() == null
                    || shop.getDemoResetAt().isBefore(clock.instant().minus(Duration.ofHours(6)))) {
                wipe(shop.getId());
                populate(shop);
            }
            return shop;
        });
    }

    private Shop create(ShopType type) {
        DemoMeta meta = META.get(type);
        Instant now = clock.instant();

        var shop = new Shop();
        shop.setName(meta.shopName());
        shop.setShopType(type);
        shop.setStateCode(meta.stateCode());
        shop.setGstRegistrationType(GstRegistrationType.REGULAR);
        shop.setGstin(meta.gstin());
        shop.setUpiId("demo." + type.name().toLowerCase(Locale.ROOT) + "@invalid");
        shop.setUpiPayeeName(meta.shopName());
        shop.setInvoicePrefix(meta.prefix());
        shop.setConfigJson(presets.get(type));
        shop.setOnboardingCompleted(true);
        shop.setDemo(true);
        shop.setDemoResetAt(now);
        shop.setCreatedAt(now);
        shop.setUpdatedAt(now);
        shops.saveAndFlush(shop);

        users.saveAndFlush(demoUser(shop.getId(), "Demo Owner", Role.OWNER, meta.ownerPhone(), "!", "1111", now));
        users.saveAndFlush(demoUser(shop.getId(), "Demo Manager", Role.MANAGER, null, null, "2222", now));
        users.saveAndFlush(demoUser(shop.getId(), "Demo Cashier", Role.CASHIER, null, null, "3333", now));

        populate(shop);
        return shop;
    }

    private void wipe(UUID shopId) {
        jdbc.sql("SET LOCAL shopos.allow_ledger_delete = 'on'").update();
        for (String table : List.of(
                "sales_return_items",
                "sales_returns",
                "invoice_items",
                "invoices",
                "customer_ledger_entries",
                "inventory_movements",
                "customers",
                "products")) {
            jdbc.sql("DELETE FROM " + table + " WHERE shop_id = :shopId")
                    .param("shopId", shopId)
                    .update();
        }
        jdbc.sql("""
                        UPDATE shops
                        SET next_invoice_seq = 1,
                            next_return_seq = 1,
                            next_barcode_seq = 1,
                            invoice_fy = NULL,
                            return_fy = NULL
                        WHERE id = :id AND is_demo
                        """)
                .param("id", shopId)
                .update();
        em.flush();
        em.clear();
    }

    private void populate(Shop shop) {
        DemoMeta meta = META.get(shop.getShopType());
        User owner = users.findByShopIdAndRole(shop.getId(), Role.OWNER).stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("Demo shop missing OWNER user: " + shop.getId()));
        User cashier = users.findByShopIdAndRole(shop.getId(), Role.CASHIER).stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("Demo shop missing CASHIER user: " + shop.getId()));
        var ownerCtx = new CurrentUser(owner.getId(), shop.getId(), Role.OWNER, true);
        var cashierCtx = new CurrentUser(cashier.getId(), shop.getId(), Role.CASHIER, true);

        Instant now = clock.instant();
        Instant sevenDaysAgo = now.minus(Duration.ofDays(7));
        String typeLower = shop.getShopType().name().toLowerCase(Locale.ROOT);

        List<UUID> customerIds = new ArrayList<>(3);
        List<Product> orderedProducts = new ArrayList<>(12);

        TenantContext.runAs(ownerCtx, () -> {
            List<String> customerNames = List.of("Anita Verma", "Ravi Kumar", "Meena Joshi");
            for (int c = 0; c < customerNames.size(); c++) {
                var created = customers.create(new CustomerRequest(
                        customerNames.get(c),
                        meta.customerPhonePrefix() + (c + 1),
                        null, null, null));
                customerIds.add(created.id());
            }

            List<ProductImportRow> rows = catalog.rowsFor(shop.getShopType());
            ProductImportResponse importResult = importer.importRows(
                    new ProductImportRequest(false, rows), sevenDaysAgo);
            if (!importResult.errors().isEmpty()) {
                throw new IllegalStateException("Demo catalog import failed for "
                        + shop.getShopType() + ": " + importResult.errors());
            }

            Map<String, Product> byName = products.findByShopIdAndIsActiveTrueOrderByName(shop.getId())
                    .stream().collect(Collectors.toMap(Product::getName, Function.identity()));

            for (ProductImportRow row : rows) {
                Product p = byName.get(row.name());
                String slug = slugOf(p.getName());
                String imageUrl = "/demo/" + typeLower + "/" + slug + ".webp";
                jdbc.sql("UPDATE products SET image_url = :url WHERE shop_id = :shopId AND id = :id")
                        .param("url", imageUrl)
                        .param("shopId", shop.getId())
                        .param("id", p.getId())
                        .update();
                p.setImageUrl(imageUrl);
                orderedProducts.add(p);
            }

            jdbc.sql("UPDATE shops SET next_barcode_seq = :seq WHERE id = :id")
                    .param("seq", meta.nextBarcodeSeq())
                    .param("id", shop.getId())
                    .update();
            return null;
        });

        TenantContext.runAs(cashierCtx, () -> {
            for (int i = 13; i >= 0; i--) {
                Instant occurredAt = now.minus(Duration.ofHours(i * 11L).plusMinutes(7));
                Product p1 = orderedProducts.get(i % 12);
                BigDecimal q1 = (i % 3 == 0) ? new BigDecimal("2") : BigDecimal.ONE;
                Product p2 = orderedProducts.get((i + 5) % 12);

                List<String> s1 = serialsFor(p1, i, 1, q1.intValueExact());
                List<String> s2 = serialsFor(p2, i, 2, 1);

                List<CartItemRequest> items = List.of(
                        new CartItemRequest(p1.getId(), q1, BigDecimal.ZERO, s1),
                        new CartItemRequest(p2.getId(), BigDecimal.ONE, BigDecimal.ZERO, s2));

                PaymentMode mode = MODES[i % 6];
                UUID customerId = (mode == PaymentMode.CREDIT) ? customerIds.get((i / 6) % 3) : null;

                InvoicePreviewResponse preview = billing.preview(
                        new InvoicePreviewRequest(items, null, customerId));
                PaymentDetails payment = mode == PaymentMode.CASH
                        ? new PaymentDetails(List.of(new PaymentSplit(
                                PaymentMode.CASH, preview.grandTotal(), null)),
                                preview.grandTotal(), null)
                        : new PaymentDetails(List.of(new PaymentSplit(
                                mode, preview.grandTotal(), null)), null, null);

                billing.createInvoice(new InvoiceCreateRequest(
                        UUID.randomUUID(), preview.grandTotal(), customerId, items, null, payment),
                        occurredAt);
            }
            return null;
        });

        jdbc.sql("UPDATE shops SET demo_reset_at = :resetAt WHERE id = :id")
                .param("resetAt", now.atOffset(ZoneOffset.UTC))
                .param("id", shop.getId())
                .update();
        shop.setDemoResetAt(now);
    }

    private User demoUser(UUID shopId, String fullName, Role role, String phone,
                          String passwordHash, String pin, Instant now) {
        var u = new User();
        u.setShopId(shopId);
        u.setFullName(fullName);
        u.setRole(role);
        u.setPhone(phone);
        u.setPasswordHash(passwordHash);
        u.setPinHash(encoder.encode(pin));
        u.setActive(true);
        u.setCreatedAt(now);
        u.setUpdatedAt(now);
        return u;
    }

    private static List<String> serialsFor(Product p, int invoiceIndex, int lineNo, int qty) {
        if (!Boolean.TRUE.equals(p.getAttributesJson().get("serialTracked"))) {
            return List.of();
        }
        List<String> out = new ArrayList<>(qty);
        for (int u = 1; u <= qty; u++) {
            out.add("DEMO-" + invoiceIndex + "-" + lineNo + "-" + u);
        }
        return List.copyOf(out);
    }

    private static String slugOf(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "-");
    }
}

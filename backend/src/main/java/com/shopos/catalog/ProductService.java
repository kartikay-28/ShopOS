package com.shopos.catalog;

import com.shopos.catalog.dto.BarcodeBatchRequest;
import com.shopos.catalog.dto.CatalogResponse;
import com.shopos.catalog.dto.ProductCreateRequest;
import com.shopos.catalog.dto.ProductImageRequest;
import com.shopos.catalog.dto.ProductResponse;
import com.shopos.catalog.dto.ProductUpdateRequest;
import com.shopos.catalog.dto.QuickProductRequest;
import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.BarcodeSource;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.model.Role;
import com.shopos.common.model.Unit;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.BarcodeNormalizer;
import com.shopos.common.util.Money;
import com.shopos.common.web.PageResponse;
import com.shopos.inventory.InventoryService;
import com.shopos.shop.ConfigService;
import com.shopos.shop.ShopService;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductService {
    static final int MAX_ACTIVE_PRODUCTS = 5000;
    private static final BigDecimal HUNDRED = new BigDecimal("100");

    private final ProductRepository repo;
    private final JdbcClient jdbc;
    private final ProductMapper mapper;
    private final ConfigService config;
    private final InventoryService inventory;
    private final BarcodeService barcodes;
    private final ShopService shopService;
    private final ShopOsProperties props;
    private final EntityManager em;
    private final Clock clock;

    public ProductService(ProductRepository repo, JdbcClient jdbc, ProductMapper mapper,
                          ConfigService config, InventoryService inventory, BarcodeService barcodes,
                          ShopService shopService, ShopOsProperties props, EntityManager em, Clock clock) {
        this.repo = repo;
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.config = config;
        this.inventory = inventory;
        this.barcodes = barcodes;
        this.shopService = shopService;
        this.props = props;
        this.em = em;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<ProductResponse> list(String q, String category, Boolean lowStock,
                                              Boolean missingImage, Boolean missingBarcode,
                                              int page, int size) {
        CurrentUser me = TenantContext.require();
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, 200);

        Specification<Product> spec = (root, query, cb) -> cb.and(
                cb.equal(root.get("shopId"), me.shopId()),
                cb.isTrue(root.get("isActive")));

        if (q != null && !q.isBlank()) {
            String pattern = "%" + escapeLike(q.strip().toLowerCase(Locale.ROOT)) + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("name")), pattern, '\\'),
                    cb.like(cb.lower(root.get("barcode")), pattern, '\\'),
                    cb.like(cb.lower(root.get("sku")), pattern, '\\')));
        }
        if (category != null && !category.isBlank()) {
            String cat = category.strip();
            spec = spec.and((root, query, cb) -> cb.equal(root.get("category"), cat));
        }
        if (Boolean.TRUE.equals(lowStock)) {
            spec = spec.and((root, query, cb) ->
                    cb.lessThanOrEqualTo(root.get("stockQty"), root.get("lowStockThreshold")));
        }
        if (Boolean.TRUE.equals(missingImage)) {
            spec = spec.and((root, query, cb) -> cb.isNull(root.get("imageUrl")));
        }
        if (Boolean.TRUE.equals(missingBarcode)) {
            spec = spec.and((root, query, cb) -> cb.isNull(root.get("barcode")));
        }

        Page<Product> result = repo.findAll(
                spec, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.ASC, "name")));
        return PageResponse.of(result.map(p -> mapper.toResponse(p, me.canSeeCost())));
    }

    @Transactional(readOnly = true)
    public CatalogResponse catalog(Instant updatedSince) {
        CurrentUser me = TenantContext.require();
        Instant serverTime = clock.instant();
        List<Product> products = updatedSince == null
                ? repo.findByShopIdAndIsActiveTrueOrderByName(me.shopId())
                : repo.findByShopIdAndUpdatedAtGreaterThanEqual(me.shopId(), updatedSince);
        return new CatalogResponse(serverTime,
                products.stream().map(p -> mapper.toResponse(p, me.canSeeCost())).toList());
    }

    @Transactional
    public List<ProductResponse> search(String q, int limit) {
        CurrentUser me = TenantContext.require();
        String term = q == null ? "" : q.strip();
        if (term.isEmpty()) {
            return List.of();
        }
        jdbc.sql("SELECT set_config('pg_trgm.word_similarity_threshold', '0.45', true)")
                .query(String.class).single();
        String like = "%" + escapeLike(term) + "%";
        List<UUID> ids = jdbc.sql("""
                SELECT id FROM products
                WHERE shop_id = :shopId AND is_active
                  AND (name ILIKE :likeQ OR name %> :q OR barcode = :barcode OR lower(sku) = lower(:q))
                ORDER BY COALESCE(barcode = :barcode, FALSE) DESC, word_similarity(:q, name) DESC, name
                LIMIT :limit
                """)
                .param("shopId", me.shopId())
                .param("likeQ", like)
                .param("q", term)
                .param("barcode", BarcodeNormalizer.normalize(term).orElse(""))
                .param("limit", Math.clamp(limit, 1, 50))
                .query(UUID.class)
                .list();
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<UUID, Product> byId = repo.findByShopIdAndIdInAndIsActiveTrue(me.shopId(), ids).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        return ids.stream()
                .map(byId::get)
                .filter(Objects::nonNull)
                .map(p -> mapper.toResponse(p, me.canSeeCost()))
                .toList();
    }

    @Transactional(readOnly = true)
    public ProductResponse get(UUID id) {
        CurrentUser me = TenantContext.require();
        Product p = repo.findByIdAndShopId(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional(readOnly = true)
    public ProductResponse getByBarcode(String code) {
        CurrentUser me = TenantContext.require();
        String normalized = BarcodeNormalizer.normalize(code)
                .orElseThrow(() -> ApiException.notFound("Product"));
        Product p = repo.findByShopIdAndBarcodeAndIsActiveTrue(me.shopId(), normalized)
                .orElseThrow(() -> ApiException.notFound("Product"));
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public ProductResponse create(ProductCreateRequest request) {
        CurrentUser me = TenantContext.require();
        if (repo.countByShopIdAndIsActiveTrue(me.shopId()) >= MAX_ACTIVE_PRODUCTS) {
            throw new ApiException(ErrorCode.PRODUCT_LIMIT_REACHED,
                    "Maximum of 5,000 active products reached");
        }
        var shop = shopService.context(me.shopId());
        validateWholeNumber(request.unit(), request.stockQty(), "stockQty");
        validateWholeNumber(request.unit(), request.lowStockThreshold(), "lowStockThreshold");

        String barcode = normalizeAndCheckBarcode(me.shopId(), request.barcode(), null);
        String sku = checkSku(me.shopId(), request.sku(), null);
        validateMrp(request.sellingPrice(), request.mrp(), request.taxRate(),
                request.taxInclusive(), shop.gstRegistrationType());
        Map<String, Object> attrs = config.validateAttributes(request.attributesJson(), shop.configJson());

        Instant now = clock.instant();
        var p = new Product();
        p.setShopId(me.shopId());
        p.setName(request.name().strip());
        p.setSku(sku);
        p.setBarcode(barcode);
        p.setBarcodeSource(barcodeSourceOf(barcode));
        p.setCategory(blankToNull(request.category()));
        p.setUnit(request.unit());
        p.setHsnCode(blankToNull(request.hsnCode()));
        p.setSellingPrice(request.sellingPrice());
        p.setMrp(request.mrp());
        p.setCostPrice(request.costPrice());
        p.setTaxRate(request.taxRate());
        p.setTaxInclusive(request.taxInclusive());
        p.setStockQty(request.stockQty());
        p.setLowStockThreshold(request.lowStockThreshold());
        p.setAttributesJson(attrs);
        p.setActive(true);
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        repo.saveAndFlush(p);

        if (request.stockQty().signum() > 0) {
            inventory.opening(p.getId(), request.stockQty(), ReferenceType.PRODUCT, now);
        }
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public ProductResponse quickCreate(QuickProductRequest request) {
        CurrentUser me = TenantContext.require();
        var shop = shopService.context(me.shopId());
        if (me.role() == Role.CASHIER && !shop.configJson().billing().allowCashierQuickCreate()) {
            throw new ApiException(ErrorCode.FORBIDDEN, "Cashier quick create is disabled");
        }
        if (repo.countByShopIdAndIsActiveTrue(me.shopId()) >= MAX_ACTIVE_PRODUCTS) {
            throw new ApiException(ErrorCode.PRODUCT_LIMIT_REACHED,
                    "Maximum of 5,000 active products reached");
        }
        validateWholeNumber(request.unit(), request.stockQty(), "stockQty");
        String barcode = normalizeAndCheckBarcode(me.shopId(), request.barcode(), null);

        var defaults = shop.configJson().defaults();
        Instant now = clock.instant();
        var p = new Product();
        p.setShopId(me.shopId());
        p.setName(request.name().strip());
        p.setBarcode(barcode);
        p.setBarcodeSource(barcodeSourceOf(barcode));
        p.setUnit(request.unit());
        p.setSellingPrice(request.sellingPrice());
        p.setCostPrice(Money.ZERO);
        p.setTaxRate(request.taxRate());
        p.setTaxInclusive(defaults.taxInclusive());
        p.setStockQty(request.stockQty());
        p.setLowStockThreshold(defaults.lowStockThreshold());
        p.setAttributesJson(Map.of());
        p.setActive(true);
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        repo.saveAndFlush(p);

        inventory.opening(p.getId(), request.stockQty(), ReferenceType.PRODUCT, now);
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public ProductResponse update(UUID id, ProductUpdateRequest request) {
        CurrentUser me = TenantContext.require();
        Product p = repo.findByIdAndShopIdAndIsActiveTrue(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));
        var shop = shopService.context(me.shopId());
        validateWholeNumber(request.unit(), p.getStockQty(), "unit");
        validateWholeNumber(request.unit(), request.lowStockThreshold(), "lowStockThreshold");

        String barcode = normalizeAndCheckBarcode(me.shopId(), request.barcode(), p.getId());
        String sku = checkSku(me.shopId(), request.sku(), p.getId());
        validateMrp(request.sellingPrice(), request.mrp(), request.taxRate(),
                request.taxInclusive(), shop.gstRegistrationType());
        Map<String, Object> attrs = config.validateAttributes(
                request.attributesJson(), shop.configJson(), p.getAttributesJson());

        p.setName(request.name().strip());
        p.setSku(sku);
        p.setBarcode(barcode);
        p.setBarcodeSource(barcodeSourceOf(barcode));
        p.setCategory(blankToNull(request.category()));
        p.setUnit(request.unit());
        p.setHsnCode(blankToNull(request.hsnCode()));
        p.setSellingPrice(request.sellingPrice());
        p.setMrp(request.mrp());
        p.setCostPrice(request.costPrice());
        p.setTaxRate(request.taxRate());
        p.setTaxInclusive(request.taxInclusive());
        p.setLowStockThreshold(request.lowStockThreshold());
        p.setAttributesJson(attrs);
        p.setUpdatedAt(clock.instant());
        repo.flush();
        em.refresh(p);
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public void deactivate(UUID id) {
        CurrentUser me = TenantContext.require();
        Product p = repo.findByIdAndShopIdAndIsActiveTrue(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));
        p.setActive(false);
        p.setUpdatedAt(clock.instant());
        repo.flush();
    }

    @Transactional
    public ProductResponse assignBarcode(UUID id) {
        CurrentUser me = TenantContext.require();
        Product p = repo.findByIdAndShopIdAndIsActiveTrue(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));
        if (p.getBarcode() == null) {
            p.setBarcode(barcodes.nextInternalCode(me.shopId()));
            p.setBarcodeSource(BarcodeSource.INTERNAL);
            p.setUpdatedAt(clock.instant());
            repo.flush();
            em.refresh(p);
        }
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public List<ProductResponse> assignBarcodes(BarcodeBatchRequest request) {
        CurrentUser me = TenantContext.require();
        Set<UUID> uniqueIds = new LinkedHashSet<>(request.productIds());
        List<Product> found = repo.findByShopIdAndIdInAndIsActiveTrue(me.shopId(), uniqueIds);
        if (found.size() != uniqueIds.size()) {
            throw ApiException.notFound("Product");
        }
        found.sort(Comparator.comparing(p -> p.getId().toString()));
        Instant now = clock.instant();
        for (Product p : found) {
            if (p.getBarcode() == null) {
                p.setBarcode(barcodes.nextInternalCode(me.shopId()));
                p.setBarcodeSource(BarcodeSource.INTERNAL);
                p.setUpdatedAt(now);
            }
        }
        repo.flush();
        Map<UUID, Product> byId = found.stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        return uniqueIds.stream()
                .map(id -> mapper.toResponse(byId.get(id), me.canSeeCost()))
                .toList();
    }

    @Transactional
    public ProductResponse setImage(UUID id, ProductImageRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Images cannot be updated in demo shops");
        }
        Product p = repo.findByIdAndShopIdAndIsActiveTrue(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));

        String expectedPrefix = "shopos/" + me.shopId() + "/products/";
        if (!request.imagePublicId().startsWith(expectedPrefix)
                || !request.imagePublicId().matches("^[A-Za-z0-9_/-]+$")
                || request.imagePublicId().contains("..")) {
            throw ApiException.invalid("imagePublicId", "Image publicId must match this shop's prefix");
        }
        String expectedUrlRegex = "^https://res\\.cloudinary\\.com/"
                + Pattern.quote(props.cloudinary().cloudName())
                + "/image/upload/(?:v\\d+/)?"
                + Pattern.quote(request.imagePublicId())
                + "\\.webp$";
        if (!request.imageUrl().matches(expectedUrlRegex)) {
            throw ApiException.invalid("imageUrl", "Image URL must match this shop's Cloudinary upload");
        }

        p.setImageUrl(request.imageUrl());
        p.setImagePublicId(request.imagePublicId());
        p.setUpdatedAt(clock.instant());
        repo.flush();
        em.refresh(p);
        return mapper.toResponse(p, me.canSeeCost());
    }

    @Transactional
    public ProductResponse removeImage(UUID id) {
        CurrentUser me = TenantContext.require();
        Product p = repo.findByIdAndShopIdAndIsActiveTrue(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Product"));
        p.setImageUrl(null);
        p.setImagePublicId(null);
        p.setUpdatedAt(clock.instant());
        repo.flush();
        em.refresh(p);
        return mapper.toResponse(p, me.canSeeCost());
    }

    static void validateWholeNumber(Unit unit, BigDecimal qty, String field) {
        if (!unit.fractional() && qty != null && qty.stripTrailingZeros().scale() > 0) {
            throw ApiException.invalid(field, unit + " requires a whole number");
        }
    }

    static void validateMrp(BigDecimal sellingPrice, BigDecimal mrp, BigDecimal taxRate,
                            boolean taxInclusive, GstRegistrationType gstType) {
        if (mrp == null) {
            return;
        }
        BigDecimal effectivePrice = sellingPrice;
        if (!taxInclusive && gstType == GstRegistrationType.REGULAR) {
            effectivePrice = sellingPrice
                    .multiply(BigDecimal.ONE.add(taxRate.divide(HUNDRED, 6, RoundingMode.HALF_UP)))
                    .setScale(2, RoundingMode.HALF_UP);
        }
        if (effectivePrice.compareTo(mrp) > 0) {
            throw ApiException.invalid("mrp", "Selling price including tax cannot exceed MRP");
        }
    }

    static BarcodeSource barcodeSourceOf(String barcode) {
        if (barcode == null) {
            return null;
        }
        return barcode.startsWith("SHP-") ? BarcodeSource.INTERNAL : BarcodeSource.MANUFACTURER;
    }

    static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String normalizeAndCheckBarcode(UUID shopId, String rawBarcode, UUID selfId) {
        if (rawBarcode == null || rawBarcode.isBlank()) {
            return null;
        }
        String normalized = BarcodeNormalizer.normalize(rawBarcode)
                .orElseThrow(() -> ApiException.invalid("barcode", "Invalid barcode format"));
        repo.findByShopIdAndBarcodeAndIsActiveTrue(shopId, normalized)
                .filter(existing -> !existing.getId().equals(selfId))
                .ifPresent(existing -> {
                    throw new ApiException(ErrorCode.DUPLICATE_BARCODE, "Barcode is already in use",
                            Map.of("productId", existing.getId()));
                });
        return normalized;
    }

    private String checkSku(UUID shopId, String rawSku, UUID selfId) {
        String sku = blankToNull(rawSku);
        if (sku == null) {
            return null;
        }
        repo.findFirstByShopIdAndSkuIgnoreCaseAndIsActiveTrue(shopId, sku)
                .filter(existing -> !existing.getId().equals(selfId))
                .ifPresent(existing -> {
                    throw new ApiException(ErrorCode.DUPLICATE_SKU, "SKU is already in use");
                });
        return sku;
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}

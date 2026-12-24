package com.shopos.billing;

import com.shopos.billing.dto.BillDiscountRequest;
import com.shopos.billing.dto.CartItemRequest;
import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.InvoicePreviewRequest;
import com.shopos.billing.dto.InvoicePreviewResponse;
import com.shopos.billing.dto.InvoiceResponse;
import com.shopos.billing.dto.InvoiceSummaryResponse;
import com.shopos.catalog.Product;
import com.shopos.catalog.ProductRepository;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.MovementType;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.model.Role;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.FinancialYear;
import com.shopos.common.util.Money;
import com.shopos.common.util.RequestHasher;
import com.shopos.common.util.Tokens;
import com.shopos.common.web.PageResponse;
import com.shopos.customer.Customer;
import com.shopos.customer.CustomerLedgerService;
import com.shopos.customer.CustomerService;
import com.shopos.inventory.InventoryService;
import com.shopos.shop.SequenceAllocator;
import com.shopos.shop.ShopService;
import com.shopos.shop.dto.ShopConfig;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BillingService {
    public record CreateResult(InvoiceResponse invoice, boolean replayed) {}

    private record Cart(List<Product> products, List<CartItemRequest> requests,
                        InvoiceCalculator.Totals totals) {}

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final BigDecimal HUNDRED = new BigDecimal("100");

    private final SequenceAllocator sequences;
    private final ShopService shopService;
    private final ProductRepository products;
    private final InventoryService inventory;
    private final CustomerService customers;
    private final CustomerLedgerService ledger;
    private final InvoiceRepository invoices;
    private final InvoiceItemRepository items;
    private final SerialRegistry serials;
    private final InvoiceMapper mapper;
    private final RequestHasher hasher;
    private final Clock clock;

    public BillingService(SequenceAllocator sequences, ShopService shopService, ProductRepository products,
                          InventoryService inventory, CustomerService customers, CustomerLedgerService ledger,
                          InvoiceRepository invoices, InvoiceItemRepository items, SerialRegistry serials,
                          InvoiceMapper mapper, RequestHasher hasher, Clock clock) {
        this.sequences = sequences;
        this.shopService = shopService;
        this.products = products;
        this.inventory = inventory;
        this.customers = customers;
        this.ledger = ledger;
        this.invoices = invoices;
        this.items = items;
        this.serials = serials;
        this.mapper = mapper;
        this.hasher = hasher;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public InvoicePreviewResponse preview(InvoicePreviewRequest request) {
        CurrentUser me = TenantContext.require();
        ShopService.ShopContext shop = shopService.context(me.shopId());
        Cart cart = price(shop.gstRegistrationType(), shop.configJson(), request.items(), request.billDiscount());
        enforceDiscountCap(me, shop.configJson(), cart.totals());
        if (request.customerId() != null) {
            customers.requireActive(request.customerId());
        }
        return mapper.toPreview(cart.products(), cart.requests(), cart.totals());
    }

    @Transactional
    public CreateResult createInvoice(InvoiceCreateRequest request) {
        return createInvoice(request, clock.instant());
    }

    /** occurredAt is exposed only to DemoSeederService. */
    @Transactional
    public CreateResult createInvoice(InvoiceCreateRequest request, Instant occurredAt) {
        CurrentUser me = TenantContext.require();

        // 1. Serialise checkouts of this shop. Must be the first statement that locks anything.
        var shop = sequences.lockShop(me.shopId());

        // 2. Idempotency (after the lock, so a concurrent duplicate sees the first commit).
        String requestHash = hasher.hash(request);
        var existing = invoices.findByShopIdAndIdempotencyKey(me.shopId(), request.idempotencyKey());
        if (existing.isPresent()) {
            if (!existing.get().getRequestHash().equals(requestHash)) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REUSED,
                        "This checkout key was already used for a different cart");
            }
            return new CreateResult(mapper.toResponse(existing.get(), me.canSeeCost()), true);
        }

        // 3-5. Price from the database and validate.
        Cart cart = price(shop.gstRegistrationType(), shop.configJson(), request.items(), request.billDiscount());
        enforceDiscountCap(me, shop.configJson(), cart.totals());
        serials.validate(shop.configJson(), cart.products(), cart.requests());
        Customer customer = request.customerId() == null ? null : customers.requireActive(request.customerId());

        // 6. The client total is only compared, never stored.
        BigDecimal grandTotal = cart.totals().grandTotal();
        if (request.expectedGrandTotal().compareTo(grandTotal) != 0) {
            throw new ApiException(ErrorCode.PRICE_CHANGED, "Prices changed. Check the new total.",
                    Map.of("serverGrandTotal", grandTotal));
        }
        Payment payment = Payment.resolve(request.paymentDetails(), grandTotal, customer);

        // 7. Deduct stock in ascending productId order.
        record Demand(Product product, BigDecimal quantity) {}
        List<InventoryService.StockChange> changes = IntStream.range(0, cart.products().size())
                .mapToObj(i -> new Demand(cart.products().get(i), cart.requests().get(i).quantity()))
                .sorted(Comparator.comparing(d -> d.product().getId().toString()))
                .map(d -> inventory.deductForSale(d.product().getId(), d.product().getName(), d.quantity()))
                .toList();

        // 8. Udhaar.
        BigDecimal balanceAfter = payment.creditAmount().signum() > 0
                ? ledger.increaseForSale(customer.getId(), payment.creditAmount())
                : null;

        // 9. Number.
        String fy = FinancialYear.of(occurredAt);
        String number = "%s/%s/%06d".formatted(
                shop.invoicePrefix(), fy, sequences.nextInvoiceSeq(me.shopId(), fy));

        // 10. Persist.
        Invoice invoice = mapper.newInvoice(me, shop.gstRegistrationType(), customer, request, requestHash,
                cart.totals(), payment, number, fy, Tokens.publicToken(), occurredAt);
        invoices.saveAndFlush(invoice);
        List<InvoiceItem> lines = mapper.newItems(invoice, cart.products(), cart.requests(), cart.totals());
        items.saveAll(lines);
        inventory.record(changes, MovementType.SALE, ReferenceType.INVOICE, invoice.getId(), occurredAt);
        if (balanceAfter != null) {
            ledger.recordSaleCredit(customer.getId(), payment.creditAmount(), balanceAfter,
                    invoice.getId(), occurredAt);
        }
        return new CreateResult(mapper.toResponse(invoice, lines, me.canSeeCost()), false);
    }

    @Transactional(readOnly = true)
    public PageResponse<InvoiceSummaryResponse> list(LocalDate from, LocalDate to, String q,
                                                     UUID customerId, int page, int size) {
        UUID shopId = TenantContext.shopId();
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, 100);

        Specification<Invoice> spec = (root, query, cb) -> cb.equal(root.get("shopId"), shopId);
        if (from != null) {
            Instant start = from.atStartOfDay(IST).toInstant();
            spec = spec.and((root, query, cb) -> cb.greaterThanOrEqualTo(root.get("createdAt"), start));
        }
        if (to != null) {
            Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
            spec = spec.and((root, query, cb) -> cb.lessThan(root.get("createdAt"), end));
        }
        if (customerId != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("customerId"), customerId));
        }
        if (q != null && !q.isBlank()) {
            String pattern = "%" + escapeLike(q.strip().toLowerCase(Locale.ROOT)) + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("invoiceNumber")), pattern, '\\'),
                    cb.like(cb.lower(root.get("customerNameSnapshot")), pattern, '\\'),
                    cb.like(cb.lower(root.get("customerPhoneSnapshot")), pattern, '\\')));
        }

        Page<Invoice> result = invoices.findAll(
                spec, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));
        if (result.isEmpty()) {
            return PageResponse.of(result.map(inv -> mapper.toSummary(inv, null)));
        }

        Set<UUID> userIds = result.getContent().stream()
                .map(Invoice::getCreatedBy).collect(Collectors.toSet());
        Map<UUID, String> userNames = mapper.loadUserNames(shopId, userIds);
        return PageResponse.of(result.map(inv -> mapper.toSummary(inv, userNames.get(inv.getCreatedBy()))));
    }

    @Transactional(readOnly = true)
    public InvoiceResponse get(UUID id) {
        CurrentUser me = TenantContext.require();
        Invoice invoice = invoices.findByIdAndShopId(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("Invoice"));
        return mapper.toResponse(invoice, me.canSeeCost());
    }

    private Cart price(GstRegistrationType gstType, ShopConfig config,
                       List<CartItemRequest> requests, BillDiscountRequest billDiscount) {
        UUID shopId = TenantContext.shopId();
        Set<UUID> uniqueIds = new LinkedHashSet<>();
        for (int i = 0; i < requests.size(); i++) {
            if (!uniqueIds.add(requests.get(i).productId())) {
                throw ApiException.invalid("items[" + i + "].productId", "Duplicate product in cart");
            }
        }

        Map<UUID, Product> byId = products.findByShopIdAndIdInAndIsActiveTrue(shopId, uniqueIds).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        if (byId.size() != uniqueIds.size()) {
            throw ApiException.notFound("Product");
        }

        List<Product> orderedProducts = new ArrayList<>(requests.size());
        List<InvoiceCalculator.LineInput> lineInputs = new ArrayList<>(requests.size());
        for (int i = 0; i < requests.size(); i++) {
            CartItemRequest req = requests.get(i);
            Product p = byId.get(req.productId());
            if ((!p.getUnit().fractional() || !config.features().allowFractionalQty())
                    && req.quantity().stripTrailingZeros().scale() > 0) {
                throw ApiException.invalid("items[" + i + "].quantity",
                        "Whole number quantity required for " + p.getName());
            }
            BigDecimal lineGross = Money.round2(p.getSellingPrice().multiply(req.quantity()));
            BigDecimal lineDiscount = Money.round2(req.lineDiscountAmount());
            if (lineDiscount.compareTo(lineGross) > 0) {
                throw ApiException.invalid("items[" + i + "].lineDiscountAmount",
                        "Line discount exceeds line amount");
            }
            orderedProducts.add(p);
            lineInputs.add(new InvoiceCalculator.LineInput(
                    i + 1, p.getSellingPrice(), req.quantity(),
                    req.lineDiscountAmount(), p.getTaxRate(), p.isTaxInclusive()));
        }

        try {
            InvoiceCalculator.Totals totals = InvoiceCalculator.calculate(
                    lineInputs,
                    billDiscount == null ? null : billDiscount.type(),
                    billDiscount == null ? null : billDiscount.value(),
                    gstType == GstRegistrationType.REGULAR,
                    config.billing().roundOffToRupee());
            return new Cart(List.copyOf(orderedProducts), requests, totals);
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("billDiscount", e.getMessage());
        }
    }

    private static void enforceDiscountCap(CurrentUser me, ShopConfig config, InvoiceCalculator.Totals totals) {
        if (me.role() != Role.CASHIER) {
            return;
        }
        BigDecimal cap = Money.round2(totals.subtotal()
                .multiply(config.billing().maxCashierDiscountPercent())
                .divide(HUNDRED, 4, RoundingMode.HALF_UP));
        BigDecimal totalDiscount = totals.lineDiscountTotal().add(totals.billDiscountAmount());
        if (totalDiscount.compareTo(cap) > 0) {
            throw new ApiException(ErrorCode.DISCOUNT_LIMIT_EXCEEDED,
                    "Discount exceeds cashier limit");
        }
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}

package com.shopos.billing;

import com.shopos.billing.dto.ReturnCreateRequest;
import com.shopos.billing.dto.ReturnItemResponse;
import com.shopos.billing.dto.ReturnLineRequest;
import com.shopos.billing.dto.ReturnPreviewRequest;
import com.shopos.billing.dto.ReturnPreviewResponse;
import com.shopos.billing.dto.ReturnResponse;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.model.MovementType;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.model.RefundMode;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.FinancialYear;
import com.shopos.common.util.Money;
import com.shopos.common.util.RequestHasher;
import com.shopos.customer.CustomerLedgerService;
import com.shopos.inventory.InventoryService;
import com.shopos.shop.SequenceAllocator;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReturnService {
    public record CreateResult(ReturnResponse salesReturn, boolean replayed) {}

    private record ValidatedReturn(Invoice invoice, List<InvoiceItem> allItems,
            List<InvoiceItem> targetItems, List<ReturnLineRequest> lines,
            ReturnCalculator.Result calc, boolean emptiesInvoice) {}

    private final SequenceAllocator sequences;
    private final InvoiceRepository invoices;
    private final InvoiceItemRepository invoiceItems;
    private final SalesReturnRepository returns;
    private final SalesReturnItemRepository returnItems;
    private final InventoryService inventory;
    private final CustomerLedgerService ledger;
    private final InvoiceMapper mapper;
    private final RequestHasher hasher;
    private final JdbcClient jdbc;
    private final Clock clock;

    public ReturnService(SequenceAllocator sequences, InvoiceRepository invoices,
                         InvoiceItemRepository invoiceItems, SalesReturnRepository returns,
                         SalesReturnItemRepository returnItems, InventoryService inventory,
                         CustomerLedgerService ledger, InvoiceMapper mapper,
                         RequestHasher hasher, JdbcClient jdbc, Clock clock) {
        this.sequences = sequences;
        this.invoices = invoices;
        this.invoiceItems = invoiceItems;
        this.returns = returns;
        this.returnItems = returnItems;
        this.inventory = inventory;
        this.ledger = ledger;
        this.mapper = mapper;
        this.hasher = hasher;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<ReturnResponse> list(UUID invoiceId) {
        UUID shopId = TenantContext.shopId();
        invoices.findByIdAndShopId(invoiceId, shopId)
                .orElseThrow(() -> ApiException.notFound("Invoice"));

        List<SalesReturn> list = returns.findByShopIdAndInvoiceIdOrderByCreatedAt(shopId, invoiceId);
        if (list.isEmpty()) {
            return List.of();
        }

        List<UUID> returnIds = list.stream().map(SalesReturn::getId).toList();
        Map<UUID, List<SalesReturnItem>> itemsByReturn = returnItems.findByShopIdAndReturnIdIn(shopId, returnIds)
                .stream().collect(Collectors.groupingBy(SalesReturnItem::getReturnId));
        Map<UUID, String> itemNames = invoiceItems.findByShopIdAndInvoiceIdOrderByLineNo(shopId, invoiceId)
                .stream().collect(Collectors.toMap(InvoiceItem::getId, InvoiceItem::getProductNameSnapshot));
        Set<UUID> userIds = list.stream().map(SalesReturn::getCreatedBy).collect(Collectors.toSet());
        Map<UUID, String> userNames = mapper.loadUserNames(shopId, userIds);

        return list.stream()
                .map(r -> toResponse(r, itemsByReturn.getOrDefault(r.getId(), List.of()),
                        itemNames, userNames.get(r.getCreatedBy())))
                .toList();
    }

    @Transactional(readOnly = true)
    public ReturnPreviewResponse preview(UUID invoiceId, ReturnPreviewRequest request) {
        UUID shopId = TenantContext.shopId();
        Invoice invoice = invoices.findByIdAndShopId(invoiceId, shopId)
                .orElseThrow(() -> ApiException.notFound("Invoice"));
        ValidatedReturn v = validateAndCalculate(shopId, invoice, request.items());

        List<ReturnItemResponse> out = new ArrayList<>(v.lines().size());
        for (int i = 0; i < v.lines().size(); i++) {
            InvoiceItem item = v.targetItems().get(i);
            ReturnLineRequest line = v.lines().get(i);
            ReturnCalculator.Amounts amt = v.calc().lines().get(i);
            out.add(new ReturnItemResponse(
                    null,
                    item.getId(),
                    item.getProductId(),
                    item.getProductNameSnapshot(),
                    line.quantity(),
                    Boolean.TRUE.equals(line.restocked()),
                    amt.taxableAmount(),
                    amt.cgstAmount(),
                    amt.sgstAmount(),
                    amt.lineTotal(),
                    line.serialNumbers().stream().map(String::strip).toList()));
        }
        return new ReturnPreviewResponse(
                v.calc().taxableAmount(),
                v.calc().cgstAmount(),
                v.calc().sgstAmount(),
                v.calc().taxAmount(),
                v.calc().roundOff(),
                v.calc().refundTotal(),
                List.copyOf(out));
    }

    @Transactional
    public CreateResult create(UUID invoiceId, ReturnCreateRequest request) {
        CurrentUser me = TenantContext.require();
        UUID shopId = me.shopId();

        // 1. Shop lock first
        sequences.lockShop(shopId);

        // 2. Idempotency check
        String requestHash = hasher.hash(Map.of("invoiceId", invoiceId, "body", request));
        var existing = returns.findByShopIdAndIdempotencyKey(shopId, request.idempotencyKey());
        if (existing.isPresent()) {
            SalesReturn row = existing.get();
            if (!row.getRequestHash().equals(requestHash) || !row.getInvoiceId().equals(invoiceId)) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REUSED,
                        "This return key was already used for a different request");
            }
            Map<UUID, String> itemNames = invoiceItems.findByShopIdAndInvoiceIdOrderByLineNo(shopId, invoiceId)
                    .stream().collect(Collectors.toMap(InvoiceItem::getId, InvoiceItem::getProductNameSnapshot));
            List<SalesReturnItem> rItems = returnItems.findByShopIdAndReturnIdIn(shopId, List.of(row.getId()));
            String userName = mapper.loadUserNames(shopId, Set.of(row.getCreatedBy())).get(row.getCreatedBy());
            return new CreateResult(toResponse(row, rItems, itemNames, userName), true);
        }

        // 3. Invoice lock
        jdbc.sql("SELECT id FROM invoices WHERE id = :id AND shop_id = :shopId FOR NO KEY UPDATE")
                .param("id", invoiceId)
                .param("shopId", shopId)
                .query(UUID.class)
                .optional()
                .orElseThrow(() -> ApiException.notFound("Invoice"));
        Invoice invoice = invoices.findByIdAndShopId(invoiceId, shopId)
                .orElseThrow(() -> ApiException.notFound("Invoice"));

        if (request.refundMode() == RefundMode.UDHAAR && invoice.getCustomerId() == null) {
            throw ApiException.invalid("refundMode", "UDHAAR refund requires a customer on the invoice");
        }

        // 4. Validate lines and calculate refund
        ValidatedReturn v = validateAndCalculate(shopId, invoice, request.items());

        // 5. Restock in ascending productId order
        record RestockDemand(UUID productId, BigDecimal quantity) {}
        List<RestockDemand> restocks = new ArrayList<>();
        for (int i = 0; i < v.lines().size(); i++) {
            if (Boolean.TRUE.equals(v.lines().get(i).restocked())) {
                restocks.add(new RestockDemand(v.targetItems().get(i).getProductId(), v.lines().get(i).quantity()));
            }
        }
        restocks.sort(Comparator.comparing(d -> d.productId().toString()));
        List<InventoryService.StockChange> stockChanges = restocks.stream()
                .map(d -> inventory.restock(d.productId(), d.quantity()))
                .toList();

        Instant now = clock.instant();
        UUID returnId = UUID.randomUUID();

        // 6. Customer udhaar reduction (after product locks)
        if (request.refundMode() == RefundMode.UDHAAR && v.calc().refundTotal().signum() > 0) {
            ledger.decreaseForReturn(invoice.getCustomerId(), v.calc().refundTotal(), returnId, now);
        }

        // 7. Number & persist
        String fy = FinancialYear.of(now);
        String number = "CN/%s/%06d".formatted(fy, sequences.nextReturnSeq(shopId, fy));

        var sr = new SalesReturn();
        sr.setId(returnId);
        sr.setShopId(shopId);
        sr.setInvoiceId(invoiceId);
        sr.setReturnNumber(number);
        sr.setFinancialYear(fy);
        sr.setIdempotencyKey(request.idempotencyKey());
        sr.setRequestHash(requestHash);
        sr.setRefundMode(request.refundMode());
        sr.setReason(request.reason().strip());
        sr.setTaxableAmount(v.calc().taxableAmount());
        sr.setCgstAmount(v.calc().cgstAmount());
        sr.setSgstAmount(v.calc().sgstAmount());
        sr.setTaxAmount(v.calc().taxAmount());
        sr.setRoundOff(v.calc().roundOff());
        sr.setRefundTotal(v.calc().refundTotal());
        sr.setCreatedBy(me.userId());
        sr.setCreatedAt(now);
        returns.saveAndFlush(sr);

        List<SalesReturnItem> savedItems = new ArrayList<>(v.lines().size());
        for (int i = 0; i < v.lines().size(); i++) {
            InvoiceItem orig = v.targetItems().get(i);
            ReturnLineRequest line = v.lines().get(i);
            ReturnCalculator.Amounts amt = v.calc().lines().get(i);

            var ri = new SalesReturnItem();
            ri.setShopId(shopId);
            ri.setReturnId(returnId);
            ri.setInvoiceId(invoiceId);
            ri.setInvoiceItemId(orig.getId());
            ri.setProductId(orig.getProductId());
            ri.setQuantity(line.quantity());
            ri.setRestocked(Boolean.TRUE.equals(line.restocked()));
            ri.setTaxableAmount(amt.taxableAmount());
            ri.setCgstAmount(amt.cgstAmount());
            ri.setSgstAmount(amt.sgstAmount());
            ri.setLineTotal(amt.lineTotal());
            ri.setSerialNumbers(line.serialNumbers().stream().map(String::strip).toList());
            savedItems.add(ri);

            orig.setReturnedQuantity(orig.getReturnedQuantity().add(line.quantity()));
        }
        returnItems.saveAll(savedItems);
        invoice.setStatus(v.emptiesInvoice() ? InvoiceStatus.RETURNED : InvoiceStatus.PARTIALLY_RETURNED);
        invoice.setUpdatedAt(now);
        invoices.flush();
        invoiceItems.flush();

        if (!stockChanges.isEmpty()) {
            inventory.record(stockChanges, MovementType.RETURN, ReferenceType.RETURN, returnId, now);
        }

        Map<UUID, String> itemNames = v.allItems().stream()
                .collect(Collectors.toMap(InvoiceItem::getId, InvoiceItem::getProductNameSnapshot));
        String userName = mapper.loadUserNames(shopId, Set.of(me.userId())).get(me.userId());
        return new CreateResult(toResponse(sr, savedItems, itemNames, userName), false);
    }

    private ValidatedReturn validateAndCalculate(UUID shopId, Invoice invoice,
                                                 List<ReturnLineRequest> lines) {
        List<InvoiceItem> allItems = invoiceItems.findByShopIdAndInvoiceIdOrderByLineNo(shopId, invoice.getId());
        Map<UUID, InvoiceItem> itemMap = allItems.stream()
                .collect(Collectors.toMap(InvoiceItem::getId, Function.identity()));

        List<SalesReturn> priorReturns = returns.findByShopIdAndInvoiceIdOrderByCreatedAt(shopId, invoice.getId());
        Map<UUID, Set<String>> returnedSerialsByItem = new HashMap<>();
        if (!priorReturns.isEmpty()) {
            List<UUID> priorIds = priorReturns.stream().map(SalesReturn::getId).toList();
            for (SalesReturnItem ri : returnItems.findByShopIdAndReturnIdIn(shopId, priorIds)) {
                returnedSerialsByItem
                        .computeIfAbsent(ri.getInvoiceItemId(), k -> new HashSet<>())
                        .addAll(ri.getSerialNumbers());
            }
        }

        Set<UUID> seenItems = new HashSet<>();
        List<InvoiceItem> targetItems = new ArrayList<>(lines.size());
        Map<UUID, BigDecimal> returningByItem = new HashMap<>();
        List<ReturnCalculator.Line> calcLines = new ArrayList<>(lines.size());

        for (int i = 0; i < lines.size(); i++) {
            ReturnLineRequest line = lines.get(i);
            if (!seenItems.add(line.invoiceItemId())) {
                throw ApiException.invalid("items[" + i + "].invoiceItemId",
                        "Duplicate invoice item in return");
            }
            InvoiceItem item = itemMap.get(line.invoiceItemId());
            if (item == null) {
                throw ApiException.notFound("Invoice item");
            }
            if (!item.getUnitSnapshot().fractional()
                    && line.quantity().stripTrailingZeros().scale() > 0) {
                throw ApiException.invalid("items[" + i + "].quantity",
                        item.getUnitSnapshot() + " requires a whole number");
            }
            BigDecimal remaining = item.getQuantity().subtract(item.getReturnedQuantity());
            if (line.quantity().compareTo(remaining) > 0) {
                throw new ApiException(ErrorCode.RETURN_QUANTITY_EXCEEDED,
                        "Return quantity exceeds remaining quantity for " + item.getProductNameSnapshot());
            }

            if (!item.getSerialNumbers().isEmpty()) {
                if (line.quantity().stripTrailingZeros().scale() > 0
                        || line.serialNumbers().size() != line.quantity().intValueExact()) {
                    throw ApiException.invalid("items[" + i + "].serialNumbers",
                            "Serial numbers count must match return quantity");
                }
                Set<String> allowed = new HashSet<>(item.getSerialNumbers());
                Set<String> alreadyReturned = returnedSerialsByItem.getOrDefault(item.getId(), Set.of());
                Set<String> seenSerials = new HashSet<>();
                for (String raw : line.serialNumbers()) {
                    String serial = raw.strip();
                    if (!allowed.contains(serial) || alreadyReturned.contains(serial)
                            || !seenSerials.add(serial)) {
                        throw ApiException.invalid("items[" + i + "].serialNumbers",
                                "Invalid or already returned serial number: " + serial);
                    }
                }
            } else if (!line.serialNumbers().isEmpty()) {
                throw ApiException.invalid("items[" + i + "].serialNumbers",
                        "This invoice item has no tracked serial numbers");
            }

            targetItems.add(item);
            returningByItem.put(item.getId(), line.quantity());
            calcLines.add(new ReturnCalculator.Line(
                    item.getQuantity(),
                    item.getReturnedQuantity(),
                    line.quantity(),
                    item.getTaxableAmount(),
                    item.getCgstAmount(),
                    item.getSgstAmount()));
        }

        boolean emptiesInvoice = allItems.stream().allMatch(it ->
                it.getReturnedQuantity().add(returningByItem.getOrDefault(it.getId(), BigDecimal.ZERO))
                        .compareTo(it.getQuantity()) == 0);
        BigDecimal previouslyRefunded = priorReturns.stream()
                .map(SalesReturn::getRefundTotal)
                .reduce(Money.ZERO, BigDecimal::add);

        ReturnCalculator.Result calc = ReturnCalculator.calculate(
                calcLines, emptiesInvoice, invoice.getGrandTotal(), previouslyRefunded);
        return new ValidatedReturn(invoice, allItems, targetItems, lines, calc, emptiesInvoice);
    }

    private static ReturnResponse toResponse(SalesReturn r, List<SalesReturnItem> items,
                                             Map<UUID, String> itemNames, String createdByName) {
        List<ReturnItemResponse> mappedItems = items.stream()
                .map(ri -> new ReturnItemResponse(
                        ri.getId(),
                        ri.getInvoiceItemId(),
                        ri.getProductId(),
                        itemNames.get(ri.getInvoiceItemId()),
                        ri.getQuantity(),
                        ri.isRestocked(),
                        ri.getTaxableAmount(),
                        ri.getCgstAmount(),
                        ri.getSgstAmount(),
                        ri.getLineTotal(),
                        ri.getSerialNumbers()))
                .toList();
        return new ReturnResponse(
                r.getId(),
                r.getInvoiceId(),
                r.getReturnNumber(),
                r.getFinancialYear(),
                r.getRefundMode(),
                r.getReason(),
                r.getTaxableAmount(),
                r.getCgstAmount(),
                r.getSgstAmount(),
                r.getTaxAmount(),
                r.getRoundOff(),
                r.getRefundTotal(),
                r.getCreatedBy(),
                createdByName,
                r.getCreatedAt(),
                mappedItems);
    }
}

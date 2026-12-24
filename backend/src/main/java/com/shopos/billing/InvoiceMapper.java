package com.shopos.billing;

import com.shopos.billing.dto.CartItemRequest;
import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.InvoiceItemResponse;
import com.shopos.billing.dto.InvoicePreviewResponse;
import com.shopos.billing.dto.InvoiceResponse;
import com.shopos.billing.dto.InvoiceSummaryResponse;
import com.shopos.billing.dto.PreviewItemResponse;
import com.shopos.catalog.Product;
import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.security.CurrentUser;
import com.shopos.customer.Customer;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class InvoiceMapper {
    private final InvoiceItemRepository itemsRepo;
    private final ShopOsProperties props;
    private final JdbcClient jdbc;

    public InvoiceMapper(InvoiceItemRepository itemsRepo, ShopOsProperties props, JdbcClient jdbc) {
        this.itemsRepo = itemsRepo;
        this.props = props;
        this.jdbc = jdbc;
    }

    public InvoicePreviewResponse toPreview(List<Product> products, List<CartItemRequest> requests,
                                            InvoiceCalculator.Totals totals) {
        List<PreviewItemResponse> previewItems = new ArrayList<>(products.size());
        for (int i = 0; i < products.size(); i++) {
            Product p = products.get(i);
            CartItemRequest req = requests.get(i);
            InvoiceCalculator.LineResult line = totals.lines().get(i);
            previewItems.add(new PreviewItemResponse(
                    line.lineNo(),
                    p.getId(),
                    p.getName(),
                    p.getUnit(),
                    req.quantity(),
                    p.getSellingPrice(),
                    line.grossAmount(),
                    line.lineDiscountAmount(),
                    line.billDiscountShare(),
                    line.taxRate(),
                    p.isTaxInclusive(),
                    line.taxableAmount(),
                    line.cgstAmount(),
                    line.sgstAmount(),
                    line.lineTotal()));
        }
        return new InvoicePreviewResponse(
                List.copyOf(previewItems),
                totals.subtotal(),
                totals.lineDiscountTotal(),
                totals.billDiscountAmount(),
                totals.taxableAmount(),
                totals.cgstAmount(),
                totals.sgstAmount(),
                totals.taxAmount(),
                totals.roundOff(),
                totals.grandTotal());
    }

    public Invoice newInvoice(CurrentUser me, GstRegistrationType gstType, Customer customer,
                              InvoiceCreateRequest request, String requestHash,
                              InvoiceCalculator.Totals totals, Payment payment,
                              String invoiceNumber, String fy, String publicToken, Instant now) {
        var invoice = new Invoice();
        invoice.setId(UUID.randomUUID());
        invoice.setShopId(me.shopId());
        invoice.setInvoiceNumber(invoiceNumber);
        invoice.setFinancialYear(fy);
        invoice.setPublicToken(publicToken);
        invoice.setIdempotencyKey(request.idempotencyKey());
        invoice.setRequestHash(requestHash);
        if (customer != null) {
            invoice.setCustomerId(customer.getId());
            invoice.setCustomerNameSnapshot(customer.getName());
            invoice.setCustomerPhoneSnapshot(customer.getPhone());
            invoice.setCustomerGstinSnapshot(customer.getGstin());
        }
        invoice.setGstRegistrationTypeSnapshot(gstType);
        invoice.setCreatedBy(me.userId());
        invoice.setSubtotal(totals.subtotal());
        invoice.setLineDiscountTotal(totals.lineDiscountTotal());
        invoice.setBillDiscountAmount(totals.billDiscountAmount());
        invoice.setTaxableAmount(totals.taxableAmount());
        invoice.setCgstAmount(totals.cgstAmount());
        invoice.setSgstAmount(totals.sgstAmount());
        invoice.setTaxAmount(totals.taxAmount());
        invoice.setRoundOff(totals.roundOff());
        invoice.setGrandTotal(totals.grandTotal());
        invoice.setPaymentMode(payment.paymentMode());
        invoice.setPaidAmount(payment.paidAmount());
        invoice.setCreditAmount(payment.creditAmount());
        invoice.setPaymentDetails(payment.details());
        invoice.setStatus(InvoiceStatus.COMPLETED);
        invoice.setCreatedAt(now);
        invoice.setUpdatedAt(now);
        return invoice;
    }

    public List<InvoiceItem> newItems(Invoice invoice, List<Product> products,
                                      List<CartItemRequest> requests, InvoiceCalculator.Totals totals) {
        List<InvoiceItem> out = new ArrayList<>(products.size());
        for (int i = 0; i < products.size(); i++) {
            Product p = products.get(i);
            CartItemRequest req = requests.get(i);
            InvoiceCalculator.LineResult line = totals.lines().get(i);

            var item = new InvoiceItem();
            item.setShopId(invoice.getShopId());
            item.setInvoiceId(invoice.getId());
            item.setProductId(p.getId());
            item.setLineNo((short) line.lineNo());
            item.setProductNameSnapshot(p.getName());
            item.setBarcodeSnapshot(p.getBarcode());
            item.setHsnCodeSnapshot(p.getHsnCode());
            item.setUnitSnapshot(p.getUnit());
            item.setQuantity(req.quantity());
            item.setUnitPrice(p.getSellingPrice());
            item.setMrpSnapshot(p.getMrp());
            item.setCostPriceSnapshot(p.getCostPrice());
            item.setTaxRate(line.taxRate());
            item.setTaxInclusive(p.isTaxInclusive());
            item.setGrossAmount(line.grossAmount());
            item.setLineDiscountAmount(line.lineDiscountAmount());
            item.setBillDiscountShare(line.billDiscountShare());
            item.setTaxableAmount(line.taxableAmount());
            item.setCgstAmount(line.cgstAmount());
            item.setSgstAmount(line.sgstAmount());
            item.setLineTotal(line.lineTotal());
            item.setSerialNumbers(req.serialNumbers().stream().map(String::strip).toList());
            item.setReturnedQuantity(BigDecimal.ZERO);
            out.add(item);
        }
        return out;
    }

    public InvoiceResponse toResponse(Invoice invoice, boolean canSeeCost) {
        List<InvoiceItem> lines = itemsRepo.findByShopIdAndInvoiceIdOrderByLineNo(
                invoice.getShopId(), invoice.getId());
        return toResponse(invoice, lines, canSeeCost);
    }

    public InvoiceResponse toResponse(Invoice invoice, List<InvoiceItem> lines, boolean canSeeCost) {
        String createdByName = loadUserNames(invoice.getShopId(), Set.of(invoice.getCreatedBy()))
                .get(invoice.getCreatedBy());
        return new InvoiceResponse(
                invoice.getId(),
                invoice.getInvoiceNumber(),
                invoice.getFinancialYear(),
                invoice.getPublicToken(),
                publicUrl(invoice.getPublicToken()),
                invoice.getIdempotencyKey(),
                invoice.getCustomerId(),
                invoice.getCustomerNameSnapshot(),
                invoice.getCustomerPhoneSnapshot(),
                invoice.getCustomerGstinSnapshot(),
                invoice.getGstRegistrationTypeSnapshot(),
                invoice.getCreatedBy(),
                createdByName,
                invoice.getSubtotal(),
                invoice.getLineDiscountTotal(),
                invoice.getBillDiscountAmount(),
                invoice.getTaxableAmount(),
                invoice.getCgstAmount(),
                invoice.getSgstAmount(),
                invoice.getTaxAmount(),
                invoice.getRoundOff(),
                invoice.getGrandTotal(),
                invoice.getPaymentMode(),
                invoice.getPaidAmount(),
                invoice.getCreditAmount(),
                invoice.getPaymentDetails(),
                invoice.getStatus(),
                lines.stream().map(l -> toItemResponse(l, canSeeCost)).toList(),
                invoice.getCreatedAt(),
                invoice.getUpdatedAt());
    }

    public InvoiceSummaryResponse toSummary(Invoice invoice, String createdByName) {
        return new InvoiceSummaryResponse(
                invoice.getId(),
                invoice.getInvoiceNumber(),
                invoice.getCustomerNameSnapshot(),
                invoice.getGrandTotal(),
                invoice.getPaymentMode(),
                invoice.getCreditAmount(),
                invoice.getStatus(),
                createdByName,
                invoice.getCreatedAt());
    }

    public Map<UUID, String> loadUserNames(UUID shopId, Set<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> names = new HashMap<>();
        jdbc.sql("SELECT id, full_name FROM users WHERE shop_id = :shopId AND id IN (:ids)")
                .param("shopId", shopId)
                .param("ids", userIds)
                .query(rs -> {
                    names.put(rs.getObject("id", UUID.class), rs.getString("full_name"));
                });
        return names;
    }

    private InvoiceItemResponse toItemResponse(InvoiceItem item, boolean canSeeCost) {
        return new InvoiceItemResponse(
                item.getId(),
                item.getProductId(),
                item.getLineNo(),
                item.getProductNameSnapshot(),
                item.getBarcodeSnapshot(),
                item.getHsnCodeSnapshot(),
                item.getUnitSnapshot(),
                item.getQuantity(),
                item.getUnitPrice(),
                item.getMrpSnapshot(),
                canSeeCost ? item.getCostPriceSnapshot() : null,
                item.getTaxRate(),
                item.isTaxInclusive(),
                item.getGrossAmount(),
                item.getLineDiscountAmount(),
                item.getBillDiscountShare(),
                item.getTaxableAmount(),
                item.getCgstAmount(),
                item.getSgstAmount(),
                item.getLineTotal(),
                item.getSerialNumbers(),
                item.getReturnedQuantity());
    }

    private String publicUrl(String publicToken) {
        return props.publicAppUrl().replaceAll("/+$", "") + "/bill/" + publicToken;
    }
}

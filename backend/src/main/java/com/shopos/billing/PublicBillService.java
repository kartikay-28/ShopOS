package com.shopos.billing;

import com.shopos.billing.dto.PublicBillItem;
import com.shopos.billing.dto.PublicBillResponse;
import com.shopos.billing.dto.PublicPayment;
import com.shopos.billing.dto.PublicReturn;
import com.shopos.billing.dto.PublicShop;
import com.shopos.common.error.ApiException;
import com.shopos.common.security.RateLimiter;
import com.shopos.shop.Shop;
import com.shopos.shop.ShopRepository;
import java.time.Duration;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PublicBillService {
    private static final int RATE_LIMIT_MAX = 60;
    private static final Duration RATE_LIMIT_WINDOW = Duration.ofMinutes(1);

    private final InvoiceRepository invoices;
    private final InvoiceItemRepository items;
    private final SalesReturnRepository returns;
    private final ShopRepository shops;
    private final RateLimiter rateLimiter;

    public PublicBillService(InvoiceRepository invoices, InvoiceItemRepository items,
                             SalesReturnRepository returns, ShopRepository shops, RateLimiter rateLimiter) {
        this.invoices = invoices;
        this.items = items;
        this.returns = returns;
        this.shops = shops;
        this.rateLimiter = rateLimiter;
    }

    @Transactional(readOnly = true)
    public PublicBillResponse get(String publicToken, String remoteAddr) {
        String key = "bill:" + (remoteAddr == null ? "unknown" : remoteAddr);
        rateLimiter.check(key, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW);
        rateLimiter.hit(key, RATE_LIMIT_WINDOW);

        Invoice invoice = invoices.findByPublicToken(publicToken)
                .orElseThrow(() -> ApiException.notFound("Bill"));
        Shop shop = shops.findById(invoice.getShopId())
                .orElseThrow(() -> ApiException.notFound("Shop"));
        List<InvoiceItem> invoiceItems = items.findByShopIdAndInvoiceIdOrderByLineNo(
                invoice.getShopId(), invoice.getId());
        List<SalesReturn> invoiceReturns = returns.findByShopIdAndInvoiceIdOrderByCreatedAt(
                invoice.getShopId(), invoice.getId());

        var publicShop = new PublicShop(
                shop.getName(),
                shop.getAddressLine(),
                shop.getCity(),
                shop.getStateCode(),
                shop.getPincode(),
                shop.getPhone(),
                shop.getGstin(),
                shop.getConfigJson().billing().receiptFooter());

        List<PublicBillItem> publicItems = invoiceItems.stream()
                .map(it -> new PublicBillItem(
                        it.getLineNo(),
                        it.getProductNameSnapshot(),
                        it.getHsnCodeSnapshot(),
                        it.getUnitSnapshot(),
                        it.getQuantity(),
                        it.getUnitPrice(),
                        it.getLineDiscountAmount(),
                        it.getBillDiscountShare(),
                        it.getTaxRate(),
                        it.getTaxableAmount(),
                        it.getCgstAmount(),
                        it.getSgstAmount(),
                        it.getLineTotal(),
                        it.getSerialNumbers(),
                        it.getReturnedQuantity()))
                .toList();

        List<PublicPayment> publicPayments = invoice.getPaymentDetails().splits().stream()
                .map(s -> new PublicPayment(s.mode(), s.amount()))
                .toList();

        List<PublicReturn> publicReturns = invoiceReturns.stream()
                .map(r -> new PublicReturn(r.getReturnNumber(), r.getRefundTotal(), r.getCreatedAt()))
                .toList();

        return new PublicBillResponse(
                publicShop,
                invoice.getInvoiceNumber(),
                invoice.getCreatedAt(),
                invoice.getGstRegistrationTypeSnapshot(),
                invoice.getCustomerNameSnapshot(),
                maskPhone(invoice.getCustomerPhoneSnapshot()),
                publicItems,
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
                publicPayments,
                invoice.getStatus(),
                publicReturns,
                shop.isDemo());
    }

    private static String maskPhone(String phone) {
        if (phone == null || phone.length() < 4) {
            return null;
        }
        return "XXXXXX" + phone.substring(phone.length() - 4);
    }
}

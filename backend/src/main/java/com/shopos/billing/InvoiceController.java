package com.shopos.billing;

import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.InvoicePreviewRequest;
import com.shopos.billing.dto.InvoicePreviewResponse;
import com.shopos.billing.dto.InvoiceResponse;
import com.shopos.billing.dto.InvoiceSummaryResponse;
import com.shopos.common.web.PageResponse;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/invoices")
public class InvoiceController {
    private final BillingService billing;

    public InvoiceController(BillingService billing) {
        this.billing = billing;
    }

    @PostMapping("/preview")
    public InvoicePreviewResponse preview(@Valid @RequestBody InvoicePreviewRequest request) {
        return billing.preview(request);
    }

    @PostMapping
    public ResponseEntity<InvoiceResponse> create(@Valid @RequestBody InvoiceCreateRequest request) {
        var result = billing.createInvoice(request);
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(result.invoice());
    }

    @GetMapping
    public PageResponse<InvoiceSummaryResponse> list(
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) UUID customerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return billing.list(from, to, q, customerId, page, size);
    }

    @GetMapping("/{id}")
    public InvoiceResponse get(@PathVariable UUID id) {
        return billing.get(id);
    }
}

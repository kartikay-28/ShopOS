package com.shopos.customer;

import com.shopos.common.web.PageResponse;
import com.shopos.customer.dto.CustomerRequest;
import com.shopos.customer.dto.CustomerResponse;
import com.shopos.customer.dto.LedgerAdjustmentRequest;
import com.shopos.customer.dto.LedgerEntryResponse;
import com.shopos.customer.dto.UdhaarPaymentRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/customers")
public class CustomerController {
    private final CustomerService customers;
    private final CustomerLedgerService ledger;

    public CustomerController(CustomerService customers, CustomerLedgerService ledger) {
        this.customers = customers;
        this.ledger = ledger;
    }

    @GetMapping
    public PageResponse<CustomerResponse> list(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return customers.list(q, page, size);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CustomerResponse create(@Valid @RequestBody CustomerRequest request) {
        return customers.create(request);
    }

    @GetMapping("/{id}")
    public CustomerResponse get(@PathVariable UUID id) {
        return customers.get(id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public CustomerResponse update(@PathVariable UUID id, @Valid @RequestBody CustomerRequest request) {
        return customers.update(id, request);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id) {
        customers.deactivate(id);
    }

    @GetMapping("/{id}/ledger")
    public PageResponse<LedgerEntryResponse> history(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return ledger.history(id, page, size);
    }

    @PostMapping("/{id}/payments")
    public ResponseEntity<LedgerEntryResponse> recordPayment(
            @PathVariable UUID id, @Valid @RequestBody UdhaarPaymentRequest request) {
        var result = ledger.recordPayment(id, request);
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(result.entry());
    }

    @PostMapping("/{id}/ledger-adjustments")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ResponseEntity<LedgerEntryResponse> adjust(
            @PathVariable UUID id, @Valid @RequestBody LedgerAdjustmentRequest request) {
        var result = ledger.adjust(id, request);
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(result.entry());
    }
}

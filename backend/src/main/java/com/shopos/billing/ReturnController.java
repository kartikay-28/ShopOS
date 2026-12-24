package com.shopos.billing;

import com.shopos.billing.dto.ReturnCreateRequest;
import com.shopos.billing.dto.ReturnPreviewRequest;
import com.shopos.billing.dto.ReturnPreviewResponse;
import com.shopos.billing.dto.ReturnResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/invoices/{invoiceId}/returns")
public class ReturnController {
    private final ReturnService returns;

    public ReturnController(ReturnService returns) {
        this.returns = returns;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public List<ReturnResponse> list(@PathVariable UUID invoiceId) {
        return returns.list(invoiceId);
    }

    @PostMapping("/preview")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ReturnPreviewResponse preview(@PathVariable UUID invoiceId,
                                         @Valid @RequestBody ReturnPreviewRequest request) {
        return returns.preview(invoiceId, request);
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ResponseEntity<ReturnResponse> create(@PathVariable UUID invoiceId,
                                                 @Valid @RequestBody ReturnCreateRequest request) {
        var result = returns.create(invoiceId, request);
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(result.salesReturn());
    }
}

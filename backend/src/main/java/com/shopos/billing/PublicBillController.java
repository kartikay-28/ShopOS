package com.shopos.billing;

import com.shopos.billing.dto.PublicBillResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/public/bills")
public class PublicBillController {
    private final PublicBillService publicBills;

    public PublicBillController(PublicBillService publicBills) {
        this.publicBills = publicBills;
    }

    @GetMapping("/{publicToken}")
    public ResponseEntity<PublicBillResponse> get(@PathVariable String publicToken, HttpServletRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Robots-Tag", "noindex")
                .body(publicBills.get(publicToken, request.getRemoteAddr()));
    }
}

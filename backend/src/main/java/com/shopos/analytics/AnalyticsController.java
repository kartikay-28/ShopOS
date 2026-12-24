package com.shopos.analytics;

import com.shopos.analytics.dto.DashboardResponse;
import com.shopos.analytics.dto.Gstr1WarningsResponse;
import com.shopos.analytics.dto.UdhaarSummaryResponse;
import com.shopos.catalog.dto.ProductResponse;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {
    private static final MediaType TEXT_CSV_UTF8 = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final AnalyticsService analytics;
    private final Gstr1Service gstr1;

    public AnalyticsController(AnalyticsService analytics, Gstr1Service gstr1) {
        this.analytics = analytics;
        this.gstr1 = gstr1;
    }

    @GetMapping("/dashboard")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public DashboardResponse dashboard(
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to) {
        return analytics.dashboard(from, to);
    }

    @GetMapping("/low-stock")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public List<ProductResponse> lowStock() {
        return analytics.lowStock();
    }

    @GetMapping("/udhaar")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public UdhaarSummaryResponse udhaar() {
        return analytics.udhaar();
    }

    @GetMapping("/expiring")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public List<ProductResponse> expiring() {
        return analytics.expiring();
    }

    @GetMapping("/gstr1/warnings")
    @PreAuthorize("hasRole('OWNER')")
    public Gstr1WarningsResponse gstr1Warnings(@RequestParam String month) {
        return gstr1.warnings(month);
    }

    @GetMapping("/gstr1")
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<byte[]> gstr1Export(
            @RequestParam String month,
            @RequestParam Gstr1Section section) {
        var file = gstr1.export(month, section);
        return ResponseEntity.ok()
                .contentType(TEXT_CSV_UTF8)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.filename()).build().toString())
                .body(file.csvBytes());
    }
}

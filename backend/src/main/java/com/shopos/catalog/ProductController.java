package com.shopos.catalog;

import com.shopos.catalog.dto.BarcodeBatchRequest;
import com.shopos.catalog.dto.CatalogResponse;
import com.shopos.catalog.dto.ProductCreateRequest;
import com.shopos.catalog.dto.ProductImageRequest;
import com.shopos.catalog.dto.ProductImportRequest;
import com.shopos.catalog.dto.ProductImportResponse;
import com.shopos.catalog.dto.ProductResponse;
import com.shopos.catalog.dto.ProductUpdateRequest;
import com.shopos.catalog.dto.QuickProductRequest;
import com.shopos.common.web.PageResponse;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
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
@RequestMapping("/api/v1/products")
public class ProductController {
    private final ProductService products;
    private final ProductImportService importer;

    public ProductController(ProductService products, ProductImportService importer) {
        this.products = products;
        this.importer = importer;
    }

    @GetMapping
    public PageResponse<ProductResponse> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Boolean lowStock,
            @RequestParam(required = false) Boolean missingImage,
            @RequestParam(required = false) Boolean missingBarcode,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return products.list(q, category, lowStock, missingImage, missingBarcode, page, size);
    }

    @GetMapping("/catalog")
    public CatalogResponse catalog(@RequestParam(required = false) Instant updatedSince) {
        return products.catalog(updatedSince);
    }

    @GetMapping("/search")
    public List<ProductResponse> search(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "20") int limit) {
        return products.search(q, limit);
    }

    @GetMapping("/barcode/{code}")
    public ProductResponse getByBarcode(@PathVariable String code) {
        return products.getByBarcode(code);
    }

    @GetMapping("/{id}")
    public ProductResponse get(@PathVariable UUID id) {
        return products.get(id);
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    @ResponseStatus(HttpStatus.CREATED)
    public ProductResponse create(@Valid @RequestBody ProductCreateRequest request) {
        return products.create(request);
    }

    @PostMapping("/quick")
    @ResponseStatus(HttpStatus.CREATED)
    public ProductResponse quickCreate(@Valid @RequestBody QuickProductRequest request) {
        return products.quickCreate(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ProductResponse update(@PathVariable UUID id, @Valid @RequestBody ProductUpdateRequest request) {
        return products.update(id, request);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id) {
        products.deactivate(id);
    }

    @PostMapping("/{id}/barcode")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ProductResponse assignBarcode(@PathVariable UUID id) {
        return products.assignBarcode(id);
    }

    @PostMapping("/barcodes")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public List<ProductResponse> assignBarcodes(@Valid @RequestBody BarcodeBatchRequest request) {
        return products.assignBarcodes(request);
    }

    @PutMapping("/{id}/image")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ProductResponse setImage(@PathVariable UUID id, @Valid @RequestBody ProductImageRequest request) {
        return products.setImage(id, request);
    }

    @DeleteMapping("/{id}/image")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ProductResponse removeImage(@PathVariable UUID id) {
        return products.removeImage(id);
    }

    @PostMapping("/import")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public ResponseEntity<ProductImportResponse> importRows(@Valid @RequestBody ProductImportRequest request) {
        ProductImportResponse response = importer.importRows(request);
        HttpStatus status = (!response.dryRun() && response.errors().isEmpty())
                ? HttpStatus.CREATED
                : HttpStatus.OK;
        return ResponseEntity.status(status).body(response);
    }
}

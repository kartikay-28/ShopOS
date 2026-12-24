package com.shopos.catalog;

import com.shopos.catalog.dto.ProductResponse;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
public class ProductMapper {
    public ProductResponse toResponse(Product product, boolean canSeeCost) {
        return new ProductResponse(
                product.getId(),
                product.getName(),
                product.getSku(),
                product.getBarcode(),
                product.getBarcodeSource(),
                product.getCategory(),
                product.getUnit(),
                product.getHsnCode(),
                product.getSellingPrice(),
                product.getMrp(),
                canSeeCost ? product.getCostPrice() : null,
                product.getTaxRate(),
                product.isTaxInclusive(),
                product.getStockQty(),
                product.getLowStockThreshold(),
                product.getImageUrl(),
                product.getImagePublicId(),
                product.getAttributesJson() == null ? Map.of() : product.getAttributesJson(),
                product.isActive(),
                product.getCreatedAt(),
                product.getUpdatedAt());
    }
}

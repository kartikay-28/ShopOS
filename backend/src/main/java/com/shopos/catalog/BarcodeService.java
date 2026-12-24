package com.shopos.catalog;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.shop.SequenceAllocator;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BarcodeService {
    private final SequenceAllocator sequences;
    private final ProductRepository products;

    public BarcodeService(SequenceAllocator sequences, ProductRepository products) {
        this.sequences = sequences;
        this.products = products;
    }

    /** Next unused SHP- code. Skips codes a user typed by hand. */
    @Transactional(propagation = Propagation.MANDATORY)
    public String nextInternalCode(UUID shopId) {
        for (int attempt = 0; attempt < 1000; attempt++) {
            String code = "SHP-%06d".formatted(sequences.nextBarcodeSeq(shopId));
            if (!products.existsByShopIdAndBarcodeAndIsActiveTrue(shopId, code)) {
                return code;
            }
        }
        throw new ApiException(ErrorCode.INTERNAL_ERROR, "Could not allocate a barcode");
    }
}

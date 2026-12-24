package com.shopos.shop;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.shop.dto.ShopConfig;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SequenceAllocator {
    public record LockedShop(UUID id, GstRegistrationType gstRegistrationType, String invoicePrefix,
                             ShopConfig configJson) {}

    private final JdbcClient jdbc;
    private final ObjectMapper mapper;

    public SequenceAllocator(JdbcClient jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public LockedShop lockShop(UUID shopId) {
        return jdbc.sql("""
                        SELECT id, gst_registration_type, invoice_prefix, config_json::text AS config_json
                        FROM shops
                        WHERE id = :shopId
                        FOR NO KEY UPDATE
                        """)
                .param("shopId", shopId)
                .query((rs, n) -> new LockedShop(
                        rs.getObject("id", UUID.class),
                        GstRegistrationType.valueOf(rs.getString("gst_registration_type")),
                        rs.getString("invoice_prefix"),
                        readConfig(rs.getString("config_json"))))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Shop"));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public int nextInvoiceSeq(UUID shopId, String fy) {
        return jdbc.sql("""
                        UPDATE shops
                        SET next_invoice_seq = CASE WHEN invoice_fy = :fy THEN next_invoice_seq + 1 ELSE 2 END,
                            invoice_fy = :fy
                        WHERE id = :shopId
                        RETURNING next_invoice_seq - 1
                        """)
                .param("shopId", shopId)
                .param("fy", fy)
                .query(Integer.class)
                .single();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public int nextReturnSeq(UUID shopId, String fy) {
        return jdbc.sql("""
                        UPDATE shops
                        SET next_return_seq = CASE WHEN return_fy = :fy THEN next_return_seq + 1 ELSE 2 END,
                            return_fy = :fy
                        WHERE id = :shopId
                        RETURNING next_return_seq - 1
                        """)
                .param("shopId", shopId)
                .param("fy", fy)
                .query(Integer.class)
                .single();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public long nextBarcodeSeq(UUID shopId) {
        return jdbc.sql("""
                        UPDATE shops
                        SET next_barcode_seq = next_barcode_seq + 1
                        WHERE id = :shopId
                        RETURNING next_barcode_seq - 1
                        """)
                .param("shopId", shopId)
                .query(Long.class)
                .single();
    }

    private ShopConfig readConfig(String json) {
        try {
            return mapper.readValue(json, ShopConfig.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid shop config JSON", e);
        }
    }
}

package com.shopos.inventory;

import com.shopos.common.model.Unit;
import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StockWriter {
    public record LockedStock(String name, Unit unit, BigDecimal stockQty) {}

    private final JdbcClient jdbc;

    public StockWriter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<BigDecimal> deduct(UUID shopId, UUID productId, BigDecimal qty) {
        return jdbc.sql("""
                        UPDATE products
                        SET stock_qty = stock_qty - :qty
                        WHERE id = :id AND shop_id = :shopId AND is_active AND stock_qty >= :qty
                        RETURNING stock_qty
                        """)
                .param("qty", qty)
                .param("id", productId)
                .param("shopId", shopId)
                .query(BigDecimal.class)
                .optional();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public BigDecimal add(UUID shopId, UUID productId, BigDecimal qty) {
        return jdbc.sql("""
                        UPDATE products
                        SET stock_qty = stock_qty + :qty
                        WHERE id = :id AND shop_id = :shopId
                        RETURNING stock_qty
                        """)
                .param("qty", qty)
                .param("id", productId)
                .param("shopId", shopId)
                .query(BigDecimal.class)
                .single();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<LockedStock> lock(UUID shopId, UUID productId) {
        return jdbc.sql("""
                        SELECT name, unit, stock_qty
                        FROM products
                        WHERE id = :id AND shop_id = :shopId AND is_active
                        FOR NO KEY UPDATE
                        """)
                .param("id", productId)
                .param("shopId", shopId)
                .query((rs, n) -> new LockedStock(
                        rs.getString("name"),
                        Unit.valueOf(rs.getString("unit")),
                        rs.getBigDecimal("stock_qty")))
                .optional();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void set(UUID shopId, UUID productId, BigDecimal qty) {
        jdbc.sql("""
                        UPDATE products
                        SET stock_qty = :qty
                        WHERE id = :id AND shop_id = :shopId
                        """)
                .param("qty", qty)
                .param("id", productId)
                .param("shopId", shopId)
                .update();
    }
}

package com.shopos.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

class StartupTest extends IntegrationTest {
    @Autowired
    JdbcClient jdbc;

    @Test
    void schemaTablesAndExtensionsExist() {
        List<String> tables = jdbc.sql("""
                        SELECT table_name
                        FROM information_schema.tables
                        WHERE table_schema = 'public'
                        """)
                .query(String.class)
                .list();

        assertThat(tables).contains(
                "shops",
                "users",
                "customers",
                "products",
                "invoices",
                "invoice_items",
                "sales_returns",
                "sales_return_items",
                "inventory_movements",
                "customer_ledger_entries");

        List<String> extensions = jdbc.sql("SELECT extname FROM pg_extension")
                .query(String.class)
                .list();

        assertThat(extensions).contains("pg_trgm", "pgcrypto");
    }

    @Test
    @Transactional
    void inventoryMovementsAreAppendOnly() {
        UUID shopId = jdbc.sql("""
                        INSERT INTO shops (name, shop_type, state_code, config_json)
                        VALUES ('Startup Test Shop', 'GENERAL', '27', '{}'::jsonb)
                        RETURNING id
                        """)
                .query(UUID.class)
                .single();

        UUID userId = jdbc.sql("""
                        INSERT INTO users (shop_id, full_name, role)
                        VALUES (:shopId, 'Test Cashier', 'CASHIER')
                        RETURNING id
                        """)
                .param("shopId", shopId)
                .query(UUID.class)
                .single();

        UUID productId = jdbc.sql("""
                        INSERT INTO products (shop_id, name, selling_price)
                        VALUES (:shopId, 'Test Product', 100.00)
                        RETURNING id
                        """)
                .param("shopId", shopId)
                .query(UUID.class)
                .single();

        UUID movementId = jdbc.sql("""
                        INSERT INTO inventory_movements (
                            shop_id, product_id, movement_type, quantity_delta,
                            stock_before, stock_after, reference_type, reference_id, note, created_by)
                        VALUES (
                            :shopId, :productId, 'OPENING', 5.000,
                            0.000, 5.000, 'PRODUCT', :productId, 'startup test', :userId)
                        RETURNING id
                        """)
                .param("shopId", shopId)
                .param("productId", productId)
                .param("userId", userId)
                .query(UUID.class)
                .single();

        assertThatThrownBy(() -> jdbc.sql("UPDATE inventory_movements SET note = 'tampered' WHERE id = :id")
                .param("id", movementId)
                .update())
                .isInstanceOf(DataAccessException.class);
    }
}

-- ### FILE: docs/04-DB-SCHEMA.sql
-- =============================================================================
-- ShopOS : Flyway migration V1
-- Copy verbatim to: backend/src/main/resources/db/migration/V1__init_schema.sql
-- Target: PostgreSQL 16 (Neon)
--
-- NAMING CONTRACT (binding for Java records, JSON and TypeScript)
--   field name = camelCase of the column name, with no renaming or abbreviation.
--   stock_qty -> stockQty, config_json -> configJson, is_active -> isActive,
--   product_name_snapshot -> productNameSnapshot.
--   Keys inside JSONB documents are already camelCase.
--
-- TYPE MAPPING
--   UUID          -> UUID          / string
--   NUMERIC(12,2) -> BigDecimal    / number   (money, INR)
--   NUMERIC(12,3) -> BigDecimal    / number   (quantity)
--   NUMERIC(5,2)  -> BigDecimal    / number   (percent)
--   TIMESTAMPTZ   -> Instant       / string   (ISO-8601 UTC)
--   JSONB         -> record types  / interfaces
--
-- LOCK ORDER (every writing transaction follows it; prevents deadlocks)
--   shops -> invoices/invoice_items -> products (ascending id) -> customers
--   Row locks use FOR NO KEY UPDATE, never FOR UPDATE: inserting a child row
--   takes FOR KEY SHARE on its parent, which FOR UPDATE would block.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -----------------------------------------------------------------------------
-- Trigger functions
-- -----------------------------------------------------------------------------
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;

-- Ledgers are append-only. The single exception is the demo reset, which runs
--   SET LOCAL shopos.allow_ledger_delete = 'on';
-- inside its own transaction.
CREATE FUNCTION forbid_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('shopos.allow_ledger_delete', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23001';
END $$;

-- -----------------------------------------------------------------------------
-- shops (tenant root)
--
-- config_json:
-- {
--   "schemaVersion": 1,
--   "features": {
--     "trackExpiry": true, "trackSizeColor": false, "trackWarranty": false,
--     "trackSerialNumbers": false, "allowFractionalQty": true
--   },
--   "productAttributes": [
--     {"key":"expiryDate","label":"Expiry date","type":"DATE","required":false,"options":null}
--   ],                       // type: TEXT | NUMBER | DATE | SELECT | BOOLEAN
--   "categories": ["Staples","Snacks"],
--   "defaults": {"unit":"NOS","taxRate":0,"taxInclusive":true,"lowStockThreshold":5},
--   "billing": {
--     "roundOffToRupee": true,
--     "maxCashierDiscountPercent": 5,
--     "allowCashierQuickCreate": true,
--     "receiptFooter": "Thank you. Visit again."
--   }
-- }
-- -----------------------------------------------------------------------------
CREATE TABLE shops (
    id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name                  VARCHAR(120) NOT NULL,
    shop_type             VARCHAR(20)  NOT NULL,
    phone                 VARCHAR(10),
    address_line          VARCHAR(250),
    city                  VARCHAR(80),
    state_code            CHAR(2)      NOT NULL,          -- GST state code, e.g. '27'
    pincode               VARCHAR(6),
    gst_registration_type VARCHAR(15)  NOT NULL DEFAULT 'UNREGISTERED',
    gstin                 VARCHAR(15),
    upi_id                VARCHAR(100),
    upi_payee_name        VARCHAR(80),
    invoice_prefix        VARCHAR(4)   NOT NULL DEFAULT 'INV',
    invoice_fy            CHAR(4),                        -- '2627' = Apr 2026 to Mar 2027
    next_invoice_seq      INTEGER      NOT NULL DEFAULT 1,
    return_fy             CHAR(4),
    next_return_seq       INTEGER      NOT NULL DEFAULT 1,
    next_barcode_seq      BIGINT       NOT NULL DEFAULT 1,
    config_json           JSONB        NOT NULL,
    onboarding_completed  BOOLEAN      NOT NULL DEFAULT FALSE,
    is_demo               BOOLEAN      NOT NULL DEFAULT FALSE,
    demo_reset_at         TIMESTAMPTZ,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_shops_type CHECK (shop_type IN ('GROCERY','APPAREL','ELECTRONICS','GENERAL')),
    CONSTRAINT ck_shops_gst_type CHECK (gst_registration_type IN ('UNREGISTERED','REGULAR','COMPOSITION')),
    CONSTRAINT ck_shops_gstin CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
    CONSTRAINT ck_shops_gstin_required CHECK (gst_registration_type = 'UNREGISTERED' OR gstin IS NOT NULL),
    CONSTRAINT ck_shops_state CHECK (state_code ~ '^[0-9]{2}$'),
    CONSTRAINT ck_shops_prefix CHECK (invoice_prefix ~ '^[A-Z0-9]{1,4}$'),
    CONSTRAINT ck_shops_config CHECK (jsonb_typeof(config_json) = 'object'),
    CONSTRAINT ck_shops_seq CHECK (next_invoice_seq BETWEEN 1 AND 1000000
                               AND next_return_seq BETWEEN 1 AND 1000000
                               AND next_barcode_seq >= 1)
);

-- -----------------------------------------------------------------------------
-- users
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id             UUID        NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    full_name           VARCHAR(80) NOT NULL,
    phone               VARCHAR(10),
    password_hash       VARCHAR(72),                       -- BCrypt, strength 10
    pin_hash            VARCHAR(72),                       -- BCrypt, strength 10
    role                VARCHAR(10) NOT NULL,
    is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
    pin_failed_attempts SMALLINT    NOT NULL DEFAULT 0,
    pin_locked_until    TIMESTAMPTZ,
    token_version       INTEGER     NOT NULL DEFAULT 0,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_users_tenant UNIQUE (shop_id, id),
    CONSTRAINT ck_users_role CHECK (role IN ('OWNER','MANAGER','CASHIER')),
    CONSTRAINT ck_users_phone CHECK (phone IS NULL OR phone ~ '^[0-9]{10}$'),
    CONSTRAINT ck_users_owner CHECK (role <> 'OWNER' OR (phone IS NOT NULL AND password_hash IS NOT NULL))
);
CREATE UNIQUE INDEX ux_users_phone ON users (phone) WHERE phone IS NOT NULL;
CREATE UNIQUE INDEX ux_users_one_owner ON users (shop_id) WHERE role = 'OWNER';

-- -----------------------------------------------------------------------------
-- customers
-- -----------------------------------------------------------------------------
CREATE TABLE customers (
    id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id        UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name           VARCHAR(80)   NOT NULL,
    phone          VARCHAR(10),
    gstin          VARCHAR(15),
    address_line   VARCHAR(250),
    udhaar_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
    credit_limit   NUMERIC(12,2),                          -- NULL = no limit
    is_active      BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_customers_tenant UNIQUE (shop_id, id),
    CONSTRAINT ck_customers_phone CHECK (phone IS NULL OR phone ~ '^[0-9]{10}$'),
    CONSTRAINT ck_customers_gstin CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
    CONSTRAINT ck_customers_balance CHECK (udhaar_balance >= 0),
    CONSTRAINT ck_customers_limit CHECK (credit_limit IS NULL OR credit_limit >= 0)
);
CREATE UNIQUE INDEX ux_customers_shop_phone ON customers (shop_id, phone) WHERE phone IS NOT NULL AND is_active;
CREATE INDEX ix_customers_name_trgm ON customers USING gin (name gin_trgm_ops);
CREATE INDEX ix_customers_udhaar ON customers (shop_id, udhaar_balance DESC) WHERE udhaar_balance > 0;

-- -----------------------------------------------------------------------------
-- products
--
-- attributes_json by shop type (all keys optional unless configJson marks them required):
--   GROCERY     {"brand":"", "packSize":"", "expiryDate":"YYYY-MM-DD"}
--   APPAREL     {"brand":"", "size":"", "color":"", "styleCode":"", "material":"", "gender":""}
--   ELECTRONICS {"brand":"", "modelNumber":"", "warrantyMonths":12, "serialTracked":true}
--   GENERAL     {"brand":""}
-- The sale unit is the column "unit", not an attribute.
--
-- Search (uses ix_products_name_trgm). Run inside the read transaction first:
--   SELECT set_config('pg_trgm.word_similarity_threshold', '0.45', true);
-- then:
--   WHERE shop_id = :shopId AND is_active AND (name ILIKE :likeQ OR name %> :q)
--   ORDER BY word_similarity(:q, name) DESC, name
-- -----------------------------------------------------------------------------
CREATE TABLE products (
    id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id             UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name                VARCHAR(150)  NOT NULL,
    sku                 VARCHAR(40),
    barcode             VARCHAR(48),
    barcode_source      VARCHAR(12),
    category            VARCHAR(60),
    unit                VARCHAR(3)    NOT NULL DEFAULT 'NOS',
    hsn_code            VARCHAR(8),
    selling_price       NUMERIC(12,2) NOT NULL,
    mrp                 NUMERIC(12,2),
    cost_price          NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_rate            NUMERIC(5,2)  NOT NULL DEFAULT 0,
    tax_inclusive       BOOLEAN       NOT NULL DEFAULT TRUE,
    stock_qty           NUMERIC(12,3) NOT NULL DEFAULT 0,
    low_stock_threshold NUMERIC(12,3) NOT NULL DEFAULT 0,
    image_url           VARCHAR(500),
    image_public_id     VARCHAR(255),
    attributes_json     JSONB         NOT NULL DEFAULT '{}'::jsonb,
    is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_products_tenant UNIQUE (shop_id, id),
    CONSTRAINT ck_products_barcode CHECK (barcode IS NULL OR barcode ~ '^[A-Za-z0-9._-]{4,48}$'),
    CONSTRAINT ck_products_barcode_source CHECK (barcode_source IN ('MANUFACTURER','INTERNAL')),
    CONSTRAINT ck_products_barcode_pair CHECK ((barcode IS NULL) = (barcode_source IS NULL)),
    CONSTRAINT ck_products_unit CHECK (unit IN ('NOS','KGS','GMS','LTR','MLT','MTR','PAC','BOX','DOZ','PRS')),
    CONSTRAINT ck_products_hsn CHECK (hsn_code IS NULL OR hsn_code ~ '^[0-9]{4,8}$'),
    CONSTRAINT ck_products_money CHECK (selling_price >= 0 AND cost_price >= 0 AND (mrp IS NULL OR mrp >= 0)),
    CONSTRAINT ck_products_mrp CHECK (mrp IS NULL OR NOT tax_inclusive OR selling_price <= mrp),
    CONSTRAINT ck_products_tax CHECK (tax_rate BETWEEN 0 AND 100),
    CONSTRAINT ck_products_stock CHECK (stock_qty >= 0 AND low_stock_threshold >= 0),
    CONSTRAINT ck_products_attributes CHECK (jsonb_typeof(attributes_json) = 'object')
);
CREATE INDEX ix_products_shop_barcode ON products (shop_id, barcode);
CREATE UNIQUE INDEX ux_products_shop_barcode_active ON products (shop_id, barcode) WHERE barcode IS NOT NULL AND is_active;
CREATE UNIQUE INDEX ux_products_shop_sku_active ON products (shop_id, lower(sku)) WHERE sku IS NOT NULL AND is_active;
CREATE INDEX ix_products_name_trgm ON products USING gin (name gin_trgm_ops);
CREATE INDEX ix_products_shop_category ON products (shop_id, category) WHERE is_active;
CREATE INDEX ix_products_shop_updated ON products (shop_id, updated_at);
CREATE INDEX ix_products_low_stock ON products (shop_id) WHERE is_active AND stock_qty <= low_stock_threshold;

-- -----------------------------------------------------------------------------
-- invoices
--
-- payment_details:
-- {
--   "splits": [ {"mode":"CASH","amount":500.00,"reference":null},
--               {"mode":"UPI","amount":120.00,"reference":"UTR or note"} ],
--   "cashTendered": 500.00,
--   "changeReturned": 0.00
-- }
-- split.mode: CASH | UPI | CARD | CREDIT
-- payment_mode is the single split mode, or SPLIT when there are two or more.
-- -----------------------------------------------------------------------------
CREATE TABLE invoices (
    id                             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id                        UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    invoice_number                 VARCHAR(16)   NOT NULL,   -- PREFIX/2627/000001 (GST max 16 chars)
    financial_year                 CHAR(4)       NOT NULL,
    public_token                   VARCHAR(32)   NOT NULL,   -- base64url of 16 SecureRandom bytes
    idempotency_key                UUID          NOT NULL,
    request_hash                   CHAR(64)      NOT NULL,   -- SHA-256 hex of canonical request
    customer_id                    UUID,
    customer_name_snapshot         VARCHAR(80),
    customer_phone_snapshot        VARCHAR(10),
    customer_gstin_snapshot        VARCHAR(15),
    gst_registration_type_snapshot VARCHAR(15)   NOT NULL,
    created_by                     UUID          NOT NULL,
    subtotal                       NUMERIC(12,2) NOT NULL,   -- sum of grossAmount
    line_discount_total            NUMERIC(12,2) NOT NULL DEFAULT 0,
    bill_discount_amount           NUMERIC(12,2) NOT NULL DEFAULT 0,
    taxable_amount                 NUMERIC(12,2) NOT NULL,
    cgst_amount                    NUMERIC(12,2) NOT NULL DEFAULT 0,
    sgst_amount                    NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_amount                     NUMERIC(12,2) NOT NULL DEFAULT 0,
    round_off                      NUMERIC(4,2)  NOT NULL DEFAULT 0,
    grand_total                    NUMERIC(12,2) NOT NULL,
    payment_mode                   VARCHAR(6)    NOT NULL,
    paid_amount                    NUMERIC(12,2) NOT NULL,
    credit_amount                  NUMERIC(12,2) NOT NULL DEFAULT 0,
    payment_details                JSONB         NOT NULL,
    status                         VARCHAR(20)   NOT NULL DEFAULT 'COMPLETED',
    created_at                     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at                     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_invoices_tenant UNIQUE (shop_id, id),
    CONSTRAINT uq_invoices_number UNIQUE (shop_id, invoice_number),
    CONSTRAINT uq_invoices_idem UNIQUE (shop_id, idempotency_key),
    CONSTRAINT uq_invoices_token UNIQUE (public_token),
    CONSTRAINT fk_invoices_customer FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id),
    CONSTRAINT fk_invoices_user FOREIGN KEY (shop_id, created_by) REFERENCES users (shop_id, id),
    CONSTRAINT ck_invoices_token CHECK (length(public_token) >= 22),
    CONSTRAINT ck_invoices_mode CHECK (payment_mode IN ('CASH','UPI','CARD','CREDIT','SPLIT')),
    CONSTRAINT ck_invoices_status CHECK (status IN ('COMPLETED','PARTIALLY_RETURNED','RETURNED')),
    CONSTRAINT ck_invoices_amounts CHECK (subtotal >= 0 AND line_discount_total >= 0
        AND bill_discount_amount >= 0 AND taxable_amount >= 0 AND cgst_amount >= 0
        AND sgst_amount >= 0 AND grand_total >= 0 AND paid_amount >= 0 AND credit_amount >= 0),
    CONSTRAINT ck_invoices_tax CHECK (tax_amount = cgst_amount + sgst_amount),
    CONSTRAINT ck_invoices_total CHECK (grand_total = taxable_amount + tax_amount + round_off),
    CONSTRAINT ck_invoices_paid CHECK (grand_total = paid_amount + credit_amount),
    CONSTRAINT ck_invoices_credit_customer CHECK (credit_amount = 0 OR customer_id IS NOT NULL)
);
CREATE INDEX ix_invoices_shop_created ON invoices (shop_id, created_at DESC);
CREATE INDEX ix_invoices_shop_customer ON invoices (shop_id, customer_id, created_at DESC) WHERE customer_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- invoice_items
-- -----------------------------------------------------------------------------
CREATE TABLE invoice_items (
    id                    UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id               UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    invoice_id            UUID          NOT NULL,
    product_id            UUID          NOT NULL,
    line_no               SMALLINT      NOT NULL,
    product_name_snapshot VARCHAR(150)  NOT NULL,
    barcode_snapshot      VARCHAR(48),
    hsn_code_snapshot     VARCHAR(8),
    unit_snapshot         VARCHAR(3)    NOT NULL,
    quantity              NUMERIC(12,3) NOT NULL,
    unit_price            NUMERIC(12,2) NOT NULL,
    mrp_snapshot          NUMERIC(12,2),
    cost_price_snapshot   NUMERIC(12,2) NOT NULL,
    tax_rate              NUMERIC(5,2)  NOT NULL,           -- 0 when shop is not REGULAR
    tax_inclusive         BOOLEAN       NOT NULL,
    gross_amount          NUMERIC(12,2) NOT NULL,
    line_discount_amount  NUMERIC(12,2) NOT NULL DEFAULT 0,
    bill_discount_share   NUMERIC(12,2) NOT NULL DEFAULT 0,
    taxable_amount        NUMERIC(12,2) NOT NULL,
    cgst_amount           NUMERIC(12,2) NOT NULL DEFAULT 0,
    sgst_amount           NUMERIC(12,2) NOT NULL DEFAULT 0,
    line_total            NUMERIC(12,2) NOT NULL,
    serial_numbers        JSONB         NOT NULL DEFAULT '[]'::jsonb,
    returned_quantity     NUMERIC(12,3) NOT NULL DEFAULT 0,
    CONSTRAINT uq_items_tenant UNIQUE (shop_id, invoice_id, id),
    CONSTRAINT uq_items_line UNIQUE (invoice_id, line_no),
    CONSTRAINT uq_items_product UNIQUE (invoice_id, product_id),
    CONSTRAINT fk_items_invoice FOREIGN KEY (shop_id, invoice_id) REFERENCES invoices (shop_id, id),
    CONSTRAINT fk_items_product FOREIGN KEY (shop_id, product_id) REFERENCES products (shop_id, id),
    CONSTRAINT ck_items_qty CHECK (quantity > 0 AND returned_quantity >= 0 AND returned_quantity <= quantity),
    CONSTRAINT ck_items_amounts CHECK (unit_price >= 0 AND gross_amount >= 0
        AND line_discount_amount >= 0 AND bill_discount_share >= 0 AND taxable_amount >= 0),
    CONSTRAINT ck_items_total CHECK (line_total = taxable_amount + cgst_amount + sgst_amount),
    CONSTRAINT ck_items_serials CHECK (jsonb_typeof(serial_numbers) = 'array')
);
CREATE INDEX ix_items_shop_invoice ON invoice_items (shop_id, invoice_id);
CREATE INDEX ix_items_shop_product ON invoice_items (shop_id, product_id);
CREATE INDEX ix_items_serials ON invoice_items USING gin (serial_numbers);

-- -----------------------------------------------------------------------------
-- sales_returns / sales_return_items (credit notes)
-- -----------------------------------------------------------------------------
CREATE TABLE sales_returns (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id         UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    invoice_id      UUID          NOT NULL,
    return_number   VARCHAR(16)   NOT NULL,                 -- CN/2627/000001
    financial_year  CHAR(4)       NOT NULL,
    idempotency_key UUID          NOT NULL,
    request_hash    CHAR(64)      NOT NULL,
    refund_mode     VARCHAR(6)    NOT NULL,
    reason          VARCHAR(200)  NOT NULL,
    taxable_amount  NUMERIC(12,2) NOT NULL,
    cgst_amount     NUMERIC(12,2) NOT NULL DEFAULT 0,
    sgst_amount     NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
    round_off       NUMERIC(4,2)  NOT NULL DEFAULT 0,
    refund_total    NUMERIC(12,2) NOT NULL,
    created_by      UUID          NOT NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_returns_tenant UNIQUE (shop_id, invoice_id, id),
    CONSTRAINT uq_returns_number UNIQUE (shop_id, return_number),
    CONSTRAINT uq_returns_idem UNIQUE (shop_id, idempotency_key),
    CONSTRAINT fk_returns_invoice FOREIGN KEY (shop_id, invoice_id) REFERENCES invoices (shop_id, id),
    CONSTRAINT fk_returns_user FOREIGN KEY (shop_id, created_by) REFERENCES users (shop_id, id),
    CONSTRAINT ck_returns_mode CHECK (refund_mode IN ('CASH','UPI','CARD','UDHAAR')),
    CONSTRAINT ck_returns_tax CHECK (tax_amount = cgst_amount + sgst_amount),
    CONSTRAINT ck_returns_total CHECK (refund_total = taxable_amount + tax_amount + round_off AND refund_total >= 0)
);
CREATE INDEX ix_returns_shop_created ON sales_returns (shop_id, created_at DESC);

CREATE TABLE sales_return_items (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id         UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    return_id       UUID          NOT NULL,
    invoice_id      UUID          NOT NULL,
    invoice_item_id UUID          NOT NULL,
    product_id      UUID          NOT NULL,
    quantity        NUMERIC(12,3) NOT NULL,
    restocked       BOOLEAN       NOT NULL,
    taxable_amount  NUMERIC(12,2) NOT NULL,
    cgst_amount     NUMERIC(12,2) NOT NULL DEFAULT 0,
    sgst_amount     NUMERIC(12,2) NOT NULL DEFAULT 0,
    line_total      NUMERIC(12,2) NOT NULL,
    serial_numbers  JSONB         NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT uq_return_items UNIQUE (return_id, invoice_item_id),
    CONSTRAINT fk_ri_return FOREIGN KEY (shop_id, invoice_id, return_id) REFERENCES sales_returns (shop_id, invoice_id, id),
    CONSTRAINT fk_ri_item FOREIGN KEY (shop_id, invoice_id, invoice_item_id) REFERENCES invoice_items (shop_id, invoice_id, id),
    CONSTRAINT fk_ri_product FOREIGN KEY (shop_id, product_id) REFERENCES products (shop_id, id),
    CONSTRAINT ck_ri_qty CHECK (quantity > 0),
    CONSTRAINT ck_ri_total CHECK (line_total = taxable_amount + cgst_amount + sgst_amount),
    CONSTRAINT ck_ri_serials CHECK (jsonb_typeof(serial_numbers) = 'array')
);
CREATE INDEX ix_return_items_return ON sales_return_items (shop_id, return_id);
CREATE INDEX ix_return_items_serials ON sales_return_items USING gin (serial_numbers);

-- -----------------------------------------------------------------------------
-- inventory_movements (append-only stock ledger)
-- -----------------------------------------------------------------------------
CREATE TABLE inventory_movements (
    id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id        UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    product_id     UUID          NOT NULL,
    movement_type  VARCHAR(20)   NOT NULL,
    quantity_delta NUMERIC(12,3) NOT NULL,
    stock_before   NUMERIC(12,3) NOT NULL,
    stock_after    NUMERIC(12,3) NOT NULL,
    reference_type VARCHAR(12),
    reference_id   UUID,
    note           VARCHAR(200),
    created_by     UUID          NOT NULL,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT fk_mov_product FOREIGN KEY (shop_id, product_id) REFERENCES products (shop_id, id),
    CONSTRAINT fk_mov_user FOREIGN KEY (shop_id, created_by) REFERENCES users (shop_id, id),
    CONSTRAINT ck_mov_type CHECK (movement_type IN
        ('OPENING','SALE','RETURN','PURCHASE','AUDIT_ADJUSTMENT','MANUAL_ADJUSTMENT')),
    CONSTRAINT ck_mov_ref CHECK (reference_type IN ('INVOICE','RETURN','STOCK_COUNT','IMPORT','PRODUCT')),
    CONSTRAINT ck_mov_math CHECK (stock_after = stock_before + quantity_delta AND stock_before >= 0 AND stock_after >= 0),
    CONSTRAINT ck_mov_sign CHECK (
        CASE movement_type
            WHEN 'SALE'              THEN quantity_delta < 0
            WHEN 'RETURN'            THEN quantity_delta > 0
            WHEN 'OPENING'           THEN quantity_delta > 0
            WHEN 'PURCHASE'          THEN quantity_delta > 0
            WHEN 'MANUAL_ADJUSTMENT' THEN quantity_delta <> 0
            ELSE TRUE                -- AUDIT_ADJUSTMENT may be 0: "counted, matched"
        END)
);
CREATE INDEX ix_mov_shop_product ON inventory_movements (shop_id, product_id, created_at DESC);
CREATE INDEX ix_mov_shop_created ON inventory_movements (shop_id, created_at DESC);
CREATE INDEX ix_mov_shop_ref ON inventory_movements (shop_id, reference_id) WHERE reference_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- customer_ledger_entries (append-only udhaar ledger)
-- amount is signed: positive increases what the customer owes.
-- -----------------------------------------------------------------------------
CREATE TABLE customer_ledger_entries (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id         UUID          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    customer_id     UUID          NOT NULL,
    entry_type      VARCHAR(16)   NOT NULL,
    amount          NUMERIC(12,2) NOT NULL,
    balance_after   NUMERIC(12,2) NOT NULL,
    payment_mode    VARCHAR(6),
    reference_type  VARCHAR(12),
    reference_id    UUID,
    idempotency_key UUID,
    request_hash    CHAR(64),
    note            VARCHAR(200),
    created_by      UUID          NOT NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT fk_ledger_customer FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id),
    CONSTRAINT fk_ledger_user FOREIGN KEY (shop_id, created_by) REFERENCES users (shop_id, id),
    CONSTRAINT ck_ledger_type CHECK (entry_type IN
        ('OPENING_BALANCE','SALE_CREDIT','PAYMENT','RETURN_CREDIT','ADJUSTMENT')),
    CONSTRAINT ck_ledger_ref CHECK (reference_type IN ('INVOICE','RETURN')),
    CONSTRAINT ck_ledger_balance CHECK (balance_after >= 0),
    CONSTRAINT ck_ledger_mode CHECK (payment_mode IN ('CASH','UPI','CARD')),
    CONSTRAINT ck_ledger_payment_mode CHECK ((entry_type = 'PAYMENT') = (payment_mode IS NOT NULL)),
    CONSTRAINT ck_ledger_sign CHECK (
        CASE entry_type
            WHEN 'SALE_CREDIT'     THEN amount > 0
            WHEN 'OPENING_BALANCE' THEN amount > 0
            WHEN 'PAYMENT'         THEN amount < 0
            WHEN 'RETURN_CREDIT'   THEN amount < 0
            ELSE amount <> 0
        END)
);
CREATE INDEX ix_ledger_shop_customer ON customer_ledger_entries (shop_id, customer_id, created_at DESC);
CREATE UNIQUE INDEX ux_ledger_idem ON customer_ledger_entries (shop_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
CREATE TRIGGER trg_shops_updated     BEFORE UPDATE ON shops     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_users_updated     BEFORE UPDATE ON users     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_customers_updated BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_products_updated  BEFORE UPDATE ON products  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_invoices_updated  BEFORE UPDATE ON invoices  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_mov_append_only    BEFORE UPDATE OR DELETE ON inventory_movements
    FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();
CREATE TRIGGER trg_ledger_append_only BEFORE UPDATE OR DELETE ON customer_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

-- =============================================================================
-- SEED STRATEGY  (no seed rows in Flyway; DemoSeederService owns demo data)
-- =============================================================================
-- Reason: demo data must be resettable, uses relative dates, and must pass
-- through BillingService so totals, movements and ledgers stay consistent.
--
-- WHEN
--   * ApplicationReadyEvent: create any of the 3 demo shops that is missing.
--   * POST /api/v1/auth/demo-login: reset that shop first if
--     demo_reset_at < now() - interval '6 hours'.
--   * Guard both with pg_advisory_xact_lock(hashtext('demo:' || shopType)).
--
-- RESET (one transaction; shop and user ids are kept so live tokens stay valid)
--   SET LOCAL shopos.allow_ledger_delete = 'on';
--   DELETE, filtered by shop_id, in this order:
--     sales_return_items, sales_returns, invoice_items, invoices,
--     customer_ledger_entries, inventory_movements, customers, products.
--   Reset next_invoice_seq, next_return_seq, next_barcode_seq to 1, reseed.
--
-- SHOPS (is_demo = TRUE, onboarding_completed = TRUE, roundOffToRupee = true)
--   GROCERY     "Sharma Kirana Store"  state 27  prefix SKS  REGULAR  GSTIN 27ABCDE1234F1Z5
--   APPAREL     "Rang Boutique"        state 29  prefix RNG  REGULAR  GSTIN 29ABCDE1234F1Z5
--   ELECTRONICS "Volt Electronics"     state 07  prefix VLT  REGULAR  GSTIN 07ABCDE1234F1Z5
--   upi_id = demo.<type>@invalid  (deliberately unroutable, so a scanned demo QR
--   can never pay a real person). UI shows "DEMO - do not pay" on QR and bill.
--
-- USERS per shop (password_hash = '!' matches nothing; login only via demo-login)
--   OWNER   "Demo Owner"   phone 0000000001 / 0000000002 / 0000000003  PIN 1111
--   MANAGER "Demo Manager" PIN 2222
--   CASHIER "Demo Cashier" PIN 3333
--
-- CUSTOMERS per shop (credit_limit NULL; phones start with 0 so they are unroutable)
--   "Anita Verma" 0000000n01, "Ravi Kumar" 0000000n02, "Meena Joshi" 0000000n03
--   where n = 1 GROCERY, 2 APPAREL, 3 ELECTRONICS
--
-- PRODUCT IMAGES
--   image_url = '/demo/<type>/<slug>.webp' (static files in frontend/public),
--   image_public_id = NULL. slug = lower-case name, non-alphanumerics -> '-'.
--
-- CATALOG. EAN-13 codes use GS1 prefix 200 (in-store range: no clash with real goods).
-- GST rates and HSN codes are illustrative demo values, not tax advice.
-- Columns: name | barcode | unit | sellingPrice | mrp | costPrice | taxRate | openingStock | lowStockThreshold | hsn
--
-- GROCERY (attributes: brand "Demo", expiryDate = today + 20 days for items 9-10, + 180 days otherwise)
--  1 Whole Wheat Atta 5kg | 2001000000012 | PAC | 265 | 280 | 230 |  5 | 40 |  8 | 1101
--  2 Toor Dal 1kg         | 2001000000029 | PAC | 165 | 180 | 142 |  5 | 30 |  6 | 0713
--  3 Basmati Rice 1kg     | 2001000000036 | PAC | 120 | 135 |  98 |  5 | 35 |  8 | 1006
--  4 Sugar 1kg            | 2001000000043 | PAC |  48 |  52 |  42 |  5 | 50 | 10 | 1701
--  5 Iodised Salt 1kg     | 2001000000050 | PAC |  28 |  30 |  22 |  0 | 45 | 10 | 2501
--  6 Sunflower Oil 1L     | 2001000000067 | PAC | 150 | 165 | 132 |  5 |  6 |  8 | 1512
--  7 Tea Powder 500g      | 2001000000074 | PAC | 260 | 275 | 225 |  5 | 20 |  5 | 0902
--  8 Glucose Biscuits     | 2001000000081 | PAC |  10 |  10 |   8 |  5 |120 | 24 | 1905
--  9 Bath Soap 100g       | 2001000000098 | NOS |  38 |  40 |  31 |  5 | 60 | 12 | 3401
-- 10 Toothpaste 150g      | 2001000000104 | NOS |  95 | 105 |  78 |  5 |  7 | 10 | 3306
-- 11 Detergent Powder 1kg | 2001000000111 | PAC | 120 | 130 | 101 | 18 | 25 |  6 | 3402
-- 12 Loose Jaggery        | SHP-000001    | KGS |  70 |  -  |  54 |  0 | 25 |  5 | 1701
--    (item 12: barcode_source INTERNAL; next_barcode_seq = 2)
--
-- APPAREL (all unit NOS, barcode_source INTERNAL for items 1-8, MANUFACTURER for 9-12;
--          attributes: brand "Rang", size, color, styleCode, gender)
--  1 Cotton Kurta Indigo M     | SHP-000001    |  899 |  999 |  520 |  5 | 12 | 3 | 6204 | M, Indigo, KUR-01, Women
--  2 Cotton Kurta Indigo L     | SHP-000002    |  899 |  999 |  520 |  5 |  8 | 3 | 6204 | L, Indigo, KUR-01, Women
--  3 Cotton Kurta Maroon M     | SHP-000003    |  899 |  999 |  520 |  5 |  6 | 8 | 6204 | M, Maroon, KUR-01, Women
--  4 Linen Shirt White M       | SHP-000004    | 1299 | 1499 |  760 |  5 | 10 | 3 | 6205 | M, White, SHT-02, Men
--  5 Linen Shirt White L       | SHP-000005    | 1299 | 1499 |  760 |  5 |  9 | 3 | 6205 | L, White, SHT-02, Men
--  6 Printed Dupatta           | SHP-000006    |  449 |  499 |  240 |  5 | 20 | 4 | 6214 | Free, Multi, DUP-03, Women
--  7 Silk Blend Saree          | SHP-000007    | 3499 | 3999 | 2200 | 18 |  7 | 2 | 5007 | Free, Green, SAR-04, Women
--  8 Kids Frock 4-5Y           | SHP-000008    |  599 |  699 |  330 |  5 | 11 | 3 | 6204 | 4-5Y, Pink, FRK-05, Kids
--  9 Slim Fit Jeans 32         | 2003000000092 | 2799 | 2999 | 1650 | 18 |  9 | 3 | 6203 | 32, Blue, JNS-06, Men
-- 10 Round Neck T-Shirt M      | 2003000000108 |  399 |  449 |  210 |  5 | 30 | 6 | 6109 | M, Black, TSH-07, Unisex
-- 11 Ankle Socks Pack of 3     | 2003000000115 |  199 |  249 |  100 |  5 |  6 | 8 | 6115 | Free, Grey, SCK-08, Unisex
-- 12 Leather Belt             | 2003000000122 |  699 |  799 |  390 | 18 | 14 | 3 | 4203 | Free, Brown, BLT-09, Men
--    (next_barcode_seq = 9)
--
-- ELECTRONICS (all unit NOS; attributes: brand "Volt", modelNumber = 'V-' + item no,
--              warrantyMonths, serialTracked)
--  1 Smartphone 5G 128GB     | 2004000000013 | 12999 | 13999 | 11200 | 18 |  8 | 2 | 8517 | 12, serial
--  2 Feature Phone           | 2004000000020 |  1499 |  1699 |  1180 | 18 | 10 | 3 | 8517 | 12, serial
--  3 Fast Charger 33W        | 2004000000037 |   799 |   999 |   480 | 18 | 30 | 6 | 8504 |  6
--  4 USB-C Cable 1m          | 2004000000044 |   249 |   399 |   110 | 18 | 60 | 10| 8544 |  6
--  5 Wireless Earbuds        | 2004000000051 |  1799 |  2499 |  1150 | 18 | 15 | 4 | 8518 | 12
--  6 Bluetooth Speaker       | 2004000000068 |  1499 |  1999 |   980 | 18 |  6 | 8 | 8518 | 12
--  7 Power Bank 10000mAh     | 2004000000075 |  1199 |  1499 |   790 | 18 | 18 | 4 | 8507 | 12
--  8 LED Smart TV 32 inch    | 2004000000082 | 11999 | 14999 | 10100 | 18 |  5 | 2 | 8528 | 12, serial
--  9 LED Bulb 9W             | 2004000000099 |    99 |   129 |    62 |  5 |100 | 20| 8539 | 12
-- 10 Extension Board 4 Way   | 2004000000105 |   449 |   599 |   280 | 18 | 22 | 5 | 8536 |  6
-- 11 Wired Mouse             | 2004000000112 |   299 |   399 |   180 | 18 |  7 | 10| 8471 | 12
-- 12 AA Battery Pack of 4    | 2004000000129 |   120 |   140 |    82 | 18 | 40 | 8 | 8506 |  0
--
-- RECENT INVOICES per shop: 14, created through BillingService for i = 0..13,
-- oldest first (i = 13 down to 0), by Demo Cashier:
--   createdAt    = now() - (i * 11 hours + 7 minutes)
--   line 1       = product (i mod 12) + 1, quantity 2 when i mod 3 = 0, else 1
--   line 2       = product ((i + 5) mod 12) + 1, quantity 1
--   paymentMode  = [CASH, UPI, CASH, UPI, CARD, CREDIT][i mod 6]
--   customer     = customer ((i / 6) mod 3) + 1 when CREDIT, else none (integer division)
--   serial items = serialNumbers "DEMO-<i>-<lineNo>-<unitIndex>"
-- OPENING movements are written with created_at = now() - 7 days.
-- BillingService/InventoryService expose an internal occurredAt argument for this;
-- no REST endpoint accepts it.
-- =============================================================================

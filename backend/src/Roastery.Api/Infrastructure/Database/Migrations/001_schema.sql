-- Roastery baseline schema (auth, catalog, inventory, purchases, recipes, sales, money, till)

CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc')
);

-- —— Auth ——
CREATE TABLE roles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    description TEXT NULL,
    is_system   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc')
);

CREATE TABLE permissions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    description TEXT NULL
);

CREATE TABLE role_permissions (
    role_id       UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username        TEXT NOT NULL,
    display_name    TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    role_id         UUID NOT NULL REFERENCES roles(id),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    updated_by      UUID NULL REFERENCES users(id),
    CONSTRAINT users_username_lower_chk CHECK (username = lower(username)),
    CONSTRAINT users_username_len_chk CHECK (char_length(username) BETWEEN 3 AND 64)
);

CREATE UNIQUE INDEX ux_users_username ON users (username);
CREATE INDEX ix_users_role_id ON users (role_id);
CREATE INDEX ix_users_is_active ON users (is_active) WHERE is_active = TRUE;

CREATE TABLE app_settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_by  UUID NULL REFERENCES users(id)
);

CREATE TABLE idempotency_keys (
    key             TEXT PRIMARY KEY,
    request_hash    TEXT NOT NULL,
    response_status INTEGER NOT NULL,
    response_body   TEXT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    expires_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX ix_idempotency_keys_expires_at ON idempotency_keys (expires_at);

-- —— Catalog ——
CREATE TABLE product_categories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    CONSTRAINT product_categories_name_nonempty CHECK (char_length(trim(name)) > 0)
);

CREATE UNIQUE INDEX ux_product_categories_name_lower ON product_categories (lower(name));

CREATE TABLE products (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku             TEXT NOT NULL,
    barcode         TEXT NULL,
    name            TEXT NOT NULL,
    description     TEXT NULL,
    category_id     UUID NULL REFERENCES product_categories(id),
    kind            TEXT NOT NULL,
    sold_by         TEXT NOT NULL,
    -- purchase_cost / selling_price are per display unit ($/kg or $/pc)
    purchase_cost   NUMERIC(18, 6) NOT NULL DEFAULT 0,
    selling_price   NUMERIC(18, 6) NOT NULL DEFAULT 0,
    -- min_stock is storage units (g / pcs)
    min_stock       NUMERIC(18, 6) NOT NULL DEFAULT 0,
    display_unit    TEXT NOT NULL,
    image_path      TEXT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    updated_by      UUID NULL REFERENCES users(id),
    CONSTRAINT products_kind_chk CHECK (kind IN ('raw_material', 'finished', 'merchandise')),
    CONSTRAINT products_sold_by_chk CHECK (sold_by IN ('weight', 'piece')),
    CONSTRAINT products_display_unit_chk CHECK (display_unit IN ('g', 'kg', 'pcs')),
    CONSTRAINT products_sku_nonempty CHECK (char_length(trim(sku)) > 0),
    CONSTRAINT products_name_nonempty CHECK (char_length(trim(name)) > 0),
    CONSTRAINT products_purchase_cost_chk CHECK (purchase_cost >= 0),
    CONSTRAINT products_selling_price_chk CHECK (selling_price >= 0),
    CONSTRAINT products_min_stock_chk CHECK (min_stock >= 0),
    CONSTRAINT products_weight_unit_chk CHECK (
        (sold_by = 'weight' AND display_unit IN ('g', 'kg'))
        OR (sold_by = 'piece' AND display_unit = 'pcs')
    )
);

CREATE UNIQUE INDEX ux_products_sku_lower ON products (lower(sku));
CREATE UNIQUE INDEX ux_products_barcode ON products (barcode) WHERE barcode IS NOT NULL;
CREATE INDEX ix_products_name_lower ON products (lower(name));
CREATE INDEX ix_products_category_id ON products (category_id);
CREATE INDEX ix_products_active_barcode ON products (barcode) WHERE is_active = TRUE AND barcode IS NOT NULL;
CREATE INDEX ix_products_kind_active ON products (kind, is_active);

-- —— Inventory (qty in g/pcs; weighted_avg_cost in $/g or $/pc) ——
CREATE TABLE product_stock (
    product_id          UUID PRIMARY KEY REFERENCES products(id),
    quantity_on_hand    NUMERIC(18, 6) NOT NULL DEFAULT 0,
    weighted_avg_cost   NUMERIC(18, 6) NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    CONSTRAINT product_stock_cost_chk CHECK (weighted_avg_cost >= 0)
);

CREATE TABLE stock_movements (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id              UUID NOT NULL REFERENCES products(id),
    movement_type           TEXT NOT NULL,
    quantity_delta          NUMERIC(18, 6) NOT NULL,
    unit_cost               NUMERIC(18, 6) NOT NULL DEFAULT 0,
    quantity_after          NUMERIC(18, 6) NOT NULL,
    weighted_avg_cost_after NUMERIC(18, 6) NOT NULL,
    reference_type          TEXT NULL,
    reference_id            UUID NULL,
    notes                   TEXT NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by              UUID NULL REFERENCES users(id),
    CONSTRAINT stock_movements_type_chk CHECK (movement_type IN (
        'purchase', 'sale', 'sale_reversal', 'production_in', 'production_out',
        'adjustment', 'waste', 'return_in', 'return_out', 'opening'
    )),
    CONSTRAINT stock_movements_qty_nonzero CHECK (quantity_delta <> 0),
    CONSTRAINT stock_movements_unit_cost_chk CHECK (unit_cost >= 0)
);

CREATE INDEX ix_stock_movements_product_created ON stock_movements (product_id, created_at DESC);
CREATE INDEX ix_stock_movements_created_at ON stock_movements (created_at DESC);
CREATE INDEX ix_stock_movements_reference ON stock_movements (reference_type, reference_id);
CREATE INDEX ix_stock_movements_type_created ON stock_movements (movement_type, created_at DESC);

-- —— Suppliers / purchases ——
CREATE TABLE suppliers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    contact_name    TEXT NULL,
    phone           TEXT NULL,
    email           TEXT NULL,
    notes           TEXT NULL,
    balance         NUMERIC(18, 6) NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    updated_by      UUID NULL REFERENCES users(id),
    CONSTRAINT suppliers_name_nonempty CHECK (char_length(trim(name)) > 0)
);

CREATE UNIQUE INDEX ux_suppliers_name_lower ON suppliers (lower(name));
CREATE INDEX ix_suppliers_active ON suppliers (is_active) WHERE is_active = TRUE;

CREATE TABLE supplier_transactions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier_id     UUID NOT NULL REFERENCES suppliers(id),
    tx_type         TEXT NOT NULL,
    amount          NUMERIC(18, 6) NOT NULL,
    balance_after   NUMERIC(18, 6) NOT NULL,
    reference_type  TEXT NULL,
    reference_id    UUID NULL,
    notes           TEXT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    CONSTRAINT supplier_transactions_type_chk CHECK (tx_type IN ('purchase', 'payment', 'adjustment'))
);

CREATE INDEX ix_supplier_transactions_supplier_created ON supplier_transactions (supplier_id, created_at DESC);

CREATE TABLE purchases (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier_id     UUID NOT NULL REFERENCES suppliers(id),
    invoice_number  TEXT NULL,
    status          TEXT NOT NULL DEFAULT 'received',
    subtotal        NUMERIC(18, 6) NOT NULL DEFAULT 0,
    total           NUMERIC(18, 6) NOT NULL DEFAULT 0,
    amount_paid     NUMERIC(18, 6) NOT NULL DEFAULT 0,
    notes           TEXT NULL,
    purchased_at    TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    idempotency_key TEXT NULL,
    CONSTRAINT purchases_status_chk CHECK (status IN ('received', 'cancelled')),
    CONSTRAINT purchases_amounts_chk CHECK (subtotal >= 0 AND total >= 0 AND amount_paid >= 0)
);

CREATE UNIQUE INDEX ux_purchases_idempotency_key ON purchases (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_purchases_supplier_purchased ON purchases (supplier_id, purchased_at DESC);
CREATE INDEX ix_purchases_purchased_at ON purchases (purchased_at DESC);

CREATE TABLE purchase_items (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id         UUID NOT NULL REFERENCES purchases(id),
    product_id          UUID NOT NULL REFERENCES products(id),
    -- quantity: storage units; unit_cost: $/display unit
    quantity            NUMERIC(18, 6) NOT NULL,
    unit_cost           NUMERIC(18, 6) NOT NULL,
    line_total          NUMERIC(18, 6) NOT NULL,
    CONSTRAINT purchase_items_qty_chk CHECK (quantity > 0),
    CONSTRAINT purchase_items_cost_chk CHECK (unit_cost >= 0),
    CONSTRAINT purchase_items_line_chk CHECK (line_total >= 0)
);

CREATE INDEX ix_purchase_items_purchase_id ON purchase_items (purchase_id);
CREATE INDEX ix_purchase_items_product_id ON purchase_items (product_id);

CREATE TABLE purchase_payments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id     UUID NOT NULL REFERENCES purchases(id),
    amount          NUMERIC(18, 6) NOT NULL,
    method          TEXT NOT NULL DEFAULT 'cash',
    currency        TEXT NOT NULL DEFAULT 'USD',
    amount_tendered NUMERIC(18, 6) NULL,
    exchange_rate   NUMERIC(18, 6) NULL,
    paid_at         TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    notes           TEXT NULL,
    created_by      UUID NULL REFERENCES users(id),
    CONSTRAINT purchase_payments_amount_chk CHECK (amount > 0),
    CONSTRAINT purchase_payments_currency_chk CHECK (currency IN ('USD', 'LBP'))
);

CREATE INDEX ix_purchase_payments_purchase_id ON purchase_payments (purchase_id);

-- —— Recipes / production ——
CREATE TABLE recipes (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id          UUID NOT NULL REFERENCES products(id),
    name                TEXT NOT NULL,
    notes               TEXT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    current_version_id  UUID NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by          UUID NULL REFERENCES users(id),
    updated_by          UUID NULL REFERENCES users(id),
    CONSTRAINT recipes_name_nonempty CHECK (char_length(trim(name)) > 0)
);

CREATE UNIQUE INDEX ux_recipes_product_active ON recipes (product_id) WHERE is_active = TRUE;
CREATE INDEX ix_recipes_product_id ON recipes (product_id);

CREATE TABLE recipe_versions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_id           UUID NOT NULL REFERENCES recipes(id),
    version_number      INTEGER NOT NULL,
    yield_quantity      NUMERIC(18, 6) NOT NULL,
    notes               TEXT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by          UUID NULL REFERENCES users(id),
    CONSTRAINT recipe_versions_yield_chk CHECK (yield_quantity > 0),
    CONSTRAINT recipe_versions_number_chk CHECK (version_number > 0),
    UNIQUE (recipe_id, version_number)
);

ALTER TABLE recipes
    ADD CONSTRAINT recipes_current_version_fk
    FOREIGN KEY (current_version_id) REFERENCES recipe_versions(id);

CREATE TABLE recipe_ingredients (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_version_id   UUID NOT NULL REFERENCES recipe_versions(id) ON DELETE CASCADE,
    product_id          UUID NOT NULL REFERENCES products(id),
    quantity            NUMERIC(18, 6) NOT NULL,
    CONSTRAINT recipe_ingredients_qty_chk CHECK (quantity > 0),
    UNIQUE (recipe_version_id, product_id)
);

CREATE INDEX ix_recipe_ingredients_version ON recipe_ingredients (recipe_version_id);
CREATE INDEX ix_recipe_ingredients_product ON recipe_ingredients (product_id);

CREATE TABLE production_batches (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_id               UUID NOT NULL REFERENCES recipes(id),
    recipe_version_id       UUID NOT NULL REFERENCES recipe_versions(id),
    product_id              UUID NOT NULL REFERENCES products(id),
    output_quantity         NUMERIC(18, 6) NOT NULL,
    waste_quantity          NUMERIC(18, 6) NOT NULL DEFAULT 0,
    -- costs are storage-unit ($/g totals and $/g unit)
    total_ingredient_cost   NUMERIC(18, 6) NOT NULL DEFAULT 0,
    unit_cost               NUMERIC(18, 6) NOT NULL DEFAULT 0,
    notes                   TEXT NULL,
    produced_at             TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by              UUID NULL REFERENCES users(id),
    idempotency_key         TEXT NULL,
    CONSTRAINT production_batches_output_chk CHECK (output_quantity > 0),
    CONSTRAINT production_batches_waste_chk CHECK (waste_quantity >= 0)
);

CREATE UNIQUE INDEX ux_production_batches_idempotency ON production_batches (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_production_batches_produced_at ON production_batches (produced_at DESC);
CREATE INDEX ix_production_batches_product ON production_batches (product_id, produced_at DESC);

CREATE TABLE production_batch_ingredients (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_batch_id UUID NOT NULL REFERENCES production_batches(id),
    product_id          UUID NOT NULL REFERENCES products(id),
    quantity_consumed   NUMERIC(18, 6) NOT NULL,
    unit_cost           NUMERIC(18, 6) NOT NULL,
    line_cost           NUMERIC(18, 6) NOT NULL,
    CONSTRAINT production_batch_ingredients_qty_chk CHECK (quantity_consumed > 0)
);

CREATE INDEX ix_production_batch_ingredients_batch ON production_batch_ingredients (production_batch_id);

-- —— Customers / sales ——
CREATE TABLE customers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    phone           TEXT NULL,
    email           TEXT NULL,
    notes           TEXT NULL,
    balance         NUMERIC(18, 6) NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    updated_by      UUID NULL REFERENCES users(id),
    CONSTRAINT customers_name_nonempty CHECK (char_length(trim(name)) > 0)
);

CREATE INDEX ix_customers_name_lower ON customers (lower(name));
CREATE INDEX ix_customers_phone ON customers (phone) WHERE phone IS NOT NULL;
CREATE INDEX ix_customers_active ON customers (is_active) WHERE is_active = TRUE;

CREATE TABLE customer_transactions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id     UUID NOT NULL REFERENCES customers(id),
    tx_type         TEXT NOT NULL,
    amount          NUMERIC(18, 6) NOT NULL,
    balance_after   NUMERIC(18, 6) NOT NULL,
    reference_type  TEXT NULL,
    reference_id    UUID NULL,
    notes           TEXT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    CONSTRAINT customer_transactions_type_chk CHECK (tx_type IN ('sale', 'payment', 'adjustment', 'sale_reversal'))
);

CREATE INDEX ix_customer_transactions_customer_created ON customer_transactions (customer_id, created_at DESC);

CREATE TABLE sales (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id         UUID NULL REFERENCES customers(id),
    status              TEXT NOT NULL DEFAULT 'completed',
    subtotal            NUMERIC(18, 6) NOT NULL DEFAULT 0,
    discount_amount     NUMERIC(18, 6) NOT NULL DEFAULT 0,
    total               NUMERIC(18, 6) NOT NULL DEFAULT 0,
    amount_paid         NUMERIC(18, 6) NOT NULL DEFAULT 0,
    amount_on_account   NUMERIC(18, 6) NOT NULL DEFAULT 0,
    notes               TEXT NULL,
    sold_at             TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by          UUID NULL REFERENCES users(id),
    cancelled_at        TIMESTAMPTZ NULL,
    cancelled_by        UUID NULL REFERENCES users(id),
    cancel_reason       TEXT NULL,
    idempotency_key     TEXT NULL,
    CONSTRAINT sales_status_chk CHECK (status IN ('completed', 'cancelled')),
    CONSTRAINT sales_amounts_chk CHECK (
        subtotal >= 0 AND discount_amount >= 0 AND total >= 0
        AND amount_paid >= 0 AND amount_on_account >= 0
    )
);

CREATE UNIQUE INDEX ux_sales_idempotency_key ON sales (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_sales_sold_at ON sales (sold_at DESC);
CREATE INDEX ix_sales_customer_sold ON sales (customer_id, sold_at DESC);
CREATE INDEX ix_sales_status_sold ON sales (status, sold_at DESC);

CREATE TABLE sale_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id         UUID NOT NULL REFERENCES sales(id),
    product_id      UUID NOT NULL REFERENCES products(id),
    -- quantity: storage; unit_price: $/display; unit_cost: $/storage (WAC)
    quantity        NUMERIC(18, 6) NOT NULL,
    unit_price      NUMERIC(18, 6) NOT NULL,
    line_total      NUMERIC(18, 6) NOT NULL,
    unit_cost       NUMERIC(18, 6) NOT NULL DEFAULT 0,
    CONSTRAINT sale_items_qty_chk CHECK (quantity > 0),
    CONSTRAINT sale_items_price_chk CHECK (unit_price >= 0),
    CONSTRAINT sale_items_line_chk CHECK (line_total >= 0)
);

CREATE INDEX ix_sale_items_sale_id ON sale_items (sale_id);
CREATE INDEX ix_sale_items_product_id ON sale_items (product_id);

CREATE TABLE sale_payments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id         UUID NOT NULL REFERENCES sales(id),
    method          TEXT NOT NULL,
    amount          NUMERIC(18, 6) NOT NULL,
    currency        TEXT NOT NULL DEFAULT 'USD',
    amount_tendered NUMERIC(18, 6) NULL,
    exchange_rate   NUMERIC(18, 6) NULL,
    paid_at         TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    CONSTRAINT sale_payments_method_chk CHECK (method IN ('cash', 'account')),
    CONSTRAINT sale_payments_amount_chk CHECK (amount > 0),
    CONSTRAINT sale_payments_currency_chk CHECK (currency IN ('USD', 'LBP'))
);

CREATE INDEX ix_sale_payments_sale_id ON sale_payments (sale_id);

-- —— Expenses ——
CREATE TABLE expenses (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_date    DATE NOT NULL,
    amount          NUMERIC(18, 6) NOT NULL,
    category        TEXT NOT NULL DEFAULT 'other',
    notes           TEXT NULL,
    paid_from_till  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by      UUID NULL REFERENCES users(id),
    updated_at      TIMESTAMPTZ NULL,
    updated_by      UUID NULL REFERENCES users(id),
    CONSTRAINT expenses_amount_chk CHECK (amount > 0),
    CONSTRAINT expenses_category_chk CHECK (category IN ('rent', 'utilities', 'wages', 'supplies', 'other'))
);

CREATE INDEX ix_expenses_date ON expenses (expense_date DESC);

-- —— Till / cash drawer ——
CREATE TABLE cash_shifts (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status                  TEXT NOT NULL DEFAULT 'open',
    opened_at               TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    opened_by               UUID NULL REFERENCES users(id),
    float_usd               NUMERIC(18, 6) NOT NULL DEFAULT 0,
    float_secondary         NUMERIC(18, 6) NOT NULL DEFAULT 0,
    closed_at               TIMESTAMPTZ NULL,
    closed_by               UUID NULL REFERENCES users(id),
    counted_usd             NUMERIC(18, 6) NULL,
    counted_secondary       NUMERIC(18, 6) NULL,
    expected_usd            NUMERIC(18, 6) NULL,
    expected_secondary      NUMERIC(18, 6) NULL,
    variance_usd            NUMERIC(18, 6) NULL,
    variance_secondary      NUMERIC(18, 6) NULL,
    left_usd                NUMERIC(18, 6) NULL,
    left_secondary          NUMERIC(18, 6) NULL,
    notes                   TEXT NULL,
    open_idempotency_key    TEXT NULL,
    close_idempotency_key   TEXT NULL,
    CONSTRAINT cash_shifts_status_chk CHECK (status IN ('open', 'closed')),
    CONSTRAINT cash_shifts_float_chk CHECK (float_usd >= 0 AND float_secondary >= 0),
    CONSTRAINT cash_shifts_closed_chk CHECK (
        (status = 'open' AND closed_at IS NULL)
        OR (status = 'closed' AND closed_at IS NOT NULL AND counted_usd IS NOT NULL AND counted_secondary IS NOT NULL)
    ),
    CONSTRAINT cash_shifts_left_chk CHECK (
        left_usd IS NULL
        OR (
            left_usd >= 0
            AND left_secondary >= 0
            AND counted_usd IS NOT NULL
            AND counted_secondary IS NOT NULL
            AND left_usd <= counted_usd
            AND left_secondary <= counted_secondary
        )
    )
);

CREATE UNIQUE INDEX ux_cash_shifts_one_open ON cash_shifts ((TRUE)) WHERE status = 'open';
CREATE INDEX ix_cash_shifts_opened_at ON cash_shifts (opened_at DESC);
CREATE UNIQUE INDEX ux_cash_shifts_open_idempotency ON cash_shifts (open_idempotency_key) WHERE open_idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX ux_cash_shifts_close_idempotency ON cash_shifts (close_idempotency_key) WHERE close_idempotency_key IS NOT NULL;

CREATE TABLE cash_drawer_entries (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    direction         TEXT NOT NULL,
    amount            NUMERIC(18, 6) NOT NULL,
    currency          TEXT NOT NULL DEFAULT 'USD',
    amount_tendered   NUMERIC(18, 6) NOT NULL,
    exchange_rate     NUMERIC(18, 6),
    source_type       TEXT NOT NULL,
    source_id         UUID,
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc'),
    created_by        UUID REFERENCES users(id),
    CONSTRAINT cash_drawer_entries_direction_chk CHECK (direction IN ('in', 'out')),
    CONSTRAINT cash_drawer_entries_amount_chk CHECK (amount > 0 AND amount_tendered > 0),
    CONSTRAINT cash_drawer_entries_currency_chk CHECK (currency IN ('USD', 'LBP'))
);

CREATE INDEX ix_cash_drawer_entries_created ON cash_drawer_entries (created_at DESC);

-- —— System roles / permissions / settings ——
INSERT INTO roles (id, code, name, description, is_system) VALUES
    ('11111111-1111-1111-1111-111111111111', 'administrator', 'Administrator', 'Full access', TRUE),
    ('22222222-2222-2222-2222-222222222222', 'cashier', 'Cashier', 'POS and sales', TRUE),
    ('33333333-3333-3333-3333-333333333333', 'inventory_manager', 'Inventory Manager', 'Products, purchases, inventory, recipes', TRUE);

INSERT INTO permissions (id, code, name) VALUES
    ('a1111111-1111-1111-1111-111111111111', 'dashboard.view', 'View dashboard'),
    ('a1111111-1111-1111-1111-111111111112', 'pos.use', 'Use POS'),
    ('a1111111-1111-1111-1111-111111111113', 'sales.view', 'View sales history'),
    ('a1111111-1111-1111-1111-111111111114', 'sales.cancel', 'Cancel sales'),
    ('a1111111-1111-1111-1111-111111111115', 'products.manage', 'Manage products'),
    ('a1111111-1111-1111-1111-111111111116', 'inventory.manage', 'Manage inventory'),
    ('a1111111-1111-1111-1111-111111111117', 'purchases.manage', 'Manage purchases'),
    ('a1111111-1111-1111-1111-111111111118', 'recipes.manage', 'Manage recipes and production'),
    ('a1111111-1111-1111-1111-111111111119', 'customers.manage', 'Manage customers'),
    ('a1111111-1111-1111-1111-11111111111a', 'suppliers.manage', 'Manage suppliers'),
    ('a1111111-1111-1111-1111-11111111111b', 'reports.view', 'View reports'),
    ('a1111111-1111-1111-1111-11111111111c', 'users.manage', 'Manage users'),
    ('a1111111-1111-1111-1111-11111111111d', 'settings.manage', 'Manage settings'),
    ('a1111111-1111-1111-1111-11111111111e', 'recycle.manage', 'Manage recycle bin');

INSERT INTO role_permissions (role_id, permission_id)
SELECT '11111111-1111-1111-1111-111111111111', id FROM permissions;

INSERT INTO role_permissions (role_id, permission_id)
SELECT '22222222-2222-2222-2222-222222222222', id FROM permissions
WHERE code IN ('dashboard.view', 'pos.use', 'sales.view', 'customers.manage');

INSERT INTO role_permissions (role_id, permission_id)
SELECT '33333333-3333-3333-3333-333333333333', id FROM permissions
WHERE code IN (
    'dashboard.view', 'products.manage', 'inventory.manage',
    'purchases.manage', 'recipes.manage', 'suppliers.manage',
    'reports.view', 'recycle.manage'
);

INSERT INTO app_settings (key, value) VALUES
    ('allow_negative_stock', 'false'),
    ('default_locale', 'en'),
    ('currency_code', 'USD'),
    ('currency_symbol', '$'),
    ('display_weight_unit', 'kg'),
    ('business_name', 'Roastery'),
    ('usd_lbp_buy_rate', '89500'),
    ('usd_lbp_sell_rate', '89000'),
    ('sec_currency_code', 'LBP'),
    ('sec_currency_name', 'Lebanese Pound'),
    ('sec_currency_symbol', 'L.L'),
    ('sec_currency_symbol_ar', 'ل.ل'),
    ('sec_currency_decimals', '0'),
    ('sec_currency_rounding', 'awayFromZero'),
    ('sec_currency_min', '0'),
    ('sec_currency_max', '');

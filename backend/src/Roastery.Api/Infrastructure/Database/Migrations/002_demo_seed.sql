-- Clean demo seed. Fixed UUIDs. Weight qty in grams; WAC/ledger costs in $/g; catalog prices in $/kg or $/pc.
-- Admin password: Admin123! (BCrypt workFactor 12). App EnsureDefaultAdmin is a no-op when this user exists.

INSERT INTO users (id, username, display_name, password_hash, role_id, is_active) VALUES (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'admin',
    'Administrator',
    '$2a$12$KewcfV56VemneMAZWmUZ/eS925PliVwlDfglOZmY87QxsVc3DcQp.',
    '11111111-1111-1111-1111-111111111111',
    TRUE
);

-- Categories
INSERT INTO product_categories (id, name, sort_order) VALUES
    ('b1000001-0000-4000-8000-000000000001', 'Green Coffee', 10),
    ('b1000001-0000-4000-8000-000000000002', 'Roasted Coffee', 20),
    ('b1000001-0000-4000-8000-000000000003', 'Packaging', 30),
    ('b1000001-0000-4000-8000-000000000004', 'Retail Merch', 40);

-- Products (min_stock in storage units; purchase_cost/selling_price per display unit)
INSERT INTO products (
    id, sku, barcode, name, description, category_id, kind, sold_by,
    purchase_cost, selling_price, min_stock, display_unit, is_active, created_by, updated_by
) VALUES
    ('b2000001-0000-4000-8000-000000000001', 'BR-GREEN', '6281000000011', 'Brazilian Green', 'Natural Cerrado',
     'b1000001-0000-4000-8000-000000000001', 'raw_material', 'weight', 8.500000, 0, 5000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-000000000002', 'ET-GREEN', '6281000000028', 'Ethiopian Green', 'Yirgacheffe washed',
     'b1000001-0000-4000-8000-000000000001', 'raw_material', 'weight', 12.000000, 0, 3000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-000000000003', 'CO-GREEN', '6281000000035', 'Colombian Green', 'Huila Excelso',
     'b1000001-0000-4000-8000-000000000001', 'raw_material', 'weight', 10.500000, 0, 3000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-000000000006', 'HOUSE-BLEND', '6281000000066', 'House Blend', 'Daily espresso blend',
     'b1000001-0000-4000-8000-000000000002', 'finished', 'weight', 0, 28.000000, 2000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-000000000008', 'ESP-ROAST', '6281000000080', 'Espresso Roast', 'Dark, chocolatey',
     'b1000001-0000-4000-8000-000000000002', 'finished', 'weight', 0, 30.000000, 2000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-000000000009', 'FILT-ETH', '6281000000097', 'Filter Ethiopia', 'Floral filter roast',
     'b1000001-0000-4000-8000-000000000002', 'finished', 'weight', 0, 36.000000, 1000, 'kg', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-00000000000b', 'BAG-250', '6281000000110', '250g Retail Bags', 'Matte valve bags',
     'b1000001-0000-4000-8000-000000000003', 'merchandise', 'piece', 0.350000, 0.800000, 50, 'pcs', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-00000000000c', 'BAG-1KG', '6281000000127', '1kg Bulk Bags', 'Gusseted kraft',
     'b1000001-0000-4000-8000-000000000003', 'merchandise', 'piece', 0.550000, 1.200000, 30, 'pcs', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b2000001-0000-4000-8000-00000000000f', 'MUG-LOGO', '6281000000158', 'Roastery Mug', 'Ceramic 300ml',
     'b1000001-0000-4000-8000-000000000004', 'merchandise', 'piece', 4.500000, 12.000000, 10, 'pcs', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    -- Soft-deleted recycle-bin sample
    ('b2000001-0000-4000-8000-000000000099', 'OLD-BLEND', NULL, 'Retired Seasonal Blend', 'Soft-deleted demo',
     'b1000001-0000-4000-8000-000000000002', 'finished', 'weight', 0, 29.000000, 1000, 'kg', FALSE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Opening stock (WAC = $/storage unit)
INSERT INTO product_stock (product_id, quantity_on_hand, weighted_avg_cost) VALUES
    ('b2000001-0000-4000-8000-000000000001', 50000.000000, 0.008500),  -- 50kg @ $8.50/kg
    ('b2000001-0000-4000-8000-000000000002', 25000.000000, 0.012000),  -- 25kg @ $12/kg
    ('b2000001-0000-4000-8000-000000000003', 20000.000000, 0.010500),  -- 20kg @ $10.50/kg
    ('b2000001-0000-4000-8000-000000000006', 0.000000, 0.000000),
    ('b2000001-0000-4000-8000-000000000008', 0.000000, 0.000000),
    ('b2000001-0000-4000-8000-000000000009', 0.000000, 0.000000),
    ('b2000001-0000-4000-8000-00000000000b', 200.000000, 0.350000),
    ('b2000001-0000-4000-8000-00000000000c', 80.000000, 0.550000),
    ('b2000001-0000-4000-8000-00000000000f', 30.000000, 4.500000);

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, notes, created_at, created_by
) VALUES
    ('b6000001-0000-4000-8000-000000000001', 'b2000001-0000-4000-8000-000000000001', 'opening', 50000, 0.008500, 50000, 0.008500,
     'manual', 'Opening Brazil green', TIMESTAMPTZ '2026-12-01 09:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000002', 'b2000001-0000-4000-8000-000000000002', 'opening', 25000, 0.012000, 25000, 0.012000,
     'manual', 'Opening Ethiopia green', TIMESTAMPTZ '2026-12-01 09:05:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000003', 'b2000001-0000-4000-8000-000000000003', 'opening', 20000, 0.010500, 20000, 0.010500,
     'manual', 'Opening Colombia green', TIMESTAMPTZ '2026-12-01 09:10:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000004', 'b2000001-0000-4000-8000-00000000000b', 'opening', 200, 0.350000, 200, 0.350000,
     'manual', 'Opening 250g bags', TIMESTAMPTZ '2026-12-01 09:15:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000005', 'b2000001-0000-4000-8000-00000000000c', 'opening', 80, 0.550000, 80, 0.550000,
     'manual', 'Opening 1kg bags', TIMESTAMPTZ '2026-12-01 09:20:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000006', 'b2000001-0000-4000-8000-00000000000f', 'opening', 30, 4.500000, 30, 4.500000,
     'manual', 'Opening mugs', TIMESTAMPTZ '2026-12-01 09:25:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Suppliers / customers
INSERT INTO suppliers (id, name, contact_name, phone, email, notes, balance, created_by, updated_by) VALUES
    ('b3000001-0000-4000-8000-000000000001', 'Andes Green Coffee Co.', 'Maria Lopez', '+57 300 111 2233',
     'maria@andesgreen.example', 'Colombia & Brazil lots', 84.000000,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b3000001-0000-4000-8000-000000000002', 'Horn of Africa Traders', 'Daniel Bekele', '+251 911 445566',
     'daniel@hoa.example', 'Ethiopia greens', 0.000000,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b3000001-0000-4000-8000-000000000003', 'PackRight Supplies', 'Sara Chen', '+1 415 555 0199',
     'orders@packright.example', 'Bags and cups', 0.000000,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

INSERT INTO customers (id, name, phone, email, notes, balance, is_active, created_by, updated_by) VALUES
    ('b4000001-0000-4000-8000-000000000001', 'Cafe Noir', '+1 202 555 0101', 'orders@cafenoir.example',
     'Weekly espresso account', 56.000000, TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b4000001-0000-4000-8000-000000000002', 'Bean & Bloom', '+1 202 555 0102', 'hello@beanbloom.example',
     'Filter focus', 0.000000, TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b4000001-0000-4000-8000-000000000003', 'Downtown Hotel', '+1 202 555 0103', 'fnb@downtown.example',
     'Bulk house blend', 0.000000, TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b4000001-0000-4000-8000-000000000099', 'Closed Cafe Demo', '+1 202 555 0199', NULL,
     'Soft-deleted customer', 0.000000, FALSE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Purchase: 10kg Brazil @ $8.40/kg unpaid → supplier balance 84
INSERT INTO purchases (
    id, supplier_id, invoice_number, status, subtotal, total, amount_paid, notes, purchased_at, created_by, idempotency_key
) VALUES (
    'b7000001-0000-4000-8000-000000000001', 'b3000001-0000-4000-8000-000000000001', 'AND-1042',
    'received', 84.000000, 84.000000, 0.000000, 'Brazil top-up 10kg',
    TIMESTAMPTZ '2026-12-05 14:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-purchase-1'
);

INSERT INTO purchase_items (id, purchase_id, product_id, quantity, unit_cost, line_total) VALUES
    ('b7100001-0000-4000-8000-000000000001', 'b7000001-0000-4000-8000-000000000001',
     'b2000001-0000-4000-8000-000000000001', 10000.000000, 8.400000, 84.000000);

INSERT INTO supplier_transactions (
    id, supplier_id, tx_type, amount, balance_after, reference_type, reference_id, notes, created_at, created_by
) VALUES (
    'b7300001-0000-4000-8000-000000000001', 'b3000001-0000-4000-8000-000000000001', 'purchase',
    84.000000, 84.000000, 'purchase', 'b7000001-0000-4000-8000-000000000001',
    'Purchase AND-1042', TIMESTAMPTZ '2026-12-05 14:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

-- WAC after purchase: (50kg*$8.50 + 10kg*$8.40) / 60kg = 8.483333.../kg → 0.008483 $/g
UPDATE product_stock SET
    quantity_on_hand = 60000.000000,
    weighted_avg_cost = 0.008483,
    updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000001';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, notes, created_at, created_by
) VALUES (
    'b6000001-0000-4000-8000-000000000010', 'b2000001-0000-4000-8000-000000000001', 'purchase',
    10000.000000, 0.008400, 60000.000000, 0.008483,
    'purchase', 'b7000001-0000-4000-8000-000000000001', 'PO Andes Brazil',
    TIMESTAMPTZ '2026-12-05 14:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

-- Recipes
INSERT INTO recipes (id, product_id, name, notes, is_active, created_by, updated_by) VALUES
    ('b5000001-0000-4000-8000-000000000001', 'b2000001-0000-4000-8000-000000000006',
     'House Blend Roast', '70% Brazil / 30% Ethiopia', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b5000001-0000-4000-8000-000000000002', 'b2000001-0000-4000-8000-000000000008',
     'Espresso Roast', '80% Colombia / 20% Brazil', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b5000001-0000-4000-8000-000000000003', 'b2000001-0000-4000-8000-000000000009',
     'Filter Ethiopia', '100% Yirgacheffe', TRUE,
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

INSERT INTO recipe_versions (id, recipe_id, version_number, yield_quantity, notes, created_by) VALUES
    ('b5100001-0000-4000-8000-000000000001', 'b5000001-0000-4000-8000-000000000001', 1, 5000.000000, '5kg green in',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b5100001-0000-4000-8000-000000000002', 'b5000001-0000-4000-8000-000000000002', 1, 5000.000000, '5kg green in',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b5100001-0000-4000-8000-000000000003', 'b5000001-0000-4000-8000-000000000003', 1, 3000.000000, '3kg green in',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

UPDATE recipes SET current_version_id = 'b5100001-0000-4000-8000-000000000001'
WHERE id = 'b5000001-0000-4000-8000-000000000001';
UPDATE recipes SET current_version_id = 'b5100001-0000-4000-8000-000000000002'
WHERE id = 'b5000001-0000-4000-8000-000000000002';
UPDATE recipes SET current_version_id = 'b5100001-0000-4000-8000-000000000003'
WHERE id = 'b5000001-0000-4000-8000-000000000003';

INSERT INTO recipe_ingredients (id, recipe_version_id, product_id, quantity) VALUES
    ('b5200001-0000-4000-8000-000000000001', 'b5100001-0000-4000-8000-000000000001', 'b2000001-0000-4000-8000-000000000001', 3500.000000),
    ('b5200001-0000-4000-8000-000000000002', 'b5100001-0000-4000-8000-000000000001', 'b2000001-0000-4000-8000-000000000002', 1500.000000),
    ('b5200001-0000-4000-8000-000000000003', 'b5100001-0000-4000-8000-000000000002', 'b2000001-0000-4000-8000-000000000003', 4000.000000),
    ('b5200001-0000-4000-8000-000000000004', 'b5100001-0000-4000-8000-000000000002', 'b2000001-0000-4000-8000-000000000001', 1000.000000),
    ('b5200001-0000-4000-8000-000000000005', 'b5100001-0000-4000-8000-000000000003', 'b2000001-0000-4000-8000-000000000002', 3000.000000);

-- Production: House Blend — 3500g BR @ 0.008483 + 1500g ET @ 0.012 = 47.6905; out 4500g → unit 0.010598
INSERT INTO production_batches (
    id, recipe_id, recipe_version_id, product_id, output_quantity, waste_quantity,
    total_ingredient_cost, unit_cost, notes, produced_at, created_by, idempotency_key
) VALUES (
    'b9000001-0000-4000-8000-000000000001',
    'b5000001-0000-4000-8000-000000000001', 'b5100001-0000-4000-8000-000000000001',
    'b2000001-0000-4000-8000-000000000006', 4500.000000, 200.000000,
    47.690500, 0.010598, 'Morning house blend',
    TIMESTAMPTZ '2026-12-08 07:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-batch-1'
);

INSERT INTO production_batch_ingredients (id, production_batch_id, product_id, quantity_consumed, unit_cost, line_cost) VALUES
    ('b9100001-0000-4000-8000-000000000001', 'b9000001-0000-4000-8000-000000000001',
     'b2000001-0000-4000-8000-000000000001', 3500.000000, 0.008483, 29.690500),
    ('b9100001-0000-4000-8000-000000000002', 'b9000001-0000-4000-8000-000000000001',
     'b2000001-0000-4000-8000-000000000002', 1500.000000, 0.012000, 18.000000);

UPDATE product_stock SET quantity_on_hand = 56500.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000001';
UPDATE product_stock SET quantity_on_hand = 23500.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000002';
UPDATE product_stock SET
    quantity_on_hand = 4500.000000,
    weighted_avg_cost = 0.010598,
    updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000006';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, notes, created_at, created_by
) VALUES
    ('b6000001-0000-4000-8000-000000000030', 'b2000001-0000-4000-8000-000000000001', 'production_out',
     -3500.000000, 0.008483, 56500.000000, 0.008483,
     'production', 'b9000001-0000-4000-8000-000000000001', 'House blend consume BR',
     TIMESTAMPTZ '2026-12-08 07:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000031', 'b2000001-0000-4000-8000-000000000002', 'production_out',
     -1500.000000, 0.012000, 23500.000000, 0.012000,
     'production', 'b9000001-0000-4000-8000-000000000001', 'House blend consume ET',
     TIMESTAMPTZ '2026-12-08 07:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000032', 'b2000001-0000-4000-8000-000000000006', 'production_in',
     4500.000000, 0.010598, 4500.000000, 0.010598,
     'production', 'b9000001-0000-4000-8000-000000000001', 'House blend output',
     TIMESTAMPTZ '2026-12-08 07:05:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Sales
-- Cafe Noir: 2kg house blend on account ($56)
INSERT INTO sales (
    id, customer_id, status, subtotal, discount_amount, total, amount_paid, amount_on_account,
    notes, sold_at, created_by, idempotency_key
) VALUES (
    'b8000001-0000-4000-8000-000000000001', 'b4000001-0000-4000-8000-000000000001',
    'completed', 56.000000, 0, 56.000000, 0, 56.000000,
    'Cafe Noir weekly', TIMESTAMPTZ '2026-12-10 15:20:00+00',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-sale-1'
);

INSERT INTO sale_items (id, sale_id, product_id, quantity, unit_price, line_total, unit_cost) VALUES
    ('b8100001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000001',
     'b2000001-0000-4000-8000-000000000006', 2000.000000, 28.000000, 56.000000, 0.010598);

INSERT INTO sale_payments (id, sale_id, method, amount, currency, amount_tendered, paid_at, created_by) VALUES
    ('b8200001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000001',
     'account', 56.000000, 'USD', 56.000000, TIMESTAMPTZ '2026-12-10 15:20:00+00',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

INSERT INTO customer_transactions (
    id, customer_id, tx_type, amount, balance_after, reference_type, reference_id, notes, created_at, created_by
) VALUES (
    'b8300001-0000-4000-8000-000000000001', 'b4000001-0000-4000-8000-000000000001', 'sale',
    56.000000, 56.000000, 'sale', 'b8000001-0000-4000-8000-000000000001',
    'Sale on account', TIMESTAMPTZ '2026-12-10 15:20:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

UPDATE product_stock SET quantity_on_hand = 2500.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000006';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, created_at, created_by
) VALUES (
    'b6000001-0000-4000-8000-000000000040', 'b2000001-0000-4000-8000-000000000006', 'sale',
    -2000.000000, 0.010598, 2500.000000, 0.010598,
    'sale', 'b8000001-0000-4000-8000-000000000001',
    TIMESTAMPTZ '2026-12-10 15:20:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

-- Walk-in: 2 mugs cash ($24)
INSERT INTO sales (
    id, customer_id, status, subtotal, discount_amount, total, amount_paid, amount_on_account,
    notes, sold_at, created_by, idempotency_key
) VALUES (
    'b8000001-0000-4000-8000-000000000002', NULL,
    'completed', 24.000000, 0, 24.000000, 24.000000, 0,
    'Counter mugs', TIMESTAMPTZ '2026-12-11 13:00:00+00',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-sale-2'
);

INSERT INTO sale_items (id, sale_id, product_id, quantity, unit_price, line_total, unit_cost) VALUES
    ('b8100001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000002',
     'b2000001-0000-4000-8000-00000000000f', 2.000000, 12.000000, 24.000000, 4.500000);

INSERT INTO sale_payments (id, sale_id, method, amount, currency, amount_tendered, paid_at, created_by) VALUES
    ('b8200001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000002',
     'cash', 24.000000, 'USD', 24.000000, TIMESTAMPTZ '2026-12-11 13:00:00+00',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

UPDATE product_stock SET quantity_on_hand = 28.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-00000000000f';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, created_at, created_by
) VALUES (
    'b6000001-0000-4000-8000-000000000041', 'b2000001-0000-4000-8000-00000000000f', 'sale',
    -2.000000, 4.500000, 28.000000, 4.500000,
    'sale', 'b8000001-0000-4000-8000-000000000002',
    TIMESTAMPTZ '2026-12-11 13:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

-- Bean & Bloom: 1kg filter Ethiopia cash — roast 3kg ET → 2.8kg out first
INSERT INTO production_batches (
    id, recipe_id, recipe_version_id, product_id, output_quantity, waste_quantity,
    total_ingredient_cost, unit_cost, notes, produced_at, created_by, idempotency_key
) VALUES (
    'b9000001-0000-4000-8000-000000000002',
    'b5000001-0000-4000-8000-000000000003', 'b5100001-0000-4000-8000-000000000003',
    'b2000001-0000-4000-8000-000000000009', 2800.000000, 200.000000,
    36.000000, 0.012857, 'Filter Ethiopia roast',
    TIMESTAMPTZ '2026-12-09 07:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-batch-2'
);

INSERT INTO production_batch_ingredients (id, production_batch_id, product_id, quantity_consumed, unit_cost, line_cost) VALUES
    ('b9100001-0000-4000-8000-000000000003', 'b9000001-0000-4000-8000-000000000002',
     'b2000001-0000-4000-8000-000000000002', 3000.000000, 0.012000, 36.000000);

UPDATE product_stock SET quantity_on_hand = 20500.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000002';
UPDATE product_stock SET
    quantity_on_hand = 2800.000000,
    weighted_avg_cost = 0.012857,
    updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000009';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, notes, created_at, created_by
) VALUES
    ('b6000001-0000-4000-8000-000000000033', 'b2000001-0000-4000-8000-000000000002', 'production_out',
     -3000.000000, 0.012000, 20500.000000, 0.012000,
     'production', 'b9000001-0000-4000-8000-000000000002', 'Filter roast consume ET',
     TIMESTAMPTZ '2026-12-09 07:00:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('b6000001-0000-4000-8000-000000000034', 'b2000001-0000-4000-8000-000000000009', 'production_in',
     2800.000000, 0.012857, 2800.000000, 0.012857,
     'production', 'b9000001-0000-4000-8000-000000000002', 'Filter Ethiopia output',
     TIMESTAMPTZ '2026-12-09 07:05:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

INSERT INTO sales (
    id, customer_id, status, subtotal, discount_amount, total, amount_paid, amount_on_account,
    notes, sold_at, created_by, idempotency_key
) VALUES (
    'b8000001-0000-4000-8000-000000000003', 'b4000001-0000-4000-8000-000000000002',
    'completed', 36.000000, 0, 36.000000, 36.000000, 0,
    'Bean & Bloom filter', TIMESTAMPTZ '2026-12-12 11:05:00+00',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'seed-sale-3'
);

INSERT INTO sale_items (id, sale_id, product_id, quantity, unit_price, line_total, unit_cost) VALUES
    ('b8100001-0000-4000-8000-000000000003', 'b8000001-0000-4000-8000-000000000003',
     'b2000001-0000-4000-8000-000000000009', 1000.000000, 36.000000, 36.000000, 0.012857);

INSERT INTO sale_payments (id, sale_id, method, amount, currency, amount_tendered, paid_at, created_by) VALUES
    ('b8200001-0000-4000-8000-000000000003', 'b8000001-0000-4000-8000-000000000003',
     'cash', 36.000000, 'USD', 36.000000, TIMESTAMPTZ '2026-12-12 11:05:00+00',
     'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

UPDATE product_stock SET quantity_on_hand = 1800.000000, updated_at = (NOW() AT TIME ZONE 'utc')
WHERE product_id = 'b2000001-0000-4000-8000-000000000009';

INSERT INTO stock_movements (
    id, product_id, movement_type, quantity_delta, unit_cost, quantity_after, weighted_avg_cost_after,
    reference_type, reference_id, created_at, created_by
) VALUES (
    'b6000001-0000-4000-8000-000000000042', 'b2000001-0000-4000-8000-000000000009', 'sale',
    -1000.000000, 0.012857, 1800.000000, 0.012857,
    'sale', 'b8000001-0000-4000-8000-000000000003',
    TIMESTAMPTZ '2026-12-12 11:05:00+00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);

-- Expense sample
INSERT INTO expenses (id, expense_date, amount, category, notes, paid_from_till, created_by) VALUES
    ('ba000001-0000-4000-8000-000000000001', DATE '2026-12-01', 120.000000, 'rent',
     'Shop rent (bank — not from till)', FALSE, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    ('ba000001-0000-4000-8000-000000000002', DATE '2026-12-08', 15.000000, 'supplies',
     'Cleaning supplies from drawer', TRUE, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

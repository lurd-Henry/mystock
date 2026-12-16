CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- STAFF ACCOUNTS
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    full_name VARCHAR(150) NOT NULL,

    email VARCHAR(150) UNIQUE NOT NULL,

    password_hash TEXT NOT NULL,

    role VARCHAR(30) NOT NULL
        CHECK (role IN (
            'inventory_supervisor',
            'chef',
            'hostess',
            'admin'
        )),

    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- INVENTORY ITEMS
CREATE TABLE inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    item_name VARCHAR(150) NOT NULL,

    description TEXT,

    category VARCHAR(100),

    unit VARCHAR(30) NOT NULL,

    shopify_variant_id VARCHAR(80) UNIQUE,

    quantity NUMERIC(12,3) NOT NULL DEFAULT 0
        CHECK (quantity >= 0),

    minimum_stock NUMERIC(12,3) DEFAULT 0
        CHECK (minimum_stock >= 0),

    created_by UUID REFERENCES users(id),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS shopify_variant_id VARCHAR(80) UNIQUE;


-- INVENTORY TRANSACTION HISTORY
CREATE TABLE inventory_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    item_id UUID NOT NULL
        REFERENCES inventory_items(id),

    performed_by UUID NOT NULL
        REFERENCES users(id),

    transaction_type VARCHAR(30) NOT NULL
        CHECK (transaction_type IN (
            'stock_received',
            'stock_withdrawn',
            'adjustment',
            'order_deduction',
            'order_reversal'
        )),

    quantity NUMERIC(12,3) NOT NULL
        CHECK (quantity > 0),

    balance_before NUMERIC(12,3) NOT NULL,

    balance_after NUMERIC(12,3) NOT NULL,

    notes TEXT,

    reference_id VARCHAR(150),

    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- INDEXES
CREATE INDEX idx_users_email
ON users(email);

CREATE INDEX idx_inventory_name
ON inventory_items(item_name);

CREATE INDEX idx_inventory_category
ON inventory_items(category);

CREATE INDEX idx_transactions_item
ON inventory_transactions(item_id);

CREATE INDEX idx_transactions_staff
ON inventory_transactions(performed_by);

CREATE INDEX idx_transactions_date
ON inventory_transactions(created_at DESC);

-- Webhook idempotency for Shopify order deductions.
CREATE TABLE IF NOT EXISTS shopify_processed_orders (
    order_id VARCHAR(100) PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

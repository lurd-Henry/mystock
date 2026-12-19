-- New daily entries post one inventory receipt. Existing entries remain unchanged.
ALTER TABLE daily_supplies
  ADD COLUMN IF NOT EXISTS inventory_item_id UUID REFERENCES inventory_items(id),
  ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES inventory_transactions(id),
  ADD COLUMN IF NOT EXISTS request_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_supplies_request ON daily_supplies(request_id) WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_supplies_transaction ON daily_supplies(transaction_id) WHERE transaction_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS daily_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id),
    item_name VARCHAR(150) NOT NULL,
    item_count INTEGER CHECK (item_count > 0),
    count_unit VARCHAR(20) CHECK (count_unit IN ('pieces','pack','crate','carton','bag','bottle','basket','box','tray','other')),
    weight_kg NUMERIC(12,3) CHECK (weight_kg > 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    price_basis VARCHAR(10) NOT NULL CHECK (price_basis IN ('weight','count')),
    purchase_date DATE NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date),
    purchased_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    recorded_by UUID NOT NULL REFERENCES users(id),
    inventory_item_id UUID NOT NULL REFERENCES inventory_items(id),
    transaction_id UUID NOT NULL UNIQUE REFERENCES inventory_transactions(id),
    request_id UUID NOT NULL UNIQUE,
    CHECK (item_count IS NOT NULL OR weight_kg IS NOT NULL),
    CHECK ((item_count IS NULL AND count_unit IS NULL) OR (item_count IS NOT NULL AND count_unit IS NOT NULL)),
    CHECK ((price_basis='weight' AND weight_kg IS NOT NULL) OR (price_basis='count' AND item_count IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_daily_purchases_team_date ON daily_purchases(team_id,purchase_date,purchased_at DESC);

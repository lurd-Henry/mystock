-- Restore a live storage location without removing archived historical details.
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS storage_location VARCHAR(150);
UPDATE inventory_items i SET storage_location=d.storage_location
FROM inventory_legacy_details d WHERE d.item_id=i.id AND i.storage_location IS NULL;

-- Ingredients are available to the kitchen independently of inventory withdrawals.
CREATE TABLE IF NOT EXISTS ingredient_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id),
    source_key TEXT NOT NULL,
    name VARCHAR(150) NOT NULL,
    source_unit TEXT,
    source_amount TEXT,
    source_quantity TEXT,
    source_cost TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(team_id,source_key)
);
CREATE INDEX IF NOT EXISTS idx_ingredient_catalog_team ON ingredient_catalog(team_id,name);

CREATE TABLE IF NOT EXISTS kitchen_ingredient_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ingredient_id UUID NOT NULL REFERENCES ingredient_catalog(id),
    usage_date DATE NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date),
    weight_kg NUMERIC(12,3) CHECK (weight_kg>0),
    item_count INTEGER CHECK (item_count>0),
    count_unit VARCHAR(30),
    recorded_by UUID NOT NULL REFERENCES users(id),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (weight_kg IS NOT NULL OR item_count IS NOT NULL),
    CHECK ((item_count IS NULL AND count_unit IS NULL) OR (item_count IS NOT NULL AND count_unit IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_kitchen_ingredient_usage_date ON kitchen_ingredient_usage(ingredient_id,usage_date);

CREATE TABLE IF NOT EXISTS kitchen_supply_register (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id),
    source_key TEXT NOT NULL,
    name VARCHAR(150) NOT NULL,
    brand TEXT,
    description TEXT,
    quantity_description TEXT,
    item_condition TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(team_id,source_key)
);
CREATE INDEX IF NOT EXISTS idx_kitchen_supply_team ON kitchen_supply_register(team_id,name);

-- Preserve the original spreadsheet values for review before setting live balances.
CREATE TABLE IF NOT EXISTS inventory_import_details (
    item_id UUID PRIMARY KEY REFERENCES inventory_items(id),
    source_name TEXT NOT NULL,
    source_values JSONB NOT NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

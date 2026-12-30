ALTER TABLE bad_stock_records ADD COLUMN IF NOT EXISTS resupply_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bad_stock_records ADD COLUMN IF NOT EXISTS returned_quantity NUMERIC(12,3) CHECK (returned_quantity>0 AND returned_quantity<=quantity);
ALTER TABLE bad_stock_records ADD COLUMN IF NOT EXISTS supplier_reference TEXT;
ALTER TABLE daily_supplies ADD COLUMN IF NOT EXISTS volume_litres NUMERIC(12,3) CHECK (volume_litres>0);
-- The original register required a count or weight. Volume is a third measure.
ALTER TABLE daily_supplies DROP CONSTRAINT IF EXISTS daily_supplies_check;
ALTER TABLE daily_supplies DROP CONSTRAINT IF EXISTS daily_supplies_measure_check;
ALTER TABLE daily_supplies ADD CONSTRAINT daily_supplies_measure_check CHECK (item_count IS NOT NULL OR weight_kg IS NOT NULL OR volume_litres IS NOT NULL);
ALTER TABLE daily_supplies DROP CONSTRAINT IF EXISTS daily_supplies_count_unit_check;
ALTER TABLE daily_supplies ADD CONSTRAINT daily_supplies_count_unit_check CHECK (count_unit IN ('pieces','pack','crate','carton','bag','bottle','basket','box','tray','other','set','pair'));
CREATE TABLE IF NOT EXISTS bad_stock_resupplies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), team_id UUID NOT NULL REFERENCES teams(id),
  bad_stock_id UUID NOT NULL REFERENCES bad_stock_records(id), daily_supply_id UUID NOT NULL UNIQUE REFERENCES daily_supplies(id),
  quantity NUMERIC(12,3) NOT NULL CHECK(quantity>0), unit TEXT NOT NULL,
  ingredient_movement_id UUID REFERENCES ingredient_stock_movements(id),
  recorded_by UUID NOT NULL REFERENCES users(id), confirmed_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), reversed_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES users(id), reversal_reason TEXT, reversal_transaction_id UUID REFERENCES inventory_transactions(id)
);
CREATE INDEX IF NOT EXISTS idx_bad_stock_resupplies_record ON bad_stock_resupplies(bad_stock_id);
CREATE TABLE IF NOT EXISTS ingredient_aliases (
  team_id UUID NOT NULL REFERENCES teams(id), alias TEXT NOT NULL, canonical_name TEXT NOT NULL,
  confirmed_by UUID NOT NULL REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(team_id,alias)
);

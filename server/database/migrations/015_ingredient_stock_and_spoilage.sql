-- Existing catalogue quantities require a confirmed opening balance.
ALTER TABLE ingredient_catalog
  ADD COLUMN IF NOT EXISTS stock_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_quantity>=0),
  ADD COLUMN IF NOT EXISTS stock_unit VARCHAR(30),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE kitchen_ingredient_usage
  ADD COLUMN IF NOT EXISTS quantity_used NUMERIC(12,3),
  ADD COLUMN IF NOT EXISTS unit_used VARCHAR(30),
  ADD COLUMN IF NOT EXISTS request_id UUID,
  ADD COLUMN IF NOT EXISTS spoilage_id UUID;
ALTER TABLE kitchen_ingredient_usage DROP CONSTRAINT IF EXISTS kitchen_ingredient_usage_check;
ALTER TABLE kitchen_ingredient_usage DROP CONSTRAINT IF EXISTS kitchen_ingredient_usage_measure_check;
ALTER TABLE kitchen_ingredient_usage ADD CONSTRAINT kitchen_ingredient_usage_measure_check
  CHECK ((quantity_used IS NOT NULL AND quantity_used>0 AND unit_used IS NOT NULL) OR weight_kg IS NOT NULL OR item_count IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ingredient_usage_request ON kitchen_ingredient_usage(request_id) WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ingredient_usage_spoilage ON kitchen_ingredient_usage(spoilage_id) WHERE spoilage_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS bad_stock_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  ingredient_id UUID REFERENCES ingredient_catalog(id),
  item_name TEXT NOT NULL,
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity>0),
  unit VARCHAR(30) NOT NULL,
  reason TEXT,
  status VARCHAR(20) NOT NULL CHECK (status IN ('pending','processed','recorded')),
  recorded_by UUID NOT NULL REFERENCES users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  processed_by UUID REFERENCES users(id),
  request_id UUID NOT NULL UNIQUE
);
ALTER TABLE kitchen_ingredient_usage DROP CONSTRAINT IF EXISTS kitchen_usage_spoilage_fk;
ALTER TABLE kitchen_ingredient_usage ADD CONSTRAINT kitchen_usage_spoilage_fk
  FOREIGN KEY (spoilage_id) REFERENCES bad_stock_records(id);
CREATE INDEX IF NOT EXISTS idx_bad_stock_team_date ON bad_stock_records(team_id,recorded_at DESC);

CREATE TABLE IF NOT EXISTS ingredient_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL REFERENCES ingredient_catalog(id),
  action VARCHAR(20) NOT NULL CHECK (action IN ('opening','deduction','spoilage','archive')),
  previous_quantity NUMERIC(12,3) NOT NULL,
  new_quantity NUMERIC(12,3) NOT NULL,
  unit VARCHAR(30),
  reason TEXT,
  actor_id UUID NOT NULL REFERENCES users(id),
  usage_id UUID UNIQUE REFERENCES kitchen_ingredient_usage(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE kitchen_supply_register
  ADD COLUMN IF NOT EXISTS available_quantity NUMERIC(12,3) CHECK (available_quantity>=0),
  ADD COLUMN IF NOT EXISTS stock_unit VARCHAR(30),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
-- Only plain numeric source counts are unambiguous.
UPDATE kitchen_supply_register SET available_quantity=quantity_description::numeric,stock_unit='pieces'
WHERE available_quantity IS NULL AND trim(quantity_description) ~ '^[0-9]{1,9}$';
CREATE TABLE IF NOT EXISTS kitchen_supply_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supply_id UUID NOT NULL REFERENCES kitchen_supply_register(id),
  action VARCHAR(20) NOT NULL CHECK (action IN ('adjust','archive')),
  previous_quantity NUMERIC(12,3),
  new_quantity NUMERIC(12,3),
  unit VARCHAR(30),
  reason TEXT,
  actor_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

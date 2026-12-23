ALTER TABLE ingredient_catalog ADD COLUMN IF NOT EXISTS low_stock_threshold NUMERIC(12,3) CHECK (low_stock_threshold >= 0);
ALTER TABLE kitchen_supply_register ADD COLUMN IF NOT EXISTS low_stock_threshold NUMERIC(12,3) CHECK (low_stock_threshold >= 0);
CREATE TABLE IF NOT EXISTS stock_email_states (
  team_id UUID NOT NULL REFERENCES teams(id),
  item_key TEXT NOT NULL,
  level TEXT NOT NULL,
  PRIMARY KEY(team_id,item_key)
);
CREATE TABLE IF NOT EXISTS stock_email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

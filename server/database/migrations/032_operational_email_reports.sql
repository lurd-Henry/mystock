-- Actual supplier returns are independent of replacement eligibility.
ALTER TABLE bad_stock_records ADD COLUMN IF NOT EXISTS supplier_returned_quantity NUMERIC(12,3)
  CHECK (supplier_returned_quantity >= 0 AND supplier_returned_quantity <= quantity);
UPDATE bad_stock_records SET supplier_returned_quantity=returned_quantity
  WHERE supplier_returned_quantity IS NULL AND returned_quantity IS NOT NULL;

CREATE TABLE IF NOT EXISTS operational_report_schedule (
  team_id UUID NOT NULL REFERENCES teams(id),
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  PRIMARY KEY(team_id,frequency),
  next_date DATE NOT NULL
);
INSERT INTO operational_report_schedule(team_id,frequency,next_date)
  SELECT id,f,(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date FROM teams
  CROSS JOIN (VALUES ('daily'),('weekly'),('monthly')) AS frequencies(f)
  ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS operational_report_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  module TEXT NOT NULL CHECK (module IN ('supply','purchase','bad_stock')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','complete','attention','no_recipients')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(team_id,frequency,module,period_end)
);
CREATE TABLE IF NOT EXISTS operational_report_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES operational_report_runs(id),
  recipient TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','uncertain','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  attempted_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  provider_reference TEXT,
  UNIQUE(run_id,recipient)
);
CREATE INDEX IF NOT EXISTS idx_operational_delivery_pending
  ON operational_report_deliveries(status,attempted_at);

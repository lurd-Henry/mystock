-- Existing bad-stock records retain their original workflow and history.
ALTER TABLE bad_stock_records
  ADD COLUMN IF NOT EXISTS source_type TEXT CHECK (source_type IN ('inventory','kitchen_batch','ingredient','kitchen_supply')),
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS source_location TEXT,
  ADD COLUMN IF NOT EXISTS inventory_transaction_id UUID REFERENCES inventory_transactions(id),
  ADD COLUMN IF NOT EXISTS kitchen_day_id UUID REFERENCES kitchen_usage_days(id);

ALTER TABLE operational_report_runs DROP CONSTRAINT IF EXISTS operational_report_runs_frequency_check;
ALTER TABLE operational_report_runs ADD CONSTRAINT operational_report_runs_frequency_check
  CHECK (frequency IN ('daily','weekly','monthly','manual'));
ALTER TABLE operational_report_runs DROP CONSTRAINT IF EXISTS operational_report_runs_module_check;
ALTER TABLE operational_report_runs ADD CONSTRAINT operational_report_runs_module_check
  CHECK (module IN ('supply','purchase','bad_stock','admin_inventory'));
CREATE TABLE IF NOT EXISTS admin_report_settings (
  team_id UUID PRIMARY KEY REFERENCES teams(id),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  delivery_time TIME NOT NULL DEFAULT '22:00',
  next_date DATE NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date)
);
INSERT INTO admin_report_settings(team_id) SELECT id FROM teams ON CONFLICT DO NOTHING;

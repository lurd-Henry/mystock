-- Upgrade the digest deduplication from once per Lagos calendar day to once per
-- six-hour UTC cron window. Existing daily runs are retained as historical records.
ALTER TABLE stock_email_daily_runs
  ADD COLUMN IF NOT EXISTS period_start TIMESTAMPTZ;

UPDATE stock_email_daily_runs
SET period_start = report_date::timestamp AT TIME ZONE 'Africa/Lagos'
WHERE period_start IS NULL;

ALTER TABLE stock_email_daily_runs
  ALTER COLUMN period_start SET NOT NULL;

ALTER TABLE stock_email_daily_runs
  DROP CONSTRAINT IF EXISTS stock_email_daily_runs_pkey;

ALTER TABLE stock_email_daily_runs
  ADD CONSTRAINT stock_email_daily_runs_pkey PRIMARY KEY (team_id, period_start);

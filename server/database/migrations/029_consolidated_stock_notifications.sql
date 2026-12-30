-- Keep a snapshot so retries send the same consolidated report.
ALTER TABLE stock_email_outbox ADD COLUMN IF NOT EXISTS report_items JSONB;
ALTER TABLE stock_email_outbox ADD COLUMN IF NOT EXISTS notification_kind TEXT NOT NULL DEFAULT 'legacy';
CREATE TABLE IF NOT EXISTS stock_reconciliation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  item_key TEXT NOT NULL,
  item_name TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('low','out','resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_reconciliation_events_team_date
  ON stock_reconciliation_events(team_id,created_at DESC);

CREATE TABLE IF NOT EXISTS stock_email_daily_runs (
  team_id UUID NOT NULL REFERENCES teams(id),
  report_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(team_id,report_date)
);

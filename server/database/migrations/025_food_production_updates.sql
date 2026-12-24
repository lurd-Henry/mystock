CREATE TABLE IF NOT EXISTS food_production_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  production_id UUID NOT NULL REFERENCES food_production_records(id),
  request_id UUID NOT NULL,
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(team_id,request_id)
);

CREATE INDEX IF NOT EXISTS idx_food_production_updates_record
  ON food_production_updates(team_id,production_id,created_at);

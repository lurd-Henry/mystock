CREATE TABLE IF NOT EXISTS food_recipe_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  food_name TEXT NOT NULL,
  lines JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS food_production_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  recipe_version_id UUID NOT NULL REFERENCES food_recipe_versions(id),
  request_id UUID NOT NULL,
  servings INTEGER NOT NULL CHECK (servings > 0),
  recipe_snapshot JSONB NOT NULL,
  consumption_snapshot JSONB NOT NULL,
  recorded_by UUID NOT NULL REFERENCES users(id),
  produced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(team_id,request_id)
);

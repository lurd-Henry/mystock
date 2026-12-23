CREATE TABLE IF NOT EXISTS meal_menu (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  name TEXT NOT NULL,
  UNIQUE(team_id,name)
);
ALTER TABLE food_production_records ALTER COLUMN recipe_version_id DROP NOT NULL;
ALTER TABLE food_production_records
  ADD COLUMN IF NOT EXISTS meal_id UUID REFERENCES meal_menu(id),
  ADD COLUMN IF NOT EXISTS chef_id UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS notes TEXT;
INSERT INTO meal_menu(team_id,name)
SELECT DISTINCT team_id,food_name FROM food_recipe_versions
ON CONFLICT(team_id,name) DO NOTHING;

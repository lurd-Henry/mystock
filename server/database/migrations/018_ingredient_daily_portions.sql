CREATE TABLE IF NOT EXISTS ingredient_daily_portions (
  ingredient_id UUID NOT NULL REFERENCES ingredient_catalog(id),
  usage_date DATE NOT NULL,
  portion NUMERIC(12,3) NOT NULL CHECK (portion >= 0),
  updated_by UUID NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ingredient_id, usage_date)
);

-- Manual reporting classifications never alter stock identities or balances.
CREATE TABLE IF NOT EXISTS stock_protein_classifications (
  team_id UUID NOT NULL REFERENCES teams(id),
  product_key TEXT NOT NULL,
  parent_category TEXT,
  reviewed_by UUID NOT NULL REFERENCES users(id),
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id,product_key)
);

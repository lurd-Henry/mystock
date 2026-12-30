-- Split batches retain their original inventory item and their parent batch.
ALTER TABLE kitchen_usage_batches ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE kitchen_usage_batches ADD COLUMN IF NOT EXISTS parent_batch_id UUID REFERENCES kitchen_usage_batches(id);
CREATE TABLE IF NOT EXISTS kitchen_stock_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  source_batch_id UUID NOT NULL REFERENCES kitchen_usage_batches(id),
  child_batch_id UUID NOT NULL UNIQUE REFERENCES kitchen_usage_batches(id),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity>0),
  basis TEXT NOT NULL CHECK (basis IN ('weight','count')),
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

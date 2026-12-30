ALTER TABLE kitchen_usage_history
  ADD COLUMN IF NOT EXISTS old_portion_basis TEXT,
  ADD COLUMN IF NOT EXISTS new_portion_basis TEXT;

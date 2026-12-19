-- Kitchen balances are separate from inventory movements.
CREATE TABLE IF NOT EXISTS kitchen_usage_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id),
    item_id UUID NOT NULL REFERENCES inventory_items(id),
    transaction_id UUID NOT NULL UNIQUE REFERENCES inventory_transactions(id),
    item_name TEXT NOT NULL,
    weight NUMERIC(12,3) NOT NULL CHECK (weight >= 0),
    weight_unit VARCHAR(30),
    item_count NUMERIC(12,3) NOT NULL CHECK (item_count >= 0),
    count_unit VARCHAR(30),
    received_by UUID REFERENCES users(id),
    recorded_by UUID NOT NULL REFERENCES users(id),
    received_at TIMESTAMPTZ NOT NULL,
    received_date DATE NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kitchen_batches_team_date ON kitchen_usage_batches(team_id,received_date);

CREATE TABLE IF NOT EXISTS kitchen_usage_days (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES kitchen_usage_batches(id),
    usage_date DATE NOT NULL,
    previous_day_id UUID REFERENCES kitchen_usage_days(id),
    opening_portions INTEGER NOT NULL DEFAULT 0 CHECK (opening_portions >= 0),
    prepared_portions INTEGER NOT NULL DEFAULT 0 CHECK (prepared_portions >= 0),
    used_portions INTEGER NOT NULL DEFAULT 0 CHECK (used_portions >= 0),
    version INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(batch_id,usage_date),
    CHECK (used_portions <= opening_portions + prepared_portions)
);
CREATE INDEX IF NOT EXISTS idx_kitchen_days_date ON kitchen_usage_days(usage_date,batch_id);

CREATE TABLE IF NOT EXISTS kitchen_usage_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    day_id UUID NOT NULL REFERENCES kitchen_usage_days(id),
    changed_by UUID NOT NULL REFERENCES users(id),
    old_prepared INTEGER NOT NULL,
    new_prepared INTEGER NOT NULL,
    old_used INTEGER NOT NULL,
    new_used INTEGER NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kitchen_history_day ON kitchen_usage_history(day_id,changed_at);

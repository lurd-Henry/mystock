-- Existing purchases were posted to Main Inventory.
ALTER TABLE daily_purchases
  ADD COLUMN IF NOT EXISTS stock_destination VARCHAR(30) NOT NULL DEFAULT 'main_inventory',
  ADD COLUMN IF NOT EXISTS ingredient_id UUID REFERENCES ingredient_catalog(id),
  ADD COLUMN IF NOT EXISTS ingredient_movement_id UUID REFERENCES ingredient_stock_movements(id);
ALTER TABLE daily_purchases
  ALTER COLUMN inventory_item_id DROP NOT NULL,
  ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE daily_purchases DROP CONSTRAINT IF EXISTS daily_purchase_destination_check;
ALTER TABLE daily_purchases ADD CONSTRAINT daily_purchase_destination_check CHECK (
  (stock_destination='main_inventory' AND inventory_item_id IS NOT NULL AND transaction_id IS NOT NULL
    AND ingredient_id IS NULL AND ingredient_movement_id IS NULL)
  OR
  (stock_destination='kitchen_ingredients' AND inventory_item_id IS NULL AND transaction_id IS NULL
    AND ingredient_id IS NOT NULL AND ingredient_movement_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_purchase_ingredient_movement
  ON daily_purchases(ingredient_movement_id) WHERE ingredient_movement_id IS NOT NULL;

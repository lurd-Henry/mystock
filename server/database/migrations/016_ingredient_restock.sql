-- Preserve the movement ledger when a supervisor replenishes an ingredient.
ALTER TABLE ingredient_stock_movements
  DROP CONSTRAINT IF EXISTS ingredient_stock_movements_action_check;
ALTER TABLE ingredient_stock_movements
  ADD CONSTRAINT ingredient_stock_movements_action_check
  CHECK (action IN ('opening','restock','deduction','spoilage','archive'));

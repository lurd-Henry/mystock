ALTER TABLE kitchen_usage_days
  ALTER COLUMN opening_portions TYPE NUMERIC(12,3),
  ALTER COLUMN prepared_portions TYPE NUMERIC(12,3),
  ALTER COLUMN used_portions TYPE NUMERIC(12,3);
ALTER TABLE kitchen_usage_history
  ALTER COLUMN old_prepared TYPE NUMERIC(12,3),
  ALTER COLUMN new_prepared TYPE NUMERIC(12,3),
  ALTER COLUMN old_used TYPE NUMERIC(12,3),
  ALTER COLUMN new_used TYPE NUMERIC(12,3);

-- Populate untouched batches from their recorded deduction.
WITH untouched AS (
  SELECT batch_id FROM kitchen_usage_days GROUP BY batch_id
  HAVING bool_and(version=0 AND opening_portions=0 AND prepared_portions=0 AND used_portions=0)
), ranked AS (
  SELECT d.id,row_number() OVER (PARTITION BY d.batch_id ORDER BY d.usage_date) AS n,
    CASE WHEN b.weight>0 THEN b.weight ELSE b.item_count END AS qty
  FROM kitchen_usage_days d JOIN untouched u ON u.batch_id=d.batch_id
  JOIN kitchen_usage_batches b ON b.id=d.batch_id
)
UPDATE kitchen_usage_days d SET prepared_portions=CASE WHEN r.n=1 THEN r.qty ELSE 0 END,
  opening_portions=CASE WHEN r.n>1 THEN r.qty ELSE 0 END
FROM ranked r WHERE d.id=r.id;

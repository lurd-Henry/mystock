ALTER TABLE kitchen_usage_days ADD COLUMN IF NOT EXISTS portion_basis TEXT
  CHECK (portion_basis IN ('weight','count'));
UPDATE kitchen_usage_days d SET portion_basis=CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END
FROM kitchen_usage_batches b WHERE b.id=d.batch_id AND d.portion_basis IS NULL;

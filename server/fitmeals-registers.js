import { readFile } from 'node:fs/promises';

// Data operations for the separate FitMeals registers.
// Team and recorder identifiers are supplied by the calling application.
export async function listIngredients(pool,teamId,date) {
  const {rows}=await pool.query(`SELECT i.id,COALESCE(si.display_name,i.name) AS name,i.source_unit,i.source_amount,i.source_quantity,i.source_cost,i.stock_quantity,i.stock_unit,
      COALESCE(u.entries,0)::int AS usage_entries,COALESCE(u.weight_kg,0) AS used_weight_kg,
      COALESCE(u.counts,'[]'::json) AS used_counts,COALESCE(m.measures,'[]'::json) AS used_measures
    FROM ingredient_catalog i LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS entries,SUM(weight_kg) AS weight_kg,
        (SELECT json_agg(x) FROM (
          SELECT count_unit,SUM(item_count) AS quantity FROM kitchen_ingredient_usage c
          WHERE c.ingredient_id=i.id AND c.usage_date=$2::date AND c.item_count IS NOT NULL GROUP BY count_unit
        ) x) AS counts
      FROM kitchen_ingredient_usage WHERE ingredient_id=i.id AND usage_date=$2::date
    ) u ON TRUE
    LEFT JOIN LATERAL (
      SELECT json_agg(x) AS measures FROM (
        SELECT unit,SUM(quantity) AS quantity FROM (
          SELECT unit_used AS unit,quantity_used AS quantity FROM kitchen_ingredient_usage
            WHERE ingredient_id=i.id AND usage_date=$2::date AND quantity_used IS NOT NULL
          UNION ALL SELECT 'kg',weight_kg FROM kitchen_ingredient_usage
            WHERE ingredient_id=i.id AND usage_date=$2::date AND quantity_used IS NULL AND weight_kg IS NOT NULL
          UNION ALL SELECT count_unit,item_count FROM kitchen_ingredient_usage
            WHERE ingredient_id=i.id AND usage_date=$2::date AND quantity_used IS NULL AND item_count IS NOT NULL
        ) q GROUP BY unit
      ) x
    ) m ON TRUE
    WHERE i.team_id=$1 AND i.archived_at IS NULL ORDER BY lower(i.name),i.id`,[teamId,date]);
  return rows;
}

export async function listKitchenSupplies(pool,teamId) {
  const {rows}=await pool.query(`SELECT id,name,brand,description,quantity_description,item_condition,available_quantity,stock_unit
    FROM kitchen_supply_register WHERE team_id=$1 AND archived_at IS NULL ORDER BY lower(name),id`,[teamId]);
  return rows;
}

export async function listKitchenIngredients(pool,teamId) {
  const {rows}=await pool.query(`SELECT i.id,COALESCE(si.display_name,i.name) AS name,i.source_unit,i.stock_quantity,i.stock_unit
    FROM ingredient_catalog i LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
    WHERE i.team_id=$1 AND i.archived_at IS NULL ORDER BY lower(COALESCE(si.display_name,i.name)),i.id`,[teamId]);
  return rows;
}

export async function importFitMeals(pool,teamId) {
  if(typeof teamId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(teamId))
    throw new Error('A valid restaurant team is required.');
  const template=await readFile(new URL('./database/fitmeals_import.sql',import.meta.url),'utf8');
  const sql=template.replace('00000000-0000-0000-0000-000000000000',teamId);
  const db=await pool.connect();
  try {
    await db.query(sql);
    const {rows}=await db.query(`SELECT
      (SELECT count(*)::int FROM ingredient_catalog WHERE team_id=$1 AND source_key LIKE 'fitmeals-ingredients:%') AS ingredients,
      (SELECT count(*)::int FROM kitchen_supply_register WHERE team_id=$1 AND source_key LIKE 'fitmeals-supplies:%') AS supplies,
      (SELECT count(*)::int FROM inventory_import_details d JOIN inventory_items i ON i.id=d.item_id
        WHERE i.team_id=$1 AND d.source_name='FITMEALS INVENTORY - Inventory Stock.csv') AS inventory`,[teamId]);
    return rows[0];
  } catch(error) {await db.query('ROLLBACK');throw error;}
  finally {db.release();}
}

// Data operations for the separate FitMeals registers.
// Team and recorder identifiers are supplied by the calling application.
export async function listIngredients(pool,teamId,date) {
  const {rows}=await pool.query(`SELECT i.id,i.name,i.source_unit,i.source_amount,i.source_quantity,i.source_cost,
      COALESCE(u.entries,0)::int AS usage_entries,COALESCE(u.weight_kg,0) AS used_weight_kg,
      COALESCE(u.counts,'[]'::json) AS used_counts
    FROM ingredient_catalog i
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS entries,SUM(weight_kg) AS weight_kg,
        (SELECT json_agg(x) FROM (
          SELECT count_unit,SUM(item_count) AS quantity FROM kitchen_ingredient_usage c
          WHERE c.ingredient_id=i.id AND c.usage_date=$2::date AND c.item_count IS NOT NULL GROUP BY count_unit
        ) x) AS counts
      FROM kitchen_ingredient_usage WHERE ingredient_id=i.id AND usage_date=$2::date
    ) u ON TRUE
    WHERE i.team_id=$1 ORDER BY lower(i.name),i.id`,[teamId,date]);
  return rows;
}

export async function recordIngredientUsage(pool,teamId,actorId,ingredientId,{weightKg,count,countUnit}) {
  const weight=weightKg==null||weightKg===''?null:Number(weightKg);
  const quantity=count==null||count===''?null:Number(count);
  const unit=quantity==null?null:String(countUnit||'').trim();
  if((weight==null&&quantity==null) ||
     (weight!=null&&(!Number.isFinite(weight)||weight<=0||weight>=1e9||Math.abs(weight*1000-Math.round(weight*1000))>0.0001)) ||
     (quantity!=null&&(!Number.isSafeInteger(quantity)||quantity<1||quantity>2147483647||!unit||unit.length>30)))
    throw new Error('Enter a positive weight or whole count with a unit.');
  const {rows}=await pool.query(`INSERT INTO kitchen_ingredient_usage(ingredient_id,weight_kg,item_count,count_unit,recorded_by)
    SELECT id,$3,$4,$5,$6 FROM ingredient_catalog WHERE id=$2 AND team_id=$1
    RETURNING id,ingredient_id,usage_date,weight_kg,item_count,count_unit,recorded_at`,
    [teamId,ingredientId,weight,quantity,unit,actorId]);
  if(!rows.length)throw new Error('Ingredient not found.');
  return rows[0];
}

export async function listKitchenSupplies(pool,teamId) {
  const {rows}=await pool.query(`SELECT id,name,brand,description,quantity_description,item_condition
    FROM kitchen_supply_register WHERE team_id=$1 ORDER BY lower(name),id`,[teamId]);
  return rows;
}

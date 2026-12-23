import { randomUUID } from 'node:crypto';
import { recipeConsumption } from './restaurant-reporting.js';

// Recipe versions and production snapshots are append-only.
export async function saveRecipeVersion(pool, team, foodName, lines) {
  if(!foodName?.trim()||!Array.isArray(lines)||!lines.length)throw new Error('Food name and recipe are required.');
  recipeConsumption(1,lines);
  return (await pool.query(`INSERT INTO food_recipe_versions(team_id,food_name,lines)
    VALUES($1,$2,$3::jsonb) RETURNING *`,[team,foodName.trim(),JSON.stringify(lines)])).rows[0];
}

export async function recordProduction(pool,team,actor,{recipeVersionId,servings,requestId}) {
  if(!requestId)throw new Error('A production reference is required.');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const recipe=(await db.query('SELECT * FROM food_recipe_versions WHERE id=$1 AND team_id=$2',[recipeVersionId,team])).rows[0];
    if(!recipe)throw new Error('Recipe not found.');
    const consumption=recipeConsumption(servings,recipe.lines);
    const inserted=await db.query(`INSERT INTO food_production_records
      (team_id,recipe_version_id,request_id,servings,recipe_snapshot,consumption_snapshot,recorded_by)
      VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)
      ON CONFLICT(team_id,request_id) DO NOTHING RETURNING *`,
      [team,recipe.id,requestId,servings,JSON.stringify(recipe),JSON.stringify(consumption),actor]);
    if(!inserted.rows.length){
      const prior=(await db.query('SELECT * FROM food_production_records WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
      if(prior.recipe_version_id!==recipeVersionId||prior.servings!==servings)throw new Error('Production reference already used.');
      await db.query('COMMIT');return prior;
    }
    // Ingredient catalogue balances are the shared kitchen and supervisor balances.
    for(const line of [...consumption].sort((a,b)=>String(a.stockId).localeCompare(String(b.stockId)))){
      if(!line.quantity)continue;
      const item=(await db.query(`SELECT * FROM ingredient_catalog
        WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE`,[line.stockId,team])).rows[0];
      if(!item||item.stock_unit!==line.unit)throw new Error('Ingredient or stock unit changed.');
      const before=Number(item.stock_quantity),after=Math.round((before-line.quantity)*1000)/1000;
      if(after<0)throw new Error('Insufficient stock for '+item.name);
      const usage=(await db.query(`INSERT INTO kitchen_ingredient_usage
        (ingredient_id,quantity_used,unit_used,recorded_by,request_id)
        VALUES($1,$2,$3,$4,$5) RETURNING id`,[item.id,line.quantity,line.unit,actor,randomUUID()])).rows[0];
      await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[item.id,after]);
      await db.query(`INSERT INTO ingredient_stock_movements
        (ingredient_id,action,previous_quantity,new_quantity,unit,actor_id,reason,usage_id)
        VALUES($1,'deduction',$2,$3,$4,$5,$6,$7)`,
        [item.id,before,after,line.unit,actor,'Food production '+inserted.rows[0].id,usage.id]);
    }
    await db.query('COMMIT');return inserted.rows[0];
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

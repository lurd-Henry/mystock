import { randomUUID } from 'node:crypto';
import { convertMeasure } from './restaurant-reporting.js';
import { stockUnits } from './ingredient-management.js';

export async function mealProductionData(pool,team) {
  const [meals,chefs,ingredients,inventory,history]=await Promise.all([
    pool.query('SELECT id,name FROM meal_menu WHERE team_id=$1 ORDER BY lower(name)',[team]),
    pool.query("SELECT id,full_name FROM users WHERE team_id=$1 AND role='chef' AND is_active=TRUE ORDER BY full_name",[team]),
    pool.query('SELECT id,name,stock_quantity,stock_unit FROM ingredient_catalog WHERE team_id=$1 AND archived_at IS NULL AND stock_quantity>0 AND stock_unit IS NOT NULL ORDER BY lower(name)',[team]),
    pool.query('SELECT id,item_name,category,quantity,unit,count_quantity,count_unit FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL AND NOT physically_unavailable ORDER BY lower(item_name)',[team]),
    pool.query(`SELECT p.*,m.name AS meal_name,u.full_name AS chef_name FROM food_production_records p
      LEFT JOIN meal_menu m ON m.id=p.meal_id LEFT JOIN users u ON u.id=p.chef_id
      WHERE p.team_id=$1 ORDER BY p.produced_at DESC LIMIT 500`,[team])
  ]);
  return {meals:meals.rows,chefs:chefs.rows,ingredients:ingredients.rows,inventory:inventory.rows,history:history.rows};
}
export async function addMeal(pool,team,name) {
  if(typeof name!=='string'||!name.trim()||name.trim().length>150)throw new Error('Enter a meal name.');
  return (await pool.query(`INSERT INTO meal_menu(team_id,name) VALUES($1,$2)
    ON CONFLICT(team_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING *`,[team,name.trim()])).rows[0];
}
export function validateProduction(input) {
  const {mealId,chefId,servings,requestId,lines}=input;
  if(!mealId||!chefId||!requestId||!Number.isSafeInteger(servings)||servings<1||
    !Array.isArray(lines)||lines.length<1||lines.length>30)throw new Error('Select a meal, chef, servings and 1 to 30 ingredients.');
  const notes=String(input.notes||'').trim();
  if(notes.length>1000)throw new Error('Notes must be 1,000 characters or fewer.');
  const keys=new Set();
  for(const l of lines){
    const key=l.kind+':'+l.id;
    if(!['ingredient','inventory'].includes(l.kind)||!l.id||keys.has(key)||
      !Number.isFinite(Number(l.quantity))||Number(l.quantity)<=0||!stockUnits.includes(l.unit))
      throw new Error('Use unique stock items with positive quantities and supported units.');
    if((l.notes!=null&&typeof l.notes!=='string')||String(l.notes||'').trim().length>1000)
      throw new Error('Item notes must be 1,000 characters or fewer.');
    keys.add(key);
  }
  return notes;
}
export async function recordMealProduction(pool,team,actor,input) {
  const {mealId,chefId,servings,requestId,lines,productionId}=input;
  const notes=validateProduction(input);
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    const meal=(await db.query('SELECT * FROM meal_menu WHERE id=$1 AND team_id=$2',[mealId,team])).rows[0];
    const chef=(await db.query("SELECT id,full_name FROM users WHERE id=$1 AND team_id=$2 AND role='chef' AND is_active=TRUE",[chefId,team])).rows[0];
    if(!meal||!chef)throw new Error('Select an existing meal and chef.');
    const snapshot={meal:meal.name,chef:chef.full_name,lines,notes};
    let inserted,appendToExisting=Boolean(productionId),existingLines=[];
    if(appendToExisting){
      const priorCreate=(await db.query('SELECT id FROM food_production_records WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
      if(priorCreate){if(priorCreate.id!==productionId)throw new Error('This usage reference was already used.');
        const prior=(await db.query('SELECT * FROM food_production_records WHERE id=$1 AND team_id=$2',[productionId,team])).rows[0];
        await db.query('COMMIT');return prior;}
      const priorUpdate=(await db.query('SELECT production_id FROM food_production_updates WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
      if(priorUpdate){if(priorUpdate.production_id!==productionId)throw new Error('This usage reference was already used.');
        const prior=(await db.query('SELECT * FROM food_production_records WHERE id=$1 AND team_id=$2',[productionId,team])).rows[0];
        await db.query('COMMIT');return prior;}
      inserted=(await db.query(`SELECT * FROM food_production_records WHERE id=$1 AND team_id=$2
        AND (produced_at AT TIME ZONE 'Africa/Lagos')::date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date FOR UPDATE`,[productionId,team])).rows[0];
      if(!inserted)throw new Error('Only a meal produced today can receive more items.');
      if(inserted.meal_id!==mealId||inserted.chef_id!==chefId||Number(inserted.servings)!==servings)
        throw new Error('Use the meal, chef and servings already recorded for this production.');
      existingLines=Array.isArray(inserted.consumption_snapshot)?inserted.consumption_snapshot:[];
      const update=(await db.query(`INSERT INTO food_production_updates(team_id,production_id,request_id,recorded_by)
        VALUES($1,$2,$3,$4) ON CONFLICT(team_id,request_id) DO NOTHING RETURNING id`,[team,productionId,requestId,actor])).rows[0];
      if(!update){
        const prior=(await db.query('SELECT production_id FROM food_production_updates WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
        if(prior?.production_id!==productionId)throw new Error('This usage reference was already used.');
        await db.query('COMMIT');return inserted;
      }
    }else{
      inserted=(await db.query(`INSERT INTO food_production_records
        (team_id,meal_id,chef_id,request_id,servings,recipe_snapshot,consumption_snapshot,recorded_by,notes)
        VALUES($1,$2,$3,$4,$5,$6::jsonb,'[]'::jsonb,$7,$8)
        ON CONFLICT(team_id,request_id) DO NOTHING RETURNING *`,
        [team,mealId,chefId,requestId,servings,JSON.stringify(snapshot),actor,notes])).rows[0];
      if(!inserted){
        const prior=(await db.query('SELECT * FROM food_production_records WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
        if(prior.meal_id!==mealId||prior.chef_id!==chefId||prior.servings!==servings||
          JSON.stringify(prior.recipe_snapshot.lines.map(l=>[l.kind,l.id,Number(l.quantity),l.unit,String(l.notes||'').trim()]))!==
          JSON.stringify(lines.map(l=>[l.kind,l.id,Number(l.quantity),l.unit,String(l.notes||'').trim()]))||prior.notes!==notes)
          throw new Error('This production reference was already used.');
        await db.query('COMMIT');return prior;
      }
    }
    const existingKey=line=>`${line.kind}:${line.id}:${line.unit}`;
    if(new Set(existingLines.map(existingKey)).size+lines.filter(line=>!existingLines.some(existing=>existingKey(existing)===existingKey(line))).length>30)
      throw new Error('A meal can include up to 30 different items.');
    const consumed=[];
    for(const l of [...lines].sort((a,b)=>(a.kind+a.id).localeCompare(b.kind+b.id))){
      const table=l.kind==='ingredient'?'ingredient_catalog':'inventory_items';
      const item=(await db.query('SELECT * FROM '+table+' WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE',[l.id,team])).rows[0];
      if(!item||item.physically_unavailable)throw new Error('Stock item is unavailable.');
      const ingredient=l.kind==='ingredient';
      if(ingredient&&input.expectedDailyUsed!=null){
        const current=Number((await db.query(`SELECT COALESCE(SUM(quantity_used),0) AS used FROM kitchen_ingredient_usage
          WHERE ingredient_id=$1 AND usage_date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date
          AND unit_used=$2 AND spoilage_id IS NULL`,[l.id,item.stock_unit])).rows[0].used);
        if(Math.abs(current-Number(input.expectedDailyUsed))>0.000001)
          throw new Error('Today’s usage changed. Refresh before saving.');
      }
      const unit=ingredient?item.stock_unit:
        (l.stockUnit===item.count_unit&&Number(item.count_quantity)>0?item.count_unit:item.unit);
      const count=!ingredient&&unit===item.count_unit&&Number(item.count_quantity)>0;
      const quantity=convertMeasure(l.quantity,l.unit,unit);
      const factor=u=>u==='kg'||u==='litres'?1000:1;
      const exact=Number(l.quantity)*factor(l.unit)/factor(unit);
      if(Math.abs(exact-quantity)>0.00000001)
        throw new Error('Quantity needs more precision than the stock unit supports.');
      const before=Number(ingredient?item.stock_quantity:count?item.count_quantity:item.quantity);
      const after=Math.round((before-quantity)*1000)/1000;
      if(quantity<=0||after<0||(count&&!Number.isInteger(quantity)))
        throw new Error('Insufficient or invalid quantity for '+(item.name||item.item_name));
      let movement;
      if(ingredient){
        const usage=(await db.query(`INSERT INTO kitchen_ingredient_usage
          (ingredient_id,quantity_used,unit_used,recorded_by,request_id)
          VALUES($1,$2,$3,$4,$5) RETURNING id`,[l.id,quantity,unit,chefId,randomUUID()])).rows[0];
        await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[l.id,after]);
        movement=(await db.query(`INSERT INTO ingredient_stock_movements
          (ingredient_id,action,previous_quantity,new_quantity,unit,actor_id,reason,usage_id)
          VALUES($1,'deduction',$2,$3,$4,$5,$6,$7) RETURNING id`,
          [l.id,before,after,unit,chefId,'Meal production '+inserted.id,usage.id])).rows[0].id;
      }else{
        await db.query('UPDATE inventory_items SET '+(count?'count_quantity':'quantity')+'=$2,updated_at=NOW() WHERE id=$1',[l.id,after]);
        movement=(await db.query(`INSERT INTO inventory_transactions
          (item_id,performed_by,transaction_type,quantity,count_quantity,balance_before,balance_after,
           count_balance_before,count_balance_after,notes,weight_unit_snapshot,count_unit_snapshot)
          VALUES($1,$2,'stock_withdrawn',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [l.id,chefId,count?0:quantity,count?quantity:0,count?item.quantity:before,count?item.quantity:after,
           count?before:item.count_quantity,count?after:item.count_quantity,'Meal production '+inserted.id,item.unit,item.count_unit])).rows[0].id;
      }
      consumed.push({kind:l.kind,id:l.id,name:item.name||item.item_name,category:item.category||'Ingredient',
        quantity,unit,remaining:after,movementId:movement,notes:[String(l.notes||'').trim(),appendToExisting?notes:''].filter(Boolean).join('\n')});
    }
    let finalLines=consumed;
    if(appendToExisting){
      const byKey=new Map(existingLines.map(line=>[existingKey(line),line]));
      for(const line of consumed){const key=existingKey(line),prior=byKey.get(key);
        byKey.set(key,prior?{...line,quantity:Math.round((Number(prior.quantity)+Number(line.quantity))*1000)/1000,
          notes:[...new Set([prior.notes,line.notes].filter(Boolean))].join('\n'),
          movementIds:[...(prior.movementIds||[prior.movementId].filter(Boolean)),line.movementId].filter(Boolean)}:line);}
      finalLines=[...byKey.values()];
    }
    await db.query('UPDATE food_production_records SET consumption_snapshot=$2::jsonb WHERE id=$1',[inserted.id,JSON.stringify(finalLines)]);
    await db.query('COMMIT');return {...inserted,consumption_snapshot:finalLines};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

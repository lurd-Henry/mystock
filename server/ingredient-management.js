import { randomUUID } from 'node:crypto';
import { resupplySummary } from './bad-stock-resupply.js';
import { measurement } from './stock-reconciliation.js';
import { purchaseMatches, lockStockDestination } from './purchase-matching.js';

export const stockUnits=['kg','g','litres','ml','pieces','pack','crate','carton','bag','bottle','box','tray','set','pair'];
const clean=value=>typeof value==='string'?value.trim():'';
export function stockMeasure(quantity,unit,allowZero=false) {
  const n=quantity==null||quantity===''?NaN:Number(quantity), u=clean(unit);
  if(!Number.isFinite(n)||(allowZero?n<0:n<=0)||n>=1e9||Math.abs(n*1000-Math.round(n*1000))>0.0001||!stockUnits.includes(u))
    throw new Error('Enter a positive quantity and select a supported unit.');
  if(['pieces','pack','crate','carton','bag','bottle','box','tray','set','pair'].includes(u)&&!Number.isInteger(n))
    throw new Error('Count units require a whole quantity.');
  return {quantity:n,unit:u};
}
async function transaction(pool,work) {
  const db=await pool.connect();
  try{await db.query('BEGIN');const result=await work(db);await db.query('COMMIT');return result;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
async function ingredient(db,team,id) {
  const row=(await db.query('SELECT * FROM ingredient_catalog WHERE id=$1 AND team_id=$2 FOR UPDATE',[id,team])).rows[0];
  if(!row||row.archived_at)throw new Error('Ingredient is no longer active.');
  return row;
}
async function movement(db,id,action,before,after,unit,actor,reason=null,usage=null) {
  return (await db.query(`INSERT INTO ingredient_stock_movements(ingredient_id,action,previous_quantity,new_quantity,unit,actor_id,reason,usage_id,created_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()) RETURNING id`,[id,action,before,after,unit,actor,reason,usage])).rows[0];
}
// Uses the caller's transaction so the receipt and purchase commit together.
export async function receivePurchasedIngredient(db,team,actor,{id,name,quantity,unit}) {
  let row=id?await ingredient(db,team,id):null;
  const established=!!row?.stock_unit;
  const target=row?.stock_unit||unit;
  const [from,ff]=measurement(unit),[to,tf]=measurement(target);
  if(from!==to)throw new Error('Use the existing ingredient unit: '+target+'.');
  const converted=Math.round(quantity*ff/tf*1000)/1000;
  stockMeasure(converted,target);
  if(!row){
    row=(await db.query(`INSERT INTO ingredient_catalog(team_id,source_key,name,stock_quantity,stock_unit)
      VALUES($1,$2,$3,0,$4) RETURNING *`,[team,'manual:'+randomUUID(),name,target])).rows[0];
  }
  const before=Number(row.stock_quantity||0),after=Math.round((before+converted)*1000)/1000;
  if(after>=1e9)throw new Error('The resulting stock quantity is too large.');
  await db.query('UPDATE ingredient_catalog SET stock_quantity=$2,stock_unit=$3 WHERE id=$1',[row.id,after,target]);
  const move=await movement(db,row.id,established?'restock':'opening',before,after,target,actor,'Daily purchase');
  return {id:row.id,movementId:move.id};
}
export async function addIngredient(pool,team,actor,{name,quantity,unit,ingredientId,createNew=false,matchId=null}) {
  const title=clean(name), measure=stockMeasure(quantity,unit,true);
  if(!title||title.length>150)throw new Error('Enter an ingredient name of up to 150 characters.');
  return transaction(pool,async db=>{
    if(ingredientId){
      const row=await ingredient(db,team,ingredientId);
      if(row.stock_unit)throw new Error('Opening stock has already been set.');
      await db.query('UPDATE ingredient_catalog SET stock_quantity=$2,stock_unit=$3 WHERE id=$1',[row.id,measure.quantity,measure.unit]);
      await movement(db,row.id,'opening',0,measure.quantity,measure.unit,actor,'Opening stock');
      return {id:row.id};
    }
    await lockStockDestination(db,team,'kitchen_ingredients');
    const match=await purchaseMatches(db,team,'kitchen_ingredients',title);
    if(match.type==='multiple')throw new Error('Review duplicate ingredient records before adding stock.');
    if(match.type==='suggested'&&!createNew&&!matchId)
      throw new Error('Possible existing ingredient: '+match.matches[0].name+'. Select it or confirm a different product.');
    const chosen=matchId?match.matches.find(r=>r.id===matchId):
      ['exact','normalized'].includes(match.type)?match.matches[0]:null;
    if(matchId&&!chosen)throw new Error('The selected ingredient has changed.');
    const duplicate=chosen?await ingredient(db,team,chosen.id):null;
    if(duplicate){
      if(duplicate.stock_unit&&duplicate.stock_unit!==measure.unit)throw new Error('Use the existing ingredient unit: '+duplicate.stock_unit+'.');
      const before=Number(duplicate.stock_quantity), after=Math.round((before+measure.quantity)*1000)/1000;
      if(after>=1e9)throw new Error('The resulting stock quantity is too large.');
      await db.query('UPDATE ingredient_catalog SET stock_quantity=$2,stock_unit=$3 WHERE id=$1',[duplicate.id,after,measure.unit]);
      await movement(db,duplicate.id,duplicate.stock_unit?'restock':'opening',before,after,measure.unit,actor,'Stock added to existing ingredient');
      return {id:duplicate.id,merged:true};
    }
    const row=(await db.query(`INSERT INTO ingredient_catalog(team_id,source_key,name,stock_quantity,stock_unit)
      VALUES($1,$2,$3,$4,$5) RETURNING id`,[team,'manual:'+randomUUID(),title,measure.quantity,measure.unit])).rows[0];
    await movement(db,row.id,'opening',0,measure.quantity,measure.unit,actor,'Opening stock');
    return row;
  });
}
export async function archiveIngredient(pool,team,actor,id,reason) {
  return transaction(pool,async db=>{
    const row=await ingredient(db,team,id);
    if((await db.query("SELECT id FROM bad_stock_records WHERE ingredient_id=$1 AND status='pending' LIMIT 1",[id])).rows.length)
      throw new Error('Process pending spoilage before removing this ingredient.');
    await db.query('UPDATE ingredient_catalog SET archived_at=NOW() WHERE id=$1',[id]);
    await movement(db,id,'archive',row.stock_quantity,row.stock_quantity,row.stock_unit,actor,clean(reason).slice(0,1000)||null);
    return {ok:true};
  });
}
export async function restockIngredient(pool,team,actor,id,input={}) {
  const measure=stockMeasure(input.quantity,input.unit);
  return transaction(pool,async db=>{
    const row=await ingredient(db,team,id);
    if(row.stock_unit!==measure.unit)throw new Error('Keep the existing ingredient unit.');
    const before=Number(row.stock_quantity);
    if(input.expectedQuantity==null||Number(input.expectedQuantity)!==before)
      throw new Error('Stock changed. Refresh before restocking.');
    const after=Math.round((before+measure.quantity)*1000)/1000;
    if(after>=1e9)throw new Error('The resulting stock quantity is too large.');
    await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[id,after]);
    await movement(db,id,'restock',before,after,measure.unit,actor,'Supervisor restock');
    return {quantity:after,unit:measure.unit};
  });
}
export async function deduct(db,team,actor,id,measure,requestId,spoilageId=null,usageDate=null) {
  const row=await ingredient(db,team,id);
  if(requestId){
    const prior=(await db.query('SELECT id,ingredient_id FROM kitchen_ingredient_usage WHERE request_id=$1',[requestId])).rows[0];
    if(prior){if(prior.ingredient_id!==id)throw new Error('This entry reference was already used.');return prior;}
  }
  if(!row.stock_unit||row.stock_unit!==measure.unit)throw new Error("Use the ingredient's configured stock unit.");
  const before=Number(row.stock_quantity), after=Math.round((before-measure.quantity)*1000)/1000;
  if(after<0)throw new Error('The deduction exceeds available ingredient stock.');
  const weight=measure.unit==='kg'?measure.quantity:null;
  const count=measure.unit==='pieces'?measure.quantity:null;
  const usage=(await db.query(`INSERT INTO kitchen_ingredient_usage(ingredient_id,weight_kg,item_count,count_unit,
      recorded_by,quantity_used,unit_used,request_id,spoilage_id,usage_date)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE($10::date,(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date)) RETURNING id,ingredient_id`,
    [id,weight,count,count?'pieces':null,actor,measure.quantity,measure.unit,requestId,spoilageId,usageDate])).rows[0];
  await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[id,after]);
  await movement(db,id,spoilageId?'spoilage':'deduction',before,after,measure.unit,actor,null,usage.id);
  return usage;
}
export async function deductIngredient(pool,team,actor,id,input={}) {
  const measure=stockMeasure(input.quantity,input.unit);
  if(!input.requestId)throw new Error('An entry reference is required.');
  return transaction(pool,db=>deduct(db,team,actor,id,measure,input.requestId));
}

// Reconstruct each day's closing stock from the movement ledger. Today's
// balance comes directly from the live catalogue.
export async function readIngredientDays(pool,team,start,end) {
  const {rows}=await pool.query(`WITH dates AS (
      SELECT d::date AS day FROM generate_series($2::date,$3::date,interval '1 day') d
    ), balances AS (
      SELECT i.id AS original_id,COALESCE(i.merged_into_id,i.id) AS ingredient_id,
        COALESCE(si.display_name,c.name,i.name) AS item_name,i.stock_unit AS unit,d.day,
        CASE WHEN d.day=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date
          THEN i.stock_quantity ELSE COALESCE(m.new_quantity,0) END AS remaining,
        COALESCE(u.used,0) AS used
      FROM ingredient_catalog i CROSS JOIN dates d LEFT JOIN ingredient_catalog c ON c.id=i.merged_into_id
      LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
      LEFT JOIN LATERAL (
        SELECT new_quantity FROM ingredient_stock_movements
        WHERE ingredient_id=i.id AND created_at < ((d.day+1)::timestamp AT TIME ZONE 'Africa/Lagos')
        ORDER BY created_at DESC,id DESC LIMIT 1
      ) m ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(quantity_used) AS used FROM kitchen_ingredient_usage
        WHERE ingredient_id=i.id AND usage_date=d.day AND unit_used=i.stock_unit AND spoilage_id IS NULL
      ) u ON TRUE
      WHERE i.team_id=$1 AND (i.archived_at IS NULL OR
        (i.merged_into_id IS NOT NULL AND d.day < (i.merged_at AT TIME ZONE 'Africa/Lagos')::date)) AND i.stock_unit IS NOT NULL
    )
    SELECT b.ingredient_id,item_name,unit,to_char(day,'YYYY-MM-DD') AS usage_date,
      remaining,used,LEAST(COALESCE(p.portion,remaining+used),remaining+used) AS portion
    FROM balances b LEFT JOIN ingredient_daily_portions p ON p.ingredient_id=b.original_id AND p.usage_date=b.day
    WHERE remaining>0 OR used>0 ORDER BY day,lower(item_name),b.ingredient_id`,[team,start,end]);
  const grouped=new Map();
  for(const row of rows){
    const key=[row.ingredient_id,row.usage_date,row.unit].join(':');
    const prior=grouped.get(key);
    if(prior){for(const field of ['remaining','used','portion'])prior[field]=Math.round((Number(prior[field])+Number(row[field]))*1000)/1000;}
    else grouped.set(key,{...row});
  }
  return [...grouped.values()];
}

// The daily total is cumulative. Only the increase creates a stock movement.
export async function setIngredientDailyUsage(pool,team,actor,id,input={}) {
  const used=stockMeasure(input.used,input.unit,true).quantity;
  const requestedPortion=input.portion==null?null:stockMeasure(input.portion,input.unit,true).quantity;
  if(!input.requestId)throw new Error('An entry reference is required.');
  return transaction(pool,async db=>{
    const row=await ingredient(db,team,id);
    const today=(await db.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS today")).rows[0].today;
    if(input.date!==today)throw new Error('Only today’s usage can be edited.');
    const prior=(await db.query('SELECT id,ingredient_id FROM kitchen_ingredient_usage WHERE request_id=$1',[input.requestId])).rows[0];
    if(prior){if(prior.ingredient_id!==id)throw new Error('This entry reference was already used.');return {ok:true};}
    if(!row.stock_unit||row.stock_unit!==input.unit)throw new Error("Use the ingredient's configured stock unit.");
    const current=Number((await db.query(`SELECT COALESCE(SUM(quantity_used),0) AS used FROM kitchen_ingredient_usage
      WHERE ingredient_id=$1 AND usage_date=$2::date AND spoilage_id IS NULL AND unit_used=$3`,
      [id,today,row.stock_unit])).rows[0].used);
    if(!Number.isFinite(Number(input.expectedUsed))||Math.abs(current-Number(input.expectedUsed))>0.000001)
      throw new Error('Today’s usage changed. Refresh before saving.');
    const delta=Math.round((used-current)*1000)/1000;
    if(delta<0)throw new Error('Recorded usage cannot be reduced here.');
    if(delta>Number(row.stock_quantity))throw new Error('Usage exceeds available ingredient stock.');
    if(requestedPortion!==null){
      const available=Math.round((Number(row.stock_quantity)+current)*1000)/1000;
      if(requestedPortion<used||requestedPortion>available)throw new Error('Portion must cover usage and fit available stock.');
      await db.query(`INSERT INTO ingredient_daily_portions(ingredient_id,usage_date,portion,updated_by)
        VALUES($1,$2,$3,$4) ON CONFLICT(ingredient_id,usage_date) DO UPDATE
        SET portion=EXCLUDED.portion,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,[id,today,requestedPortion,actor]);
    }
    if(delta>0)await deduct(db,team,actor,id,{quantity:delta,unit:row.stock_unit},input.requestId,null,today);
    return {ok:true};
  });
}
export async function recordBadStock(pool,team,actor,input={}) {
  const measure=stockMeasure(input.quantity,input.unit), reason=clean(input.reason);
  const required=input.resupplyRequired===true, returned=input.returnedQuantity==null||input.returnedQuantity===''?null:Number(input.returnedQuantity);
  const actual=input.supplierReturnedQuantity===undefined?returned:
    input.supplierReturnedQuantity==null||input.supplierReturnedQuantity===''?null:Number(input.supplierReturnedQuantity);
  if(actual!=null&&(!Number.isFinite(actual)||actual<0||actual>measure.quantity||Math.abs(actual*1000-Math.round(actual*1000))>0.0001))
    throw new Error('Supplier-returned quantity must be between zero and the original quantity.');
  const supplier=clean(input.supplierReference);
  if(returned!=null&&(!required||!Number.isFinite(returned)||returned<=0||returned>measure.quantity||Math.abs(returned*1000-Math.round(returned*1000))>0.0001)||supplier.length>250)
    throw new Error('Check the returned quantity and supplier reference.');
  if(!input.requestId||reason.length>1000)throw new Error('Enter a valid reference and a reason of up to 1,000 characters.');
  return transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[team+':spoilage:'+input.requestId]);
    const prior=(await db.query('SELECT * FROM bad_stock_records WHERE team_id=$1 AND request_id=$2',[team,input.requestId])).rows[0];
    if(prior)return prior;
    let name=clean(input.name), id=null, status='recorded';
    if(input.ingredientId){
      const row=await ingredient(db,team,input.ingredientId);
      if(row.stock_unit!==measure.unit||measure.quantity>Number(row.stock_quantity))
        throw new Error("Choose the ingredient's unit and a quantity within available stock.");
      name=row.name;id=row.id;status='pending';
    } else if(name) {
      const match=(await db.query('SELECT id FROM ingredient_catalog WHERE team_id=$1 AND lower(trim(name))=lower($2) AND archived_at IS NULL LIMIT 1',[team,name])).rows[0];
      if(match)throw new Error('Select this item as an ingredient so the chef can process its deduction.');
    }
    if(!name||name.length>150)throw new Error('Enter an item name of up to 150 characters.');
    return (await db.query(`INSERT INTO bad_stock_records(team_id,ingredient_id,item_name,quantity,unit,reason,status,recorded_by,request_id,
      resupply_required,returned_quantity,supplier_reference,supplier_returned_quantity) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [team,id,name,measure.quantity,measure.unit,reason||null,status,actor,input.requestId,required,returned,supplier||null,actual])).rows[0];
  });
}
export async function processBadStock(pool,team,actor,id) {
  return transaction(pool,async db=>{
    const record=(await db.query('SELECT * FROM bad_stock_records WHERE id=$1 AND team_id=$2 FOR UPDATE',[id,team])).rows[0];
    if(!record||!record.ingredient_id)throw new Error('Pending ingredient spoilage was not found.');
    if(record.status==='processed')return {ok:true};
    if(record.status!=='pending')throw new Error('This record is not pending.');
    const measure=stockMeasure(record.quantity,record.unit);
    await deduct(db,team,actor,record.ingredient_id,measure,null,record.id);
    await db.query("UPDATE bad_stock_records SET status='processed',processed_at=NOW(),processed_by=$2 WHERE id=$1",[id,actor]);
    return {ok:true};
  });
}
export async function listBadStock(pool,team,pending=false) {
  const {rows}=await pool.query(`SELECT b.*,COALESCE(si.display_name,sg.display_name,ci.item_name,cg.name,b.item_name) AS item_name,
    u.full_name AS recorded_by_name,COALESCE(r.total,0) AS replacement_total FROM bad_stock_records b
    LEFT JOIN inventory_items i ON b.source_type='inventory' AND i.id=b.source_id
    LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
    LEFT JOIN ingredient_catalog g ON g.id=b.ingredient_id LEFT JOIN ingredient_catalog cg ON cg.id=g.merged_into_id
    LEFT JOIN stock_identities si ON si.id=i.stock_identity_id LEFT JOIN stock_identities sg ON sg.id=g.stock_identity_id
    LEFT JOIN LATERAL (SELECT SUM(quantity) AS total FROM bad_stock_resupplies WHERE bad_stock_id=b.id AND reversed_at IS NULL) r ON TRUE
    JOIN users u ON u.id=b.recorded_by WHERE b.team_id=$1 AND ($2::boolean=FALSE OR b.status='pending')
    ORDER BY b.recorded_at DESC`,[team,pending]);
  return rows.map(r=>({...r,...resupplySummary(r,r.replacement_total)}));
}
export async function adjustKitchenSupply(pool,team,actor,id,{quantity,unit,reason,archive=false}) {
  const note=clean(reason);
  if(note.length>1000)throw new Error('Reason must be at most 1,000 characters.');
  return transaction(pool,async db=>{
    const row=(await db.query('SELECT * FROM kitchen_supply_register WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE',[id,team])).rows[0];
    if(!row)throw new Error('Supply is no longer active.');
    let next=row.available_quantity, nextUnit=row.stock_unit;
    if(!archive){
      const n=quantity==null||quantity===''?NaN:Number(quantity);
      if(!Number.isFinite(n)||n<0||n>=1e9||Math.abs(n*1000-Math.round(n*1000))>0.0001||!stockUnits.includes(unit))
        throw new Error('Enter a non-negative quantity and supported unit.');
      if(nextUnit&&nextUnit!==unit)throw new Error('Keep the existing unit when adjusting this supply.');
      if(['pieces','pack','crate','carton','bag','bottle','box','tray','set','pair'].includes(unit)&&!Number.isInteger(n))
        throw new Error('Count units require a whole quantity.');
      next=n;nextUnit=unit;
      await db.query('UPDATE kitchen_supply_register SET available_quantity=$2,stock_unit=$3 WHERE id=$1',[id,next,nextUnit]);
    }else await db.query('UPDATE kitchen_supply_register SET archived_at=NOW() WHERE id=$1',[id]);
    await db.query(`INSERT INTO kitchen_supply_adjustments(supply_id,action,previous_quantity,new_quantity,unit,reason,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,archive?'archive':'adjust',row.available_quantity,next,nextUnit,note||null,actor]);
    return {ok:true};
  });
}

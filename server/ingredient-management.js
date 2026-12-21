import { randomUUID } from 'node:crypto';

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
  await db.query(`INSERT INTO ingredient_stock_movements(ingredient_id,action,previous_quantity,new_quantity,unit,actor_id,reason,usage_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,action,before,after,unit,actor,reason,usage]);
}
export async function addIngredient(pool,team,actor,{name,quantity,unit,ingredientId}) {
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
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[team+':ingredient:'+title.toLowerCase()]);
    const duplicate=(await db.query('SELECT id FROM ingredient_catalog WHERE team_id=$1 AND lower(trim(name))=lower($2) AND archived_at IS NULL',[team,title])).rows[0];
    if(duplicate)throw new Error('An active ingredient with this name already exists. Set its opening stock if needed.');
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
async function deduct(db,team,actor,id,measure,requestId,spoilageId=null) {
  const row=await ingredient(db,team,id);
  if(requestId){
    const prior=(await db.query('SELECT id,ingredient_id FROM kitchen_ingredient_usage WHERE request_id=$1',[requestId])).rows[0];
    if(prior){if(prior.ingredient_id!==id)throw new Error('This entry reference was already used.');return prior;}
  }
  if(!row.stock_unit||row.stock_unit!==measure.unit)throw new Error('Use the ingredient’s configured stock unit.');
  const before=Number(row.stock_quantity), after=Math.round((before-measure.quantity)*1000)/1000;
  if(after<0)throw new Error('The deduction exceeds available ingredient stock.');
  const weight=measure.unit==='kg'?measure.quantity:null;
  const count=measure.unit==='pieces'?measure.quantity:null;
  const usage=(await db.query(`INSERT INTO kitchen_ingredient_usage(ingredient_id,weight_kg,item_count,count_unit,
      recorded_by,quantity_used,unit_used,request_id,spoilage_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,ingredient_id`,
    [id,weight,count,count?'pieces':null,actor,measure.quantity,measure.unit,requestId,spoilageId])).rows[0];
  await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[id,after]);
  await movement(db,id,spoilageId?'spoilage':'deduction',before,after,measure.unit,actor,null,usage.id);
  return usage;
}
export async function deductIngredient(pool,team,actor,id,input={}) {
  const measure=stockMeasure(input.quantity,input.unit);
  if(!input.requestId)throw new Error('An entry reference is required.');
  return transaction(pool,db=>deduct(db,team,actor,id,measure,input.requestId));
}
export async function recordBadStock(pool,team,actor,input={}) {
  const measure=stockMeasure(input.quantity,input.unit), reason=clean(input.reason);
  if(!input.requestId||reason.length>1000)throw new Error('Enter a valid reference and a reason of up to 1,000 characters.');
  return transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[team+':spoilage:'+input.requestId]);
    const prior=(await db.query('SELECT * FROM bad_stock_records WHERE team_id=$1 AND request_id=$2',[team,input.requestId])).rows[0];
    if(prior)return prior;
    let name=clean(input.name), id=null, status='recorded';
    if(input.ingredientId){
      const row=await ingredient(db,team,input.ingredientId);
      if(row.stock_unit!==measure.unit||measure.quantity>Number(row.stock_quantity))
        throw new Error('Choose the ingredient’s unit and a quantity within available stock.');
      name=row.name;id=row.id;status='pending';
    } else if(name) {
      const match=(await db.query('SELECT id FROM ingredient_catalog WHERE team_id=$1 AND lower(trim(name))=lower($2) AND archived_at IS NULL LIMIT 1',[team,name])).rows[0];
      if(match)throw new Error('Select this item as an ingredient so the chef can process its deduction.');
    }
    if(!name||name.length>150)throw new Error('Enter an item name of up to 150 characters.');
    return (await db.query(`INSERT INTO bad_stock_records(team_id,ingredient_id,item_name,quantity,unit,reason,status,recorded_by,request_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[team,id,name,measure.quantity,measure.unit,reason||null,status,actor,input.requestId])).rows[0];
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
  const {rows}=await pool.query(`SELECT b.*,u.full_name AS recorded_by_name FROM bad_stock_records b
    JOIN users u ON u.id=b.recorded_by WHERE b.team_id=$1 AND ($2::boolean=FALSE OR b.status='pending')
    ORDER BY b.recorded_at DESC LIMIT 500`,[team,pending]);
  return rows;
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

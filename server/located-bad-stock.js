import { deduct, stockMeasure } from './ingredient-management.js';
import { readKitchenDays } from './kitchen-ledger.js';
import { lagosClock } from './operational-reports.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const countUnits=new Set(['pieces','piece','pack','crate','carton','bag','bottle','box','tray','basket','set','pair']);
export function sourceQuantity(value,unit,available){
  const n=Number(value);
  if(value==null||value===''||!unit||!Number.isFinite(n)||n<=0||n>=1e9||
    Math.abs(n*1000-Math.round(n*1000))>0.0001||(countUnits.has(unit.toLowerCase())&&!Number.isInteger(n)))
    throw new Error('Enter a positive quantity in the selected stock unit.');
  if(!Number.isFinite(Number(available))||n>Number(available))
    throw new Error('The bad-stock quantity exceeds the available stock at this location.');
  return n;
}
export async function badStockSources(pool,team){
  const today=lagosClock().date;
  const {days}=await readKitchenDays(pool,team,today,today);
  const inventory=(await pool.query(`SELECT id,item_name,unit,quantity,count_unit,count_quantity,storage_location
    FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL AND NOT physically_unavailable`,[team])).rows;
  const ingredients=(await pool.query(`SELECT id,name,stock_quantity,stock_unit FROM ingredient_catalog
    WHERE team_id=$1 AND archived_at IS NULL`,[team])).rows;
  const supplies=(await pool.query(`SELECT id,name,available_quantity,stock_unit FROM kitchen_supply_register
    WHERE team_id=$1 AND archived_at IS NULL`,[team])).rows;
  const measures=(pairs)=>pairs.filter(([unit,q])=>unit&&Number(q)>0).map(([unit,q])=>({unit,quantity:Number(q)}));
  return [
    ...inventory.map(r=>({id:r.id,type:'inventory',name:r.item_name,location:'Main Inventory'+(r.storage_location?' · '+r.storage_location:''),
      measures:measures([[r.unit,r.quantity],[r.count_unit,r.count_quantity]])})),
    ...days.map(r=>({id:r.id,type:'kitchen_batch',name:r.item_name,location:'Kitchen Portal · transferred',
      measures:measures([[r.portion_basis==='count'?r.count_unit:r.weight_unit,r.remaining]])})),
    ...ingredients.map(r=>({id:r.id,type:'ingredient',name:r.name,location:'Kitchen Ingredients',measures:measures([[r.stock_unit,r.stock_quantity]])})),
    ...supplies.map(r=>({id:r.id,type:'kitchen_supply',name:r.name,location:'Kitchen Supplies',measures:measures([[r.stock_unit,r.available_quantity]])}))
  ].filter(r=>r.measures.length).sort((a,b)=>a.name.localeCompare(b.name)||a.location.localeCompare(b.location));
}
export async function recordLocatedBadStock(pool,team,actor,input={}){
  const {sourceType,sourceId,unit,requestId}=input;
  if(!['inventory','kitchen_batch','ingredient','kitchen_supply'].includes(sourceType)||!uuid.test(sourceId||'')||!uuid.test(requestId||''))
    throw new Error('Select an available stock source and try again.');
  const reason=String(input.reason||'').trim(),supplier=String(input.supplierReference||'').trim();
  if(reason.length>1000||supplier.length>250)throw new Error('The reason or supplier reference is too long.');
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[team+':spoilage:'+requestId]);
    const prior=(await db.query('SELECT * FROM bad_stock_records WHERE team_id=$1 AND request_id=$2',[team,requestId])).rows[0];
    if(prior){
      if(prior.source_type!==sourceType||prior.source_id!==sourceId||prior.unit!==unit||Number(prior.quantity)!==Number(input.quantity))
        throw new Error('This submission reference was already used for a different entry.');
      await db.query('COMMIT');return prior;
    }
    let row,name,location,available,weight=false;
    if(sourceType==='inventory'){
      row=(await db.query('SELECT * FROM inventory_items WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE',[sourceId,team])).rows[0];
      if(!row||row.physically_unavailable)throw new Error('This inventory source is unavailable.');
      name=row.item_name;location='Main Inventory'+(row.storage_location?' · '+row.storage_location:'');
      if(unit===row.unit&&Number(row.quantity)>0){weight=true;available=row.quantity;}
      else if(unit===row.count_unit)available=row.count_quantity;
      else throw new Error('Choose a unit from the selected inventory source.');
    }else if(sourceType==='ingredient'){
      row=(await db.query('SELECT * FROM ingredient_catalog WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE',[sourceId,team])).rows[0];
      if(!row||unit!==row.stock_unit)throw new Error('This ingredient or unit is no longer available.');
      name=row.name;location='Kitchen Ingredients';available=row.stock_quantity;
    }else if(sourceType==='kitchen_supply'){
      row=(await db.query('SELECT * FROM kitchen_supply_register WHERE id=$1 AND team_id=$2 AND archived_at IS NULL FOR UPDATE',[sourceId,team])).rows[0];
      if(!row||unit!==row.stock_unit)throw new Error('This kitchen supply or unit is no longer available.');
      name=row.name;location='Kitchen Supplies';available=row.available_quantity;
    }else{
      await db.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE',[team]);
      row=(await db.query(`SELECT d.*,b.item_name,b.weight_unit,b.count_unit FROM kitchen_usage_days d
        JOIN kitchen_usage_batches b ON b.id=d.batch_id JOIN inventory_items i ON i.id=b.item_id
        WHERE d.id=$1 AND b.team_id=$2 AND (i.archived_at IS NULL OR i.merged_into_id IS NOT NULL)
        AND d.usage_date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date FOR UPDATE OF d`,[sourceId,team])).rows[0];
      if(!row||unit!==(row.portion_basis==='count'?row.count_unit:row.weight_unit))
        throw new Error('This kitchen batch or unit is no longer available. Reload the form.');
      name=row.item_name;location='Kitchen Portal · transferred';available=Number(row.opening_portions)+Number(row.prepared_portions)-Number(row.used_portions);
    }
    const quantity=sourceQuantity(input.quantity,unit,available);
    if((sourceType==='inventory'&&!weight||sourceType==='kitchen_batch'&&row.portion_basis==='count')&&!Number.isInteger(quantity))
      throw new Error('Count quantities must be whole numbers.');
    const optional=(v)=>v==null||v===''?null:Number(v);
    const required=input.resupplyRequired===true,returned=required?optional(input.returnedQuantity):null,actual=optional(input.supplierReturnedQuantity);
    if((returned!=null&&(!Number.isFinite(returned)||returned<=0||returned>quantity||Math.abs(returned*1000-Math.round(returned*1000))>0.0001))||
      (actual!=null&&(!Number.isFinite(actual)||actual<0||actual>quantity||Math.abs(actual*1000-Math.round(actual*1000))>0.0001)))
      throw new Error('Returned quantities must be within the original bad-stock quantity.');
    const record=(await db.query(`INSERT INTO bad_stock_records(team_id,ingredient_id,item_name,quantity,unit,reason,status,recorded_by,request_id,
      resupply_required,returned_quantity,supplier_reference,supplier_returned_quantity,source_type,source_id,source_location)
      VALUES($1,$2,$3,$4,$5,$6,'processed',$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [team,sourceType==='ingredient'?sourceId:null,name,quantity,unit,reason||null,actor,requestId,required,returned,supplier||null,actual,sourceType,sourceId,location])).rows[0];
    if(sourceType==='ingredient')await deduct(db,team,actor,sourceId,stockMeasure(quantity,unit),null,record.id);
    if(sourceType==='inventory'){
      const before=Number(row.quantity),countBefore=Number(row.count_quantity),after=before-(weight?quantity:0),countAfter=countBefore-(weight?0:quantity);
      await db.query('UPDATE inventory_items SET quantity=$2,count_quantity=$3,updated_at=NOW() WHERE id=$1',[sourceId,after,countAfter]);
      const tx=(await db.query(`INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,count_quantity,
        balance_before,balance_after,count_balance_before,count_balance_after,notes,weight_unit_snapshot,count_unit_snapshot,reference_id)
        VALUES($1,$2,'adjustment',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [sourceId,actor,weight?quantity:0,weight?0:quantity,before,after,countBefore,countAfter,'Bad stock',row.unit,row.count_unit,record.id])).rows[0];
      await db.query('UPDATE bad_stock_records SET inventory_transaction_id=$2 WHERE id=$1',[record.id,tx.id]);
    }
    if(sourceType==='kitchen_batch'){
      const next=Number(row.used_portions)+quantity;
      await db.query(`INSERT INTO kitchen_usage_history(day_id,changed_by,old_prepared,new_prepared,old_used,new_used,old_portion_basis,new_portion_basis)
        VALUES($1,$2,$3,$3,$4,$5,$6,$6)`,[sourceId,actor,row.prepared_portions,row.used_portions,next,row.portion_basis]);
      await db.query('UPDATE kitchen_usage_days SET used_portions=$2,version=version+1,updated_at=NOW() WHERE id=$1',[sourceId,next]);
      await db.query('UPDATE bad_stock_records SET kitchen_day_id=$2 WHERE id=$1',[record.id,sourceId]);
    }
    if(sourceType==='kitchen_supply'){
      const next=Number(row.available_quantity)-quantity;
      await db.query('UPDATE kitchen_supply_register SET available_quantity=$2 WHERE id=$1',[sourceId,next]);
      await db.query(`INSERT INTO kitchen_supply_adjustments(supply_id,action,previous_quantity,new_quantity,unit,reason,actor_id)
        VALUES($1,'adjust',$2,$3,$4,$5,$6)`,[sourceId,row.available_quantity,next,unit,'Bad stock '+record.id,actor]);
    }
    await db.query('UPDATE bad_stock_records SET processed_at=NOW(),processed_by=$2 WHERE id=$1',[record.id,actor]);
    await db.query('COMMIT');return record;
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

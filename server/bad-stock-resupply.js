import { canonicalName, measurement } from './stock-reconciliation.js';

export function resupplySummary(record,received=0){
  const target=record.resupply_required?Number(record.returned_quantity??record.quantity):0;
  const total=Math.round(Number(received)*1000)/1000;
  const outstanding=Math.max(0,Math.round((target-total)*1000)/1000);
  return {resupplied_quantity:total,outstanding_quantity:outstanding,resupply_status:!record.resupply_required?'Not required':
    outstanding===0?'Fully Resupplied':total>0?'Partially Resupplied':'Awaiting Resupply'};
}
export function replacementQuantity(record,value){
  const hasWeight=Number(value.weight)>0,hasCount=Number(value.count)>0,hasVolume=Number(value.volume)>0;
  if([hasWeight,hasCount,hasVolume].filter(Boolean).length!==1)throw new Error('Enter one replacement measure matching the bad-stock record.');
  const unit=hasWeight?'kg':hasVolume?'litres':value.unit;
  if(unit==='other')throw new Error('Choose a specific unit for a replacement.');
  const [from,factor]=measurement(unit),[to,targetFactor]=measurement(record.unit);
  if(!from||from!==to)throw new Error('The replacement unit must match the bad-stock unit.');
  const quantity=Math.round(Number(hasWeight?value.weight:hasVolume?value.volume:value.count)*factor/targetFactor*1000)/1000;
  if(quantity<=0)throw new Error('Enter a positive replacement quantity.');
  return quantity;
}
export async function badStockHistory(pool,team,id){
  const {rows}=await pool.query(`SELECT r.id,r.quantity,r.unit,r.created_at,r.reversed_at,r.reversal_reason,
    u.full_name AS recorded_by_name,c.full_name AS confirmed_by_name FROM bad_stock_resupplies r
    JOIN users u ON u.id=r.recorded_by JOIN users c ON c.id=r.confirmed_by
    WHERE r.team_id=$1 AND r.bad_stock_id=$2 ORDER BY r.created_at DESC`,[team,id]);
  return rows;
}
export async function lockResupply(db,team,id,value){
  const record=(await db.query('SELECT * FROM bad_stock_records WHERE id=$1 AND team_id=$2 FOR UPDATE',[id,team])).rows[0];
  if(!record||!record.resupply_required||record.status==='pending')throw new Error('Select a confirmed bad-stock record requiring resupply.');
  if(canonicalName(record.item_name)!==canonicalName(value.name))throw new Error('The supplied item must match the selected bad-stock record.');
  const received=(await db.query('SELECT COALESCE(SUM(quantity),0) AS total FROM bad_stock_resupplies WHERE bad_stock_id=$1 AND reversed_at IS NULL',[id])).rows[0].total;
  const summary=resupplySummary(record,received),quantity=replacementQuantity(record,value);
  if(quantity>summary.outstanding_quantity)throw new Error('Replacement exceeds the outstanding quantity. Record excess as an ordinary supply.');
  return {record,quantity};
}
export async function configureBadStock(pool,team,id,{required,returnedQuantity,supplierReference,supplierReturnedQuantity}){
  if(typeof required!=='boolean')throw new Error('Choose whether resupply is required.');
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    const row=(await db.query('SELECT * FROM bad_stock_records WHERE id=$1 AND team_id=$2 FOR UPDATE',[id,team])).rows[0];
    if(!row)throw new Error('Bad-stock record not found.');
    const actual=supplierReturnedQuantity===undefined?row.supplier_returned_quantity:
      supplierReturnedQuantity==null||supplierReturnedQuantity===''?null:Number(supplierReturnedQuantity);
    if(actual!=null&&(!Number.isFinite(Number(actual))||Number(actual)<0||Number(actual)>Number(row.quantity)||
      Math.abs(Number(actual)*1000-Math.round(Number(actual)*1000))>0.0001))throw new Error('Check the supplier-returned quantity.');
    const qty=returnedQuantity==null||returnedQuantity===''?null:Number(returnedQuantity);
    if(qty!=null&&(!Number.isFinite(qty)||qty<=0||qty>Number(row.quantity)||Math.abs(qty*1000-Math.round(qty*1000))>0.0001))throw new Error('Returned quantity must be within the original quantity.');
    const received=Number((await db.query('SELECT COALESCE(SUM(quantity),0) AS total FROM bad_stock_resupplies WHERE bad_stock_id=$1 AND reversed_at IS NULL',[id])).rows[0].total);
    if(received&&(!required||Number(qty??row.quantity)<received))throw new Error('Existing replacements exceed the proposed requirement.');
    const ref=String(supplierReference||'').trim();if(ref.length>250)throw new Error('Supplier reference is too long.');
    await db.query('UPDATE bad_stock_records SET resupply_required=$3,returned_quantity=$4,supplier_reference=$5,supplier_returned_quantity=$6 WHERE id=$1 AND team_id=$2',[id,team,required,qty,ref||null,actual]);
    await db.query('COMMIT');return {ok:true};
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

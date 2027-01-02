import { listReconciledStock } from './stock-reconciliation.js';

// Export current balances only. Historical transfers are never summed here.
export async function stockExport(pool,team,kind,{load=listReconciledStock}={}){
  if(!['inventory','ingredients'].includes(kind))throw new Error('Choose a valid stock register.');
  const groups=await load(pool,team,{includeAll:true});
  const table=kind==='inventory'?'inventory_items':'ingredient_catalog';
  const fields=kind==='inventory'?'id,item_name AS name,category,storage_location':'id,name,stock_unit,stock_quantity';
  const records=(await pool.query(`SELECT ${fields} FROM ${table} WHERE team_id=$1 AND archived_at IS NULL ORDER BY id`,[team])).rows;
  const byId=new Map(records.map(r=>[r.id,r])),covered=new Set(),result=[];
  for(const group of groups){
    const measures=group.measures||[group];
    const ids=measures.flatMap(m=>kind==='inventory'?m.inventoryIds||[]:m.ingredientIds||[]);
    const linked=[...new Set(ids)].map(id=>byId.get(id)).filter(Boolean);
    const kitchenOnly=kind==='inventory'&&!ids.length&&measures.some(m=>m.kitchenIds?.length&&!m.ingredientIds?.length);
    if(!linked.length&&!kitchenOnly)continue;
    linked.forEach(r=>covered.add(r.id));
    for(const m of measures){
      const report=m.report;
      result.push({name:group.name,category:linked[0]?.category||group.category||'',
        location:linked.map(r=>r.storage_location).filter(Boolean).join(' / '),
        unit:m.unit,main:report.main.present?report.main.quantity:null,
        kitchen:report.kitchen.present?report.kitchen.quantity:null,total:m.quantity,
        mainStatus:report.main.status,kitchenStatus:report.kitchen.status,totalStatus:report.total.status,
        threshold:m.threshold??null});
    }
  }
  for(const r of records)if(!covered.has(r.id))result.push({name:r.name,category:r.category||'',
    location:r.storage_location||'',unit:r.stock_unit||'',main:null,kitchen:null,total:null,
    mainStatus:'Not Present',kitchenStatus:'Not Present',totalStatus:'Not recorded',threshold:null});
  return result.sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit));
}

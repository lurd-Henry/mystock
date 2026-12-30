import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePlan, mergeIdentities } from './stock-identity-corrections.js';
import { matchPurchase } from './purchase-matching.js';
import { reconcileStock } from './stock-reconciliation.js';

const item=(id,item_name,quantity,extra={})=>({id,item_name,quantity,unit:'kg',count_quantity:0,
  count_unit:'pieces',unit_value:100,count_unit_value:0,storage_location:'Freezer',...extra});
test('normalizes safe plurals while keeping cuts and preparations distinct',()=>{
  for(const [a,b] of [['Crabs','CRAB'],[' Prawns! ','Prawn'],['Chicken Laps','Chicken Lap']])
    assert.ok(['exact','normalized'].includes(matchPurchase(a,[{name:b}]).type));
  for(const [a,b] of [['Crab Meat','Crab'],['Chicken Wings','Chicken Laps'],['Beef','Beef Liver'],
    ['Frozen Chicken Laps','Chicken Laps']])
    assert.equal(matchPurchase(a,[{name:b}]).type,'none');
  assert.equal(matchPurchase('Croakker',[{name:'Croaker'}]).type,'suggested');
});
test('merges only live balances in the same location and keeps count separate',()=>{
  assert.deepEqual(mergePlan(item('a','Crabs',5),item('b','Crab',10),'main_inventory'),
    {quantity:15,unit_value:100,count_quantity:0,count_unit_value:0});
  assert.throws(()=>mergePlan(item('a','Crabs',5,{storage_location:'Fridge'}),item('b','Crab',10),'main_inventory'),/locations/);
  assert.throws(()=>mergePlan(item('a','Crabs',5,{unit:'litres'}),item('b','Crab',10),'main_inventory'),/units/);
  assert.throws(()=>mergePlan(item('a','Crabs',5,{unit_value:80}),item('b','Crab',10),'main_inventory'),/prices/);
  assert.throws(()=>mergePlan(item('a','Crab Meat',5),item('b','Crab',10),'main_inventory'),/names/);
});
test('converts compatible units and requires spelling confirmation',()=>{
  const a=item('a','Croakker',500,{unit:'g',unit_value:0.1}),b=item('b','Croaker',2);
  assert.throws(()=>mergePlan(a,b,'main_inventory'),/names/);
  assert.equal(mergePlan(a,b,'main_inventory',{confirmSpelling:true}).quantity,2.5);
  assert.throws(()=>mergePlan({id:'a',name:'Rice',stock_quantity:2,stock_unit:'kg'},
    {id:'b',name:'Rice',stock_quantity:3,stock_unit:'pieces'},'kitchen_ingredients'),/units/);
});
test('canonical IDs keep distinct products separate and preserve transfer balances',()=>{
  const rows=[
    {team_id:'t',sourceId:'a',identityId:'crab',name:'Crab',unit:'kg',quantity:15,location:'inventory'},
    {team_id:'t',sourceId:'a',identityId:'crab',name:'Crab',unit:'kg',quantity:5,location:'kitchen'},
    {team_id:'t',sourceId:'b',identityId:'frozen',name:'Frozen Crab',unit:'kg',quantity:3,location:'inventory'}
  ];
  const groups=reconcileStock(rows);
  assert.equal(groups.length,2);
  assert.equal(groups.find(g=>g.name==='Crab').quantity,20);
  assert.equal(groups.find(g=>g.name==='Frozen Crab').quantity,3);
});
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
function memory(){
  const state={rows:[item(a,'Crabs',5),item(b,'Crab',10)],merges:[],transactions:[]};let backup;
  const db={async query(sql,args=[]){
    if(sql==='BEGIN'){backup=structuredClone(state);return {rows:[]};}
    if(sql==='ROLLBACK'){Object.assign(state,backup);return {rows:[]};}
    if(sql==='COMMIT'||sql.includes('pg_advisory_xact_lock'))return {rows:[]};
    if(sql.includes('SELECT * FROM stock_identity_merges'))return {rows:state.merges.filter(r=>r.source_id===args[2])};
    if(sql.includes('SELECT * FROM inventory_items'))return {rows:structuredClone(state.rows.filter(r=>args.includes(r.id)&&!r.archived_at))};
    if(sql.includes('FROM ingredient_aliases'))return {rows:[]};
    if(sql.includes('UPDATE stock_import_identity_links'))return {rows:[]};
    if(sql.includes('UPDATE inventory_items SET quantity=0')){const r=state.rows.find(r=>r.id===args[0]);r.quantity=0;r.archived_at=true;r.merged_into_id=args[1];}
    else if(sql.includes('UPDATE inventory_items SET quantity=')){const r=state.rows.find(r=>r.id===args[0]);r.quantity=args[1];}
    else if(sql.includes('UPDATE inventory_items SET merged_into_id')){}
    else if(sql.includes('INSERT INTO inventory_transactions'))state.transactions.push(args);
    else if(sql.includes('INSERT INTO stock_identity_merges'))state.merges.push({source_id:args[2],target_id:args[3],resulting_snapshot:JSON.parse(args[6])});
    else throw Error('Unexpected query '+sql);
    return {rows:[]};
  },release(){}};
  return {state,connect:async()=>db};
}
test('preview is required, stale previews fail, and repeat merges never add twice',async()=>{
  const pool=memory(),input={destination:'main_inventory',sourceId:a,targetId:b};
  const preview=await mergeIdentities(pool,'team','actor',input);
  await assert.rejects(mergeIdentities(pool,'team','actor',{...input,apply:true,expectedRevision:'stale'}),/changed/);
  assert.equal(pool.state.rows[1].quantity,10);
  await mergeIdentities(pool,'team','actor',{...input,apply:true,expectedRevision:preview.revision});
  await mergeIdentities(pool,'team','actor',{...input,apply:true,expectedRevision:preview.revision});
  assert.equal(pool.state.rows[1].quantity,15);assert.equal(pool.state.rows[0].quantity,0);
  assert.equal(pool.state.transactions.length,2);assert.equal(pool.state.merges.length,1);
});

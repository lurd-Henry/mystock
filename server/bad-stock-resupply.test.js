import test from 'node:test';
import assert from 'node:assert/strict';
import { resupplySummary, replacementQuantity } from './bad-stock-resupply.js';
import { postDailyStock } from './daily-stock-posting.js';
import { reconcileStock, canonicalName } from './stock-reconciliation.js';
import { filterBadStock } from '../client/src/bad-stock-filter.js';
import { parseSupply } from './daily-supply.js';

test('food identity removes preparation modifiers and offcut suffixes only',()=>{
  assert.equal(canonicalName('Snapper Offcut'),canonicalName('Snapper'));
  assert.equal(canonicalName('Frozen Chicken Laps'),canonicalName('Chicken Laps'));
  assert.equal(canonicalName('Marinated Prawns'),canonicalName('Prawns'));
  for(const [a,b] of [['Chicken Breast','Chicken Laps'],['Beef','Beef Liver'],['Fish','Fish Oil'],['Frozen Beef','Frozen Turkey']])
    assert.notEqual(canonicalName(a),canonicalName(b));
  const rows=[['Snapper',0,'inventory'],['Snapper Offcut',8,'kitchen'],['Snapper',3,'kitchen']].map(([name,quantity,location])=>
    ({team_id:'t',name,quantity,location,unit:'pieces',threshold:location==='inventory'?5:null,sourceId:name}));
  assert.equal(reconcileStock(rows)[0].quantity,11);
  assert.equal(reconcileStock([{...rows[0],name:'Silver fish'},rows[1]], [{team_id:'t',alias:'Snapper Offcut',canonical_name:'Silver fish'}]).length,1);
});
test('resupply status follows the original and returned quantities',()=>{
  const r={quantity:3,resupply_required:true};
  assert.equal(resupplySummary(r,0).resupply_status,'Awaiting Resupply');
  assert.deepEqual(resupplySummary(r,1),{resupplied_quantity:1,outstanding_quantity:2,resupply_status:'Partially Resupplied'});
  assert.equal(resupplySummary(r,3).resupply_status,'Fully Resupplied');
  assert.equal(resupplySummary({...r,returned_quantity:2},1).outstanding_quantity,1);
  assert.equal(replacementQuantity({unit:'g'},{weight:0.5}),500);
  assert.equal(replacementQuantity({unit:'ml'},{volume:1}),1000);
  assert.throws(()=>replacementQuantity({unit:'kg'},{count:2,unit:'pieces'}));
});
function memoryPool(){
  const bad={A:{id:'A',item_name:'Okro',quantity:3,unit:'kg',resupply_required:true,status:'processed'},
    B:{id:'B',item_name:'Okro',quantity:5,unit:'kg',resupply_required:true,status:'processed'}};
  const state={balance:0,supplies:[],links:[],transactions:[]};let snapshot;
  const db={async query(sql,args=[]){
    if(sql==='BEGIN'){snapshot=structuredClone(state);return {rows:[]};}
    if(sql==='ROLLBACK'){Object.assign(state,snapshot);return {rows:[]};}
    if(sql.includes('FROM daily_supplies')&&sql.includes('request_id'))return {rows:state.supplies.filter(s=>s.request_id===args[1])};
    if(sql.includes('FROM bad_stock_records'))return {rows:bad[args[0]]?[bad[args[0]]]:[]};
    if(sql.includes('SUM(quantity)')&&sql.includes('bad_stock_resupplies'))return {rows:[{total:state.links.filter(l=>l.bad===args[0]).reduce((a,l)=>a+l.qty,0)}]};
    if(sql.includes('SELECT id,item_name AS name'))return {rows:[{id:'item',name:'Okro',unit:'kg'}]};
    if(sql.includes('SELECT * FROM inventory_items'))return {rows:[{id:'item',unit:'kg',quantity:state.balance,count_quantity:0,count_unit:'pieces',initial_weight:3,minimum_stock:0.75}]};
    if(sql.includes('UPDATE inventory_items'))state.balance=args[1];
    if(sql.includes('INSERT INTO inventory_transactions')){const tx={id:'tx'+state.transactions.length};state.transactions.push(tx);return {rows:[tx]};}
    if(sql.includes('INSERT INTO daily_supplies')){const s={id:'s'+state.supplies.length,request_id:args[8]};state.supplies.push(s);return {rows:[s]};}
    if(sql.includes('INSERT INTO bad_stock_resupplies'))state.links.push({bad:args[1],qty:args[3]});
    return {rows:[]};
  },release(){}};
  return {connect:async()=>db,state,bad};
}
test('partial, complete, selected record and retry post exactly once',async()=>{
  const pool=memoryPool(),user={teamId:'t',sub:'u'},value={name:'Okro',weight:1,count:null,unit:null};
  await postDailyStock(pool,user,'supply',value,'r1',{resupplyId:'A'});
  assert.equal(resupplySummary(pool.bad.A,1).outstanding_quantity,2);
  await postDailyStock(pool,user,'supply',{...value,weight:2},'r2',{resupplyId:'A'});
  assert.equal(resupplySummary(pool.bad.A,3).resupply_status,'Fully Resupplied');
  await postDailyStock(pool,user,'supply',{...value,weight:2},'r3',{resupplyId:'B'});
  assert.equal(resupplySummary(pool.bad.B,2).outstanding_quantity,3);
  await postDailyStock(pool,user,'supply',{...value,weight:2},'r3',{resupplyId:'B'});
  assert.equal(pool.state.balance,5);assert.equal(pool.state.transactions.length,3);assert.equal(pool.state.links.length,3);
  await assert.rejects(postDailyStock(pool,user,'supply',value,'r4',{resupplyId:'A'}));
  assert.equal(pool.state.balance,5);
});
test('ordinary supplies and volume parsing remain supported',async()=>{
  const pool=memoryPool();await postDailyStock(pool,{teamId:'t',sub:'u'},'supply',{name:'Okro',weight:2},'r');
  assert.equal(pool.state.balance,2);assert.equal(pool.state.links.length,0);
  assert.equal(parseSupply({itemName:'Oil',volumeLitres:2}).volume,2);
});
test('date filters use WAT and clearing restores all records for export',()=>{
  const rows=[{item_name:'Okro',recorded_at:'2026-01-01T23:30:00Z'},{item_name:'Rice',recorded_at:'2026-01-03T10:00:00Z'}];
  assert.equal(filterBadStock(rows,'2026-01-02','2026-01-02')[0].item_name,'Okro');
  assert.equal(filterBadStock(rows,'','').length,2);assert.equal(rows.length,2);
});

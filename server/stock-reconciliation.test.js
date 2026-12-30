import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileStock, canonicalName, stockLevel } from './stock-reconciliation.js';
import { queueStockEmails, restockItems } from './stock-email.js';

const record=(name,quantity,threshold,location='inventory',unit='pieces',sourceId=name)=>
  ({team_id:'team',name,quantity,threshold,location,unit,sourceId});
const alerts=rows=>restockItems(reconcileStock(rows),'team');
const prawn=(a,b)=>[record('Prawns',0,5),record('Marinated Prawns',a,null,'kitchen'),record('Portioned Prawns',b,null,'kitchen')];
test('1: rice across locations',()=>{
  const rows=[record('Rice',2,5,'inventory','kg'),record('Rice',10,null,'kitchen','kg')];
  assert.equal(reconcileStock(rows)[0].quantity,12);assert.equal(alerts(rows).length,0);
});
test('2: prepared prawns aggregate',()=>{
  const group=reconcileStock(prawn(10,10))[0];assert.equal(group.quantity,20);
  assert.deepEqual(group.locations,['Kitchen Storage']);assert.equal(alerts(prawn(10,10)).length,0);
});
test('3: one low alert for combined balance',()=>{
  const result=alerts(prawn(3,1));assert.equal(result.length,1);assert.equal(result[0].quantity,4);
  assert.equal(stockLevel(result[0].quantity,result[0].threshold),'low');
});
test('4: zero balance is out',()=>{
  const result=alerts([record('Prawns',0,5)]);assert.equal(result.length,1);assert.equal(result[0].urgency,'Critical');
});
test('5: standalone oil',()=>{
  const result=alerts([record('Cooking Oil',2,5,'inventory','litres')]);assert.equal(result.length,1);assert.equal(result[0].quantity,2);
});
test('7: duplicates aggregate without generic word matching',()=>{
  const result=alerts([record('Prawn',1,5),record('Prawns',1,5,'inventory','pieces','second'),
    record('Fresh Prawns',1,null,'kitchen'),record('Cooking Oil',10,5,'inventory','litres'),record('Olive Oil',10,5,'inventory','litres')]);
  assert.equal(result.length,1);assert.equal(result[0].quantity,3);assert.notEqual(canonicalName('Cooking Oil'),canonicalName('Olive Oil'));
});
test('units convert only within compatible dimensions',()=>{
  const groups=reconcileStock([record('Rice',2,5,'inventory','kg'),record('Rice',10000,null,'kitchen','g')]);
  assert.equal(groups[0].quantity,12);
  const separate=reconcileStock([record('Rice',2,5,'inventory','kg'),record('Rice',10,null,'kitchen','pieces')]);
  assert.equal(separate[0].unitDiscrepancy,true);assert.equal(separate[0].quantity,2);
});
function fakePool(){
  const states=new Map(),outbox=[];
  const query=async(sql,args=[])=>{
    if(sql==='SELECT id FROM teams')return {rows:[{id:'team'}]};
    if(sql.includes('SELECT item_key,level'))return {rows:[...states].map(([item_key,level])=>({item_key,level}))};
    if(sql.includes('INSERT INTO stock_email_states')){states.set(args[1],args[2]);return {rows:[]};}
    if(sql.includes("SET level='ok'")){states.set(args[1],'ok');return {rows:[]};}
    if(sql.includes('SELECT email FROM users'))return {rows:[{email:'supervisor@example.com'}]};
    if(sql.includes('INSERT INTO stock_email_outbox')){outbox.push(args);return {rows:[]};}
    return {rows:[]};
  };
  return {query,connect:async()=>({query,release(){}}),outbox};
}
test('6 and 8: 15 items in one report, unchanged checks do not resend',async()=>{
  const pool=fakePool();let rows=reconcileStock(Array.from({length:15},(_,i)=>record(`Item ${i}`,1,5)));
  const options={loadStock:async()=>rows};
  assert.equal(await queueStockEmails(pool,'https://example.com',options),1);
  assert.equal(pool.outbox.length,1);assert.equal(JSON.parse(pool.outbox[0][5]).length,15);
  assert.equal(await queueStockEmails(pool,'https://example.com',options),0);assert.equal(pool.outbox.length,1);
  rows=reconcileStock([record('Item 0',0,5)]);
  assert.equal(await queueStockEmails(pool,'https://example.com',options),1);assert.equal(pool.outbox.length,2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceQuantity, recordLocatedBadStock } from './located-bad-stock.js';
import { adminInventoryEmail } from './admin-inventory-email.js';

test('source quantities allow decimal weights and reject overdraw and fractional counts',()=>{
  assert.equal(sourceQuantity('0.09','kg',0.5),0.09);
  assert.throws(()=>sourceQuantity(3,'kg',2),/exceeds/);
  assert.throws(()=>sourceQuantity(0.5,'pieces',5));
  assert.throws(()=>sourceQuantity(0,'kg',5));
});

function memory(){
  const state={inventory:{item_name:'Prawns',unit:'kg',quantity:10,count_quantity:0,count_unit:'pieces'},
    kitchen:{item_name:'Prawns',weight_unit:'kg',portion_basis:'weight',opening_portions:10,prepared_portions:0,used_portions:0},
    ingredient:{name:'Oil',stock_unit:'kg',stock_quantity:5},supply:{name:'Tray',stock_unit:'pieces',available_quantity:8},
    records:[],transactions:[],history:[],usage:[],moves:[]};
  let backup;
  const db={async query(sql,a=[]){
    const empty=()=>({rows:[]});
    if(sql==='BEGIN'){backup=structuredClone(state);return empty();}
    if(sql==='ROLLBACK'){Object.assign(state,backup);return empty();}
    if(sql==='COMMIT'||sql.includes('pg_advisory_xact_lock')||sql.includes('SELECT id FROM teams'))return empty();
    if(sql.includes('SELECT * FROM bad_stock_records'))return {rows:state.records.filter(r=>r.request_id===a[1])};
    if(sql.includes('SELECT * FROM inventory_items'))return {rows:[state.inventory]};
    if(sql.includes('JOIN kitchen_usage_batches'))return {rows:[state.kitchen]};
    if(sql.includes('SELECT * FROM ingredient_catalog'))return {rows:[state.ingredient]};
    if(sql.includes('SELECT * FROM kitchen_supply_register'))return {rows:[state.supply]};
    if(sql.includes('INSERT INTO bad_stock_records')){
      const r={id:'bad'+state.records.length,quantity:a[3],unit:a[4],request_id:a[7],source_type:a[12],source_id:a[13]};
      state.records.push(r);return {rows:[r]};
    }
    if(sql.includes('UPDATE inventory_items')){state.inventory.quantity=a[1];state.inventory.count_quantity=a[2];return empty();}
    if(sql.includes('INSERT INTO inventory_transactions')){state.transactions.push(a);return {rows:[{id:'tx'}]};}
    if(sql.includes('UPDATE bad_stock_records'))return empty();
    if(sql.includes('INSERT INTO kitchen_usage_history')||sql.includes('INSERT INTO kitchen_supply_adjustments')){state.history.push(a);return empty();}
    if(sql.includes('UPDATE kitchen_usage_days')){state.kitchen.used_portions=a[1];return empty();}
    if(sql.includes('UPDATE kitchen_supply_register')){state.supply.available_quantity=a[1];return empty();}
    if(sql.includes('INSERT INTO kitchen_ingredient_usage')){state.usage.push(a);return {rows:[{id:'usage'}]};}
    if(sql.includes('UPDATE ingredient_catalog')){state.ingredient.stock_quantity=a[1];return empty();}
    if(sql.includes('INSERT INTO ingredient_stock_movements')){state.moves.push(a);return empty();}
    throw Error('Unexpected query '+sql);
  },release(){}};
  return {state,connect:async()=>db};
}
const id='11111111-1111-4111-8111-111111111111',request='22222222-2222-4222-8222-222222222222';
for(const [type,unit,key,field,expected] of [
  ['inventory','kg','inventory','quantity',7],['kitchen_batch','kg','kitchen','used_portions',3],
  ['ingredient','kg','ingredient','stock_quantity',2],['kitchen_supply','pieces','supply','available_quantity',5]
]){
  test('deducts only '+type+' and retries without a second deduction',async()=>{
    const pool=memory(),input={sourceType:type,sourceId:id,unit,quantity:3,requestId:request};
    await recordLocatedBadStock(pool,'team','actor',input);
    await recordLocatedBadStock(pool,'team','actor',input);
    assert.equal(pool.state[key][field],expected);
    assert.equal(pool.state.records.length,1);
    if(type!=='inventory')assert.equal(pool.state.inventory.quantity,10);
    await assert.rejects(recordLocatedBadStock(pool,'team','actor',{...input,quantity:4}),/different entry/);
  });
}
test('overdraw leaves all records and balances unchanged',async()=>{
  const pool=memory();
  await assert.rejects(recordLocatedBadStock(pool,'team','actor',{sourceType:'inventory',sourceId:id,unit:'kg',quantity:11,requestId:request}),/exceeds/);
  assert.equal(pool.state.inventory.quantity,10);assert.equal(pool.state.records.length,0);
});
test('admin email distinguishes local and overall stock and handles empty sections',()=>{
  const empty={rows:[],summary:{transactions:0,expenditure:0,original:[],returned:[],notReturned:[],resupplied:[],outstanding:[]}};
  const stock={name:'Prawns',unit:'pieces',report:{label:'LOW IN INVENTORY',
    main:{quantity:0,threshold:5,status:'Out of Stock'},kitchen:{quantity:10,threshold:5,status:'Available'},
    total:{quantity:10,threshold:5,status:'Available'}}};
  const mail=adminInventoryEmail({start:'2026-12-30',end:'2026-12-30'},{supply:empty,purchase:empty,bad_stock:empty,stock:[stock],generated_at:'2026-12-30T21:00:00Z'});
  assert.match(mail.html,/LOW IN INVENTORY/);assert.match(mail.html,/10 pieces/);
  assert.match(mail.html,/No activity recorded/);assert.match(mail.html,/Out across organisation/);
});

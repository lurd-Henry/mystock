import test from 'node:test';
import assert from 'node:assert/strict';
import { stockMeasure, deductIngredient, recordBadStock, processBadStock, adjustKitchenSupply, setIngredientDailyUsage, restockIngredient } from './ingredient-management.js';

function memoryPool() {
  const state={ingredient:{id:'i',name:'Oil',stock_quantity:5,stock_unit:'kg'},usage:[],bad:[],moves:[],
    supply:{id:'s',available_quantity:8,stock_unit:'pieces'},adjustments:[]};
  let snapshot;
  const db={async query(sql,a=[]){
    const rows=()=>({rows:[]});
    if(sql==='BEGIN'){snapshot=structuredClone(state);return rows();}
    if(sql==='ROLLBACK'){Object.assign(state,snapshot);return rows();}
    if(sql==='COMMIT'||sql.includes('pg_advisory_xact_lock'))return rows();
    if(sql.includes("AS today"))return {rows:[{today:'2026-12-21'}]};
    if(sql.includes('SELECT COALESCE(SUM(quantity_used)'))return {rows:[{used:state.usage.filter(u=>!u.spoilage).reduce((n,u)=>n+u.quantity,0)}]};
    if(sql.includes('SELECT * FROM ingredient_catalog'))return {rows:a[0]===state.ingredient.id?[{...state.ingredient}]:[]};
    if(sql.includes('SELECT id,ingredient_id FROM kitchen_ingredient_usage'))return {rows:state.usage.filter(u=>u.request===a[0])};
    if(sql.includes('INSERT INTO kitchen_ingredient_usage')){
      const u={id:'u'+state.usage.length,ingredient_id:a[0],quantity:a[5],request:a[7],spoilage:a[8]};state.usage.push(u);return {rows:[u]};
    }
    if(sql.includes('UPDATE ingredient_catalog SET stock_quantity')){state.ingredient.stock_quantity=a[1];return rows();}
    if(sql.includes('INSERT INTO ingredient_stock_movements')){state.moves.push(a);return rows();}
    if(sql.includes('SELECT * FROM bad_stock_records WHERE team_id'))return {rows:state.bad.filter(b=>b.request_id===a[1])};
    if(sql.includes('INSERT INTO bad_stock_records')){
      const b={id:'b'+state.bad.length,ingredient_id:a[1],item_name:a[2],quantity:a[3],unit:a[4],status:a[6],request_id:a[8]};
      state.bad.push(b);return {rows:[b]};
    }
    if(sql.includes('SELECT * FROM bad_stock_records WHERE id='))return {rows:state.bad.filter(b=>b.id===a[0])};
    if(sql.includes("UPDATE bad_stock_records SET status='processed'")){state.bad.find(b=>b.id===a[0]).status='processed';return rows();}
    if(sql.includes('SELECT * FROM kitchen_supply_register'))return {rows:[{...state.supply}]};
    if(sql.includes('UPDATE kitchen_supply_register SET available_quantity')){state.supply.available_quantity=a[1];state.supply.stock_unit=a[2];return rows();}
    if(sql.includes('UPDATE kitchen_supply_register SET archived_at')){state.supply.archived=true;return rows();}
    if(sql.includes('INSERT INTO kitchen_supply_adjustments')){state.adjustments.push(a);return rows();}
    throw new Error('Unexpected query: '+sql);
  },release(){}};
  return {state,connect:async()=>db};
}

test('chef deductions update shared stock and reject overdrawing',async()=>{
  const pool=memoryPool();
  await deductIngredient(pool,'team','chef','i',{quantity:1,unit:'kg',requestId:'r1'});
  assert.equal(pool.state.ingredient.stock_quantity,4);
  await deductIngredient(pool,'team','chef','i',{quantity:1,unit:'kg',requestId:'r1'});
  assert.equal(pool.state.usage.length,1);
  await assert.rejects(deductIngredient(pool,'team','chef','i',{quantity:5,unit:'kg',requestId:'r2'}),/exceeds/);
  assert.equal(pool.state.ingredient.stock_quantity,4);
});

test('spoilage waits for processing and is deducted once',async()=>{
  const pool=memoryPool();
  const bad=await recordBadStock(pool,'team','supervisor',{ingredientId:'i',quantity:2,unit:'kg',requestId:'r1'});
  assert.equal(bad.status,'pending');assert.equal(pool.state.ingredient.stock_quantity,5);
  await processBadStock(pool,'team','chef',bad.id);
  await processBadStock(pool,'team','chef',bad.id);
  assert.equal(pool.state.ingredient.stock_quantity,3);
  assert.equal(pool.state.usage.length,1);assert.equal(pool.state.bad[0].status,'processed');
});

test('supply adjustments and removal preserve an adjustment record',async()=>{
  const pool=memoryPool();
  await adjustKitchenSupply(pool,'team','supervisor','s',{quantity:6,unit:'pieces',reason:'Damaged'});
  assert.equal(pool.state.supply.available_quantity,6);
  await adjustKitchenSupply(pool,'team','supervisor','s',{archive:true,reason:'Retired'});
  assert.equal(pool.state.supply.archived,true);assert.equal(pool.state.adjustments.length,2);
});

test('units and precision are validated',()=>{
  assert.deepEqual(stockMeasure('1.25','litres'),{quantity:1.25,unit:'litres'});
  for(const [q,u] of [[-1,'kg'],[1.5,'pieces'],[1,'unknown'],[0,'kg']])assert.throws(()=>stockMeasure(q,u));
});

test('daily usage records only the increase and preserves fractional balances',async()=>{
  const pool=memoryPool();
  pool.state.ingredient.stock_quantity=0.5;
  const values={used:0.09,unit:'kg',date:'2026-12-21',expectedUsed:0,requestId:'r1'};
  await setIngredientDailyUsage(pool,'team','chef','i',values);
  assert.equal(pool.state.ingredient.stock_quantity,0.41);
  await setIngredientDailyUsage(pool,'team','chef','i',values);
  assert.equal(pool.state.usage.length,1);
  await setIngredientDailyUsage(pool,'team','chef','i',{...values,used:0.15,expectedUsed:0.09,requestId:'r2'});
  assert.equal(pool.state.ingredient.stock_quantity,0.35);
  await assert.rejects(setIngredientDailyUsage(pool,'team','chef','i',{...values,requestId:'r3'}),/changed/);
  await assert.rejects(setIngredientDailyUsage(pool,'team','chef','i',{...values,date:'2026-12-20',requestId:'r4'}),/today/);
});

test('restocking restores an empty ingredient and rejects stale balances',async()=>{
  const pool=memoryPool();
  pool.state.ingredient.stock_quantity=0;
  await restockIngredient(pool,'team','supervisor','i',{quantity:0.5,unit:'kg',expectedQuantity:0});
  assert.equal(pool.state.ingredient.stock_quantity,0.5);
  assert.equal(pool.state.moves[0][1],'restock');
  await assert.rejects(restockIngredient(pool,'team','supervisor','i',{quantity:0.5,unit:'kg',expectedQuantity:0}),/changed/);
});

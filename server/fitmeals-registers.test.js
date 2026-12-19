import test from 'node:test';
import assert from 'node:assert/strict';
import { recordIngredientUsage, importFitMeals, listKitchenIngredients } from './fitmeals-registers.js';

test('records ingredient use without an inventory movement',async()=>{
  const queries=[];
  const pool={async query(sql,args){queries.push({sql,args});return {rows:[{id:'usage'}]};}};
  assert.deepEqual(await recordIngredientUsage(pool,'team','staff','ingredient',{weightKg:'1.25',count:'2',countUnit:'pack'}),{id:'usage'});
  assert.equal(queries.length,1);
  assert.match(queries[0].sql,/INSERT INTO kitchen_ingredient_usage/);
  assert.deepEqual(queries[0].args,['team','ingredient',1.25,2,'pack','staff']);
});

test('rejects missing or invalid quantities',async()=>{
  const pool={query(){throw new Error('Unexpected query');}};
  for(const value of [{},{weightKg:-1},{count:1.5,countUnit:'pack'},{count:2},{weightKg:'0.0001'}])
    await assert.rejects(recordIngredientUsage(pool,'team','staff','ingredient',value),/positive weight or whole count/);
});

test('FitMeals import uses the prepared lists and returns linked row counts',async()=>{
  const queries=[];
  const db={async query(sql,args){
    queries.push({sql,args});
    return {rows:args?[{ingredients:95,supplies:70,inventory:100}]:[]};
  },release(){}};
  const team='e055acad-8cd7-4cbc-a4ad-8b44de75af6b';
  const counts=await importFitMeals({connect:async()=>db},team);
  assert.deepEqual(counts,{ingredients:95,supplies:70,inventory:100});
  assert.ok(queries[0].sql.includes(team));
  assert.ok(queries[0].sql.includes('INSERT INTO inventory_items'));
  assert.ok(queries[0].sql.includes('INSERT INTO ingredient_catalog'));
  assert.ok(queries[0].sql.includes('INSERT INTO kitchen_supply_register'));
});

test('kitchen catalogue returns the ingredient names and units',async()=>{
  const pool={async query(){return {rows:[{id:'i',name:'Rice',source_unit:'5kg'}]};}};
  assert.deepEqual(await listKitchenIngredients(pool,'team'),[{id:'i',name:'Rice',source_unit:'5kg'}]);
});

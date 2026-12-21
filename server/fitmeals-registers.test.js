import test from 'node:test';
import assert from 'node:assert/strict';
import { importFitMeals, listKitchenIngredients } from './fitmeals-registers.js';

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

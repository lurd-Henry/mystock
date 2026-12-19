import test from 'node:test';
import assert from 'node:assert/strict';
import { recordIngredientUsage } from './fitmeals-registers.js';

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

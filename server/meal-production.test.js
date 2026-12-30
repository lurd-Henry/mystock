import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProduction, recordMealProduction } from './meal-production.js';
import { convertMeasure } from './restaurant-reporting.js';

const line=i=>({kind:'ingredient',id:'i'+i,quantity:150,unit:'g',stockUnit:'kg'});
const input={mealId:'meal',chefId:'chef',servings:5,requestId:'request',notes:'',lines:[line(1)]};
test('production accepts 30 unique lines and rejects duplicates and 31 lines',()=>{
  assert.equal(validateProduction({...input,lines:Array.from({length:30},(_,i)=>line(i))}),'');
  assert.throws(()=>validateProduction({...input,lines:Array.from({length:31},(_,i)=>line(i))}));
  assert.throws(()=>validateProduction({...input,lines:[line(1),line(1)]}));
  assert.throws(()=>validateProduction({...input,lines:[{...line(1),notes:'x'.repeat(1001)}]}));
  assert.throws(()=>validateProduction({...input,chefId:''}));
});
test('measurement conversion preserves stock units',()=>{
  assert.equal(convertMeasure(150,'g','kg'),0.15);
  assert.equal(convertMeasure(2,'litres','ml'),2000);
  assert.throws(()=>convertMeasure(1,'pieces','kg'));
});
function fakePool(){
  let state={stock:{i1:2,i2:0.1},records:[],moves:[]},snapshot;
  const db={release(){},async query(sql,a=[]){
    const result=rows=>({rows});
    if(sql==='BEGIN'){snapshot=structuredClone(state);return result([]);}
    if(sql==='ROLLBACK'){state=snapshot;return result([]);}
    if(sql==='COMMIT')return result([]);
    if(sql.includes('FROM meal_menu'))return result([{id:'meal',name:'Soup'}]);
    if(sql.includes('FROM users'))return result([{id:'chef',full_name:'Chef'}]);
    if(sql.includes('INSERT INTO food_production_records')){
      if(state.records.length)return result([]);
      const r={id:'p',meal_id:a[1],chef_id:a[2],servings:a[4],recipe_snapshot:JSON.parse(a[5]),notes:a[7]};
      state.records.push(r);return result([r]);
    }
    if(sql.includes('SELECT * FROM food_production_records'))return result(state.records);
    if(sql.includes('SELECT * FROM ingredient_catalog'))return result([{id:a[0],name:a[0],stock_unit:'kg',stock_quantity:state.stock[a[0]]}]);
    if(sql.includes('INSERT INTO kitchen_ingredient_usage'))return result([{id:'usage'}]);
    if(sql.includes('UPDATE ingredient_catalog')){state.stock[a[0]]=a[1];return result([]);}
    if(sql.includes('INSERT INTO ingredient_stock_movements')){state.moves.push(a);return result([{id:'move'}]);}
    if(sql.includes('UPDATE food_production_records'))return result([]);
    throw new Error('Unexpected query');
  }};
  return {connect:async()=>db,get state(){return state;}};
}
test('retry does not deduct twice',async()=>{
  const pool=fakePool();
  await recordMealProduction(pool,'team','actor',input);
  await recordMealProduction(pool,'team','actor',input);
  assert.equal(pool.state.stock.i1,1.85);assert.equal(pool.state.moves.length,1);
});
test('insufficient stock rolls back the whole production',async()=>{
  const pool=fakePool();
  await assert.rejects(recordMealProduction(pool,'team','actor',{...input,lines:[line(1),line(2)]}));
  assert.equal(pool.state.stock.i1,2);assert.equal(pool.state.records.length,0);assert.equal(pool.state.moves.length,0);
});

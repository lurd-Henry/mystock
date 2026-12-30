import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPurchase } from './purchase-matching.js';
import { postDailyStock, PostingError } from './daily-stock-posting.js';

test('matching preserves cuts and preparations and suggests spelling changes',()=>{
  const records=['Crab','Chicken Laps','Crab Meat','Croaker','Grilled Chicken Laps'].map((name,id)=>({name,id:String(id)}));
  assert.equal(matchPurchase('Crabs',records).matches[0].name,'Crab');
  assert.equal(matchPurchase(' PRAWN ',[{name:'Prawns'}]).type,'normalized');
  assert.equal(matchPurchase('chicken  laps',records).type,'exact');
  assert.equal(matchPurchase('Croakker',records).type,'suggested');
  assert.equal(matchPurchase('Chicken Wings',records).type,'none');
  assert.equal(matchPurchase('Crab Shell',records).type,'none');
  assert.equal(matchPurchase('Grilled Chicken Laps',records).matches[0].name,'Grilled Chicken Laps');
  assert.equal(matchPurchase('Crabs',[{name:'Crab'},{name:'Crabs'}]).type,'multiple');
  assert.equal(matchPurchase('CRAB',[{name:'Crab'},{name:'CRAB'}]).type,'multiple');
});

function store(){
  let state={inventory:[{id:'i1',name:'Crab',unit:'kg',count_unit:'pieces',quantity:5,count_quantity:0,
    initial_weight:5,initial_count:null,minimum_stock:1.25,minimum_count_quantity:0,unit_value:0,count_unit_value:0}],
    ingredients:[{id:'k1',name:'Crab',stock_unit:'kg',stock_quantity:3}],purchases:[],moves:[]};
  let snapshot;
  const db={async query(sql,args=[]){
    if(sql==='BEGIN'){snapshot=structuredClone(state);return {rows:[]};}
    if(sql==='ROLLBACK'){state=snapshot;return {rows:[]};}
    if(sql==='COMMIT')return {rows:[]};
    if(sql.includes('FROM daily_purchases WHERE'))return {rows:state.purchases.filter(p=>p.request_id===args[1])};
    if(sql.includes('SELECT id,item_name AS name'))return {rows:state.inventory.map(r=>({...r,name:r.name}))};
    if(sql.includes('SELECT id,name,stock_unit AS unit'))return {rows:state.ingredients.map(r=>({...r,unit:r.stock_unit}))};
    if(sql.includes('FROM ingredient_aliases'))return {rows:[]};
    if(sql.includes('SELECT * FROM ingredient_catalog WHERE id='))return {rows:state.ingredients.filter(r=>r.id===args[0])};
    if(sql.includes('INSERT INTO ingredient_catalog')){
      const r={id:'k'+(state.ingredients.length+1),name:args[2],stock_unit:args[3],stock_quantity:0};state.ingredients.push(r);return {rows:[r]};
    }
    if(sql.includes('UPDATE ingredient_catalog SET stock_quantity')){
      const r=state.ingredients.find(r=>r.id===args[0]);r.stock_quantity=args[1];r.stock_unit=args[2];return {rows:[r]};
    }
    if(sql.includes('INSERT INTO ingredient_stock_movements')){
      const r={id:'m'+(state.moves.length+1)};state.moves.push(r);return {rows:[r]};
    }
    if(sql.includes('SELECT * FROM inventory_items WHERE id='))return {rows:state.inventory.filter(r=>r.id===args[0])};
    if(sql.includes('SELECT id,special_id,item_name'))return {rows:[]};
    if(sql.includes('INSERT INTO inventory_items')){
      const r={id:'i'+(state.inventory.length+1),name:args[2],unit:args[5],count_unit:args[6],quantity:args[8],count_quantity:args[9],
        initial_weight:args[8],initial_count:null,minimum_stock:args[10],minimum_count_quantity:args[11]};state.inventory.push(r);return {rows:[r]};
    }
    if(sql.includes('UPDATE inventory_items SET quantity=')){
      const r=state.inventory.find(r=>r.id===args[0]);r.quantity=args[1];r.count_quantity=args[2];return {rows:[r]};
    }
    if(sql.includes('INSERT INTO inventory_transactions'))return {rows:[{id:'tx1'}]};
    if(sql.includes('INSERT INTO daily_purchases')){
      const kitchen=sql.includes("'kitchen_ingredients'");
      const r={id:'p'+(state.purchases.length+1),request_id:kitchen?args[6]:args[8],destination:kitchen?'kitchen_ingredients':'main_inventory'};
      state.purchases.push(r);return {rows:[r]};
    }
    return {rows:[]};
  },release(){}};
  return {connect:async()=>db,get state(){return state;}};
}
const user={teamId:'team',sub:'staff'},price={price:100,basis:'weight'};
const value=name=>({name,weight:2,count:null,unit:null});
test('destination-specific purchases update only the selected balance and retries are idempotent',async()=>{
  const pool=store();
  const first=await postDailyStock(pool,user,'purchase',value('Crabs'),'r1',{destination:'kitchen_ingredients'},price);
  assert.equal(first.destination,'kitchen_ingredients');
  assert.equal(pool.state.ingredients[0].stock_quantity,5);assert.equal(pool.state.inventory[0].quantity,5);
  await postDailyStock(pool,user,'purchase',value('Crabs'),'r1',{destination:'kitchen_ingredients'},price);
  assert.equal(pool.state.moves.length,1);assert.equal(pool.state.ingredients[0].stock_quantity,5);
  await postDailyStock(pool,user,'purchase',value('Crab'),'r2',{destination:'main_inventory'},price);
  assert.equal(pool.state.inventory[0].quantity,7);assert.equal(pool.state.ingredients[0].stock_quantity,5);
});
test('new kitchen ingredient is created once; uncertain matches require a decision',async()=>{
  const pool=store();
  await postDailyStock(pool,user,'purchase',value('Cucumber'),'r1',{destination:'kitchen_ingredients'},price);
  assert.equal(pool.state.ingredients.length,2);assert.equal(pool.state.ingredients[1].stock_quantity,2);
  await assert.rejects(postDailyStock(pool,user,'purchase',value('Cucumbar'),'r2',{destination:'kitchen_ingredients'},price),PostingError);
  assert.equal(pool.state.purchases.length,1);
});
test('a kitchen-only ingredient does not prevent creating a main inventory item',async()=>{
  const pool=store();pool.state.inventory.length=0;
  await postDailyStock(pool,user,'purchase',value('Crab'),'r1',{destination:'main_inventory'},price);
  assert.equal(pool.state.inventory.length,1);assert.equal(pool.state.inventory[0].quantity,2);
  assert.equal(pool.state.ingredients[0].stock_quantity,3);
});
test('confirmed spelling suggestion updates existing ingredient and incompatible units roll back',async()=>{
  const pool=store();
  pool.state.ingredients.push({id:'k2',name:'Croaker',stock_unit:'kg',stock_quantity:4});
  await postDailyStock(pool,user,'purchase',value('Croakker'),'r1',{destination:'kitchen_ingredients',matchId:'k2'},price);
  assert.equal(pool.state.ingredients[1].stock_quantity,6);
  await assert.rejects(postDailyStock(pool,user,'purchase',{name:'Crab',count:3,unit:'pieces'},'r2',
    {destination:'kitchen_ingredients'},{price:20,basis:'count'}),PostingError);
  assert.equal(pool.state.purchases.length,1);
});

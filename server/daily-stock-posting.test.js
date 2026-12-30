import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePurchasePrice, postDailyStock, PostingError } from './daily-stock-posting.js';

const user={teamId:'team',sub:'staff'};
const value={name:'Rice',weight:2,count:null,unit:null};
function mockPool({unit='kg',prior=null}={}) {
  const queries=[];
  const item={id:'item',unit,count_unit:'pieces',quantity:'5',count_quantity:'0',initial_weight:'8',
    initial_count:null,minimum_stock:'2',minimum_count_quantity:'0',unit_value:'100',count_unit_value:'0'};
  const db={
    async query(sql,args){
      queries.push({sql,args});
      if(sql.includes('FROM daily_purchases'))return {rows:prior?[prior]:[]};
      if(sql.includes('SELECT id,item_name AS name'))return {rows:[{...item,name:'Rice'}]};
      if(sql.includes('SELECT * FROM inventory_items'))return {rows:[{...item,unit}]};
      if(sql.includes('INSERT INTO inventory_transactions'))return {rows:[{id:'tx'}]};
      if(sql.includes('INSERT INTO daily_purchases'))return {rows:[{id:'purchase',transaction_id:'tx'}]};
      return {rows:[]};
    },release(){}
  };
  return {queries,connect:async()=>db};
}

test('purchase prices require a quantity in the chosen unit',()=>{
  assert.deepEqual(parsePurchasePrice({unitPrice:'2500.50',priceBasis:'weight'},value),{price:2500.5,basis:'weight'});
  assert.ok(parsePurchasePrice({unitPrice:'10',priceBasis:'count'},value).error);
  assert.ok(parsePurchasePrice({unitPrice:'',priceBasis:'weight'},value).error);
});

test('purchase posts one receipt and updates the matching balance',async()=>{
  const pool=mockPool();
  const result=await postDailyStock(pool,user,'purchase',value,'request',{destination:'main_inventory'}, {price:250,basis:'weight'});
  assert.equal(result.transaction_id,'tx');
  const update=pool.queries.find(q=>q.sql.includes('UPDATE inventory_items'));
  assert.equal(update.args[1],7);
  assert.equal(update.args[9],250);
  assert.equal(pool.queries.filter(q=>q.sql.includes('INSERT INTO inventory_transactions')).length,1);
});

test('supply adds stock without changing the existing unit price',async()=>{
  const pool=mockPool();
  await postDailyStock(pool,user,'supply',value,'request');
  const update=pool.queries.find(q=>q.sql.includes('UPDATE inventory_items'));
  assert.equal(update.args[1],7);
  assert.equal(update.args[9],100);
  assert.ok(pool.queries.some(q=>q.sql.includes('INSERT INTO daily_supplies')));
});

test('new items start with the received quantity only once',async()=>{
  const queries=[];
  const db={async query(sql,args){
    queries.push({sql,args});
    if(sql.includes('INSERT INTO inventory_items'))return {rows:[{id:'new',quantity:2,count_quantity:0,unit:'kg',
      count_unit:'pieces',initial_weight:2,initial_count:null,minimum_stock:0.5,minimum_count_quantity:0,unit_value:0,count_unit_value:0}]};
    if(sql.includes('INSERT INTO inventory_transactions'))return {rows:[{id:'tx'}]};
    if(sql.includes('INSERT INTO daily_supplies'))return {rows:[{id:'supply'}]};
    return {rows:[]};
  },release(){}};
  await postDailyStock({connect:async()=>db},user,'supply',value,'request');
  const update=queries.find(q=>q.sql.includes('UPDATE inventory_items'));
  const tx=queries.find(q=>q.sql.includes('INSERT INTO inventory_transactions'));
  assert.equal(update.args[1],2);
  assert.equal(tx.args[4],0);
  assert.equal(tx.args[5],2);
});

test('retry returns the existing posting and incompatible units roll back',async()=>{
  const retry=mockPool({prior:{id:'existing'}});
  assert.equal((await postDailyStock(retry,user,'purchase',value,'request',{}, {price:250,basis:'weight'})).id,'existing');
  assert.ok(!retry.queries.some(q=>q.sql.includes('UPDATE inventory_items')));
  const mismatch=mockPool({unit:'litre'});
  await assert.rejects(postDailyStock(mismatch,user,'purchase',value,'request',{destination:'main_inventory'}, {price:250,basis:'weight'}),PostingError);
  assert.ok(mismatch.queries.some(q=>q.sql==='ROLLBACK'));
});

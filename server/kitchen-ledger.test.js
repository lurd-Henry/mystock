import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDay, closingBalance, portionUpdate, summarizeKitchenWeek, readKitchenDays } from './kitchen-ledger.js';

test('date arithmetic crosses month and year boundaries',()=>{
  assert.equal(nextDay('2026-12-31'),'2027-01-01');
  assert.equal(nextDay('2028-02-28'),'2028-02-29');
});

test('portion edits preserve opening balance and reject invalid usage',()=>{
  assert.equal(closingBalance({opening_portions:15,prepared_portions:5,used_portions:8}),12);
  assert.deepEqual(portionUpdate({opening_portions:15},20,8),{prepared:5,used:8,remaining:12});
  for(const [total,used] of [[14,0],[20,21],[20,-1],[-1,0],[1.5,0]])
    assert.throws(()=>portionUpdate({opening_portions:15},total,used));
});

test('weekly totals exclude carried opening portions and count each receipt once',()=>{
  const base={batch_id:'batch',item_id:'item',item_name:'Chicken',received_date:'2026-12-13',weight:1.2,weight_unit:'kg',item_count:2,count_unit:'pieces'};
  const days=[
    {...base,usage_date:'2026-12-14',previous_day_id:'prior',opening_portions:15,prepared_portions:5,used_portions:8},
    {...base,usage_date:'2026-12-15',previous_day_id:'monday',opening_portions:12,prepared_portions:10,used_portions:5}
  ];
  const [batch]=summarizeKitchenWeek(days,'2026-12-14','2026-12-20');
  assert.equal(batch.prepared,15);
  assert.equal(batch.used,13);
  assert.equal(batch.remaining,17);
  assert.equal(batch.received_in_week,false);
  assert.equal(batch.carried_forward,true);
});

test('lazy rollover carries portions and unportioned batches without inventory movements',async()=>{
  const inserts=[];
  const db={
    async query(sql,args){
      if(sql.includes('clock_timestamp()'))return {rows:[{today:'2026-12-19'}]};
      if(sql.includes('SELECT id FROM teams'))return {rows:[{id:'team'}]};
      if(sql.includes('LEFT JOIN LATERAL'))return {rows:[
        {id:'portioned',day_id:'old',usage_date:'2026-12-17',opening_portions:0,prepared_portions:20,used_portions:5},
        {id:'unportioned',day_id:'other',usage_date:'2026-12-17',opening_portions:0,prepared_portions:0,used_portions:0},
        {id:'finished',day_id:'done',usage_date:'2026-12-17',opening_portions:0,prepared_portions:2,used_portions:2}
      ]};
      if(sql.includes('INSERT INTO kitchen_usage_days'))inserts.push(args);
      return {rows:[]};
    },
    release(){}
  };
  await readKitchenDays({connect:async()=>db},'team','2026-12-19','2026-12-19');
  assert.equal(inserts.length,2);
  assert.deepEqual(inserts[0][2],['2026-12-18','2026-12-19']);
  assert.deepEqual(inserts[0][4],[15,15]);
  assert.deepEqual(inserts[1][4],[0,0]);
  assert.equal(inserts[0][3][0],'old');
  assert.equal(inserts[0][3][1],inserts[0][1][0]);
});

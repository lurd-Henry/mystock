import test from 'node:test';
import assert from 'node:assert/strict';
import { stockExport } from './stock-export.js';
import { reconcileStock } from './stock-reconciliation.js';

const row=(name,sourceId,quantity,location,unit='kg')=>({team_id:'t',name,sourceId,quantity,location,unit,threshold:5});
test('exports current main and kitchen balances without adding transfer history',async()=>{
  const groups=reconcileStock([
    row('Prawns','i',2,'inventory'),row('Prawns','i',8,'kitchen'),
    row('Rice','g',4,'ingredient'),{...row('Grilled Prawns','split',3,'kitchen'),sourceName:null}
  ]);
  const pool={query:async(sql,args)=>{
    assert.deepEqual(args,['t']);
    return {rows:sql.includes('inventory_items')?[{id:'i',name:'Prawns',category:'Seafoods'}]:
      [{id:'g',name:'Rice',stock_unit:'kg'},{id:'empty',name:'Salt',stock_unit:null}]};
  }};
  const load=async(_pool,team,options)=>{assert.equal(team,'t');assert.equal(options.includeAll,true);return groups;};
  const inventory=await stockExport(pool,'t','inventory',{load});
  assert.equal(inventory.find(r=>r.name==='Prawns').total,10);
  assert.equal(inventory.find(r=>r.name==='Prawns').kitchen,8);
  const ingredients=await stockExport(pool,'t','ingredients',{load});
  assert.equal(ingredients.find(r=>r.name==='Rice').kitchen,4);
  assert.equal(ingredients.find(r=>r.name==='Salt').totalStatus,'Not recorded');
});
test('rejects unknown registers',async()=>{
  await assert.rejects(stockExport({},'t','other'));
});

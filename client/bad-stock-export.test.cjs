const test=require('node:test');
const assert=require('node:assert/strict');

test('daily filtered export retains supplier returns separately from replacements',async()=>{
  const {filterBadStock}=await import('./src/bad-stock-filter.js');
  const {badStockHeadings,badStockExportRows}=await import('./src/bad-stock-export.js');
  const rows=[
    {item_name:'Prawns',quantity:5,unit:'kg',supplier_returned_quantity:3,resupplied_quantity:1,
      outstanding_quantity:2,recorded_at:'2026-12-01T23:30:00Z',recorded_by_name:'Henry'},
    {item_name:'Rice',quantity:2,unit:'kg',recorded_at:'2026-12-01T10:00:00Z'}
  ];
  const visible=filterBadStock(rows,'2026-12-02','2026-12-02','prawn');
  const exported=badStockExportRows(visible,{excel:true});
  assert.equal(exported.length,1);
  assert.equal(exported[0].length,badStockHeadings.length);
  assert.equal(exported[0][4],3);
  assert.equal(exported[0][5],1);
  assert.equal(exported[0][11].style,2);
  assert.match(badStockExportRows(visible)[0][11],/0?2 Dec 2026/);
});

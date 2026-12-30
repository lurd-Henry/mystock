const test=require('node:test');
const assert=require('node:assert/strict');

test('production and item notes remain distinguishable in exported rows',async()=>{
  const {productionNotes}=await import('./src/kitchen-production-notes.js');
  assert.equal(productionNotes({notes:'Lunch service'},{notes:'Trimmed'}),'Production: Lunch service\nItem: Trimmed');
  assert.equal(productionNotes({notes:'Lunch service'},{}),'Lunch service');
  assert.equal(productionNotes({}, {notes:'Trimmed'}),'Trimmed');
  assert.equal(productionNotes({notes:'Same'},{notes:'Same'}),'Same');
  assert.equal(productionNotes({},{}),'');
});

test('PDF retains both lines of a production note',async()=>{
  const {reportPdf}=await import('./src/report-downloads.js');
  const pdf=reportPdf({title:'Production',period:'Today',headings:['Notes'],rows:[['Production: Lunch\nItem: Trimmed']]});
  assert.ok(pdf.includes('(Production: Lunch)'));
  assert.ok(pdf.includes('(Item: Trimmed)'));
});

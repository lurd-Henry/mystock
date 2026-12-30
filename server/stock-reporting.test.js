import test from 'node:test';
import assert from 'node:assert/strict';
import { deductionReport, dailyRegisterReport, reportRange } from './stock-reporting.js';
import { reconcileStock } from './stock-reconciliation.js';
import { restockItems } from './stock-email.js';
import { restockHtml, restockXlsx } from './restock-report.js';
import { deductionExport, dailyExport, quantitySummary } from '../client/src/stock-report-data.js';
import { xlsxBlob } from '../client/src/xlsx-download.js';
import { reportPdf } from '../client/src/report-downloads.js';
import { collectReportPages } from '../client/src/report-pages.js';

function unzipStored(bytes){
  const b=Buffer.from(bytes),files={};let pos=0;
  while(b.readUInt32LE(pos)===0x04034b50){
    const size=b.readUInt32LE(pos+18),nameSize=b.readUInt16LE(pos+26),extra=b.readUInt16LE(pos+28);
    const name=b.subarray(pos+30,pos+30+nameSize).toString();
    const start=pos+30+nameSize+extra;files[name]=b.subarray(start,start+size).toString();pos=start+size;
  }
  return files;
}
test('location alert and consolidated email describe the same balances',()=>{
  const records=[{team_id:'t',sourceId:'1',name:'Prawns',unit:'pieces',quantity:0,threshold:5,location:'inventory'},
    {team_id:'t',sourceId:'1',name:'Marinated Prawns',unit:'pieces',quantity:10,location:'kitchen'}];
  const items=restockItems(reconcileStock(records),'t');
  assert.equal(items.length,1);
  const html=restockHtml(items),sheet=unzipStored(restockXlsx(items))['xl/worksheets/sheet1.xml'];
  for(const s of [html,sheet])for(const value of ['LOW IN INVENTORY','Out of Stock','Available','Prawns'])assert.ok(s.includes(value));
  assert.equal(items[0].report.total.quantity,10);
});
test('inclusive WAT date range and unpaginated deduction export use read-only queries',async()=>{
  assert.deepEqual(reportRange({from:'2028-02-29',to:'2028-03-01'}),{from:'2028-02-29',to:'2028-03-01'});
  assert.equal(reportRange({from:'2026-02-29'}),null);
  assert.equal(reportRange({from:'2026-12-02',to:'2026-12-01'}),null);
  const calls=[],pool={query:async(sql,args)=>{calls.push([sql,args]);return {rows:sql.startsWith('SELECT count')?[{count:120}]:Array.from({length:args.length===3?120:50},(_,id)=>({id}))};}};
  const range={from:'2026-12-01',to:'2026-12-01'};
  assert.equal((await deductionReport(pool,'team',range,50,50)).rows.length,50);
  assert.equal((await deductionReport(pool,'team',range)).rows.length,120);
  assert.match(calls[0][0],/Africa\/Lagos/);assert.match(calls[1][0],/LIMIT/);
  assert.doesNotMatch(calls[3][0],/LIMIT/);assert.deepEqual(calls[3][1],['team',range.from,range.to]);
  for(const [sql] of calls)assert.match(sql,/^SELECT/);
});
test('daily reports read complete date ranges and link resupply records',async()=>{
  const calls=[],pool={query:async(sql,args)=>{calls.push([sql,args]);return {rows:[]};}};
  await dailyRegisterReport(pool,'team','supply',{from:'',to:''});
  await dailyRegisterReport(pool,'team','purchase',{from:'2026-12-01',to:'2026-12-31'});
  assert.match(calls[0][0],/bad_stock_resupplies/);assert.deepEqual(calls[0][1],['team',null,null]);
  assert.match(calls[1][0],/daily_purchases/);assert.doesNotMatch(calls[1][0],/LIMIT/);
  assert.deepEqual(calls[1][1],['team','2026-12-01','2026-12-31']);
});
test('exports include all measures, purchase totals and resupply links',async()=>{
  const record={id:'entry',transaction_id:'tx',entry_time:'2026-12-01T09:00:00Z',item_name:'Rice',
    item_count:2,count_unit:'bag',weight_kg:10,unit_price:125.5,price_basis:'weight',bad_stock_id:'bad',recorded_by_name:'Henry'};
  const supply=dailyExport([record],'supply'),purchase=dailyExport([record],'purchase');
  assert.equal(supply.rows.length,2);assert.equal(supply.rows[0].at(-1),'bad');
  assert.deepEqual(purchase.headings,['Item Name','Count / Weight','Total Price','Recorded By']);
  assert.equal(purchase.rows.length,1);
  assert.equal(purchase.rows[0][1],'2 bag / 10 kg');
  assert.equal(purchase.rows[0][2].value,1255);
  assert.deepEqual(quantitySummary([{quantity:1000,unit:'g'},{quantity:1,unit:'kg'}]),[['kg',2]]);
  const blob=xlsxBlob(purchase.headings,purchase.rows,purchase),files=unzipStored(await blob.arrayBuffer());
  assert.match(files['xl/styles.xml'],/numFmtId="165"/);
  assert.match(files['xl/worksheets/sheet1.xml'],/1255/);
  assert.doesNotMatch(files['xl/worksheets/sheet1.xml'],/Summary/);
  const supplyFiles=unzipStored(await xlsxBlob(supply.headings,supply.rows,supply).arrayBuffer());
  assert.match(supplyFiles['xl/worksheets/sheet1.xml'],/Summary/);
  const d=deductionExport([{id:'tx',created_at:record.entry_time,item_name:'Rice',quantity:10,unit:'kg',count_quantity:2,count_unit:'bag'}]);
  assert.equal(d.rows.length,2);assert.deepEqual(d.summary[0],['Transactions',1]);
  const pdf=reportPdf({title:'Daily Stock Deduction Report',period:'2026-12-01',headings:d.headings,rows:d.pdfRows,summary:d.summary,table:true});
  assert.ok(pdf.startsWith('%PDF-1.4'));assert.ok(pdf.includes('Summary'));assert.ok(pdf.includes('tx'));
  assert.ok(reportPdf({title:'Report',period:'All',headings:['Item'],rows:[],table:true}).includes('No records'));
});
test('exports collect every page, including an empty final page',async()=>{
  const records=Array.from({length:1000},(_,id)=>({id})),offsets=[];
  const result=await collectReportPages(async(offset,limit)=>{
    offsets.push(offset);return {entries:records.slice(offset,offset+limit)};
  },'entries');
  assert.deepEqual(offsets,[0,500,1000]);assert.equal(result.length,1000);assert.equal(result.at(-1).id,999);
  const empty=await collectReportPages(async()=>({rows:[],count:0}),'rows');
  assert.deepEqual(empty,[]);
});

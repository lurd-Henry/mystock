import test from 'node:test';
import assert from 'node:assert/strict';
import { lagosClock, duePeriods, periodEnding, reportTime, buildOperationalSnapshot, groupedQuantities, loadOperationalData } from './operational-reports.js';
import { operationalEmail } from './operational-email-template.js';
import { queueOperationalReports, deliverOperationalReports, deliveryOutcome } from './operational-report-worker.js';

test('Lagos schedule handles Sunday, month end, leap years and missed runs',()=>{
  const before=new Date('2023-12-31T20:59:00Z'),due=new Date('2023-12-31T21:00:00Z');
  assert.deepEqual(lagosClock(due),{date:'2023-12-31',time:'22:00'});
  assert.equal(duePeriods('2023-12-31','daily',before).periods.length,0);
  assert.deepEqual(duePeriods('2023-12-31','weekly',due).periods,[{start:'2023-12-25',end:'2023-12-31'}]);
  assert.deepEqual(duePeriods('2023-12-31','monthly',due).periods,[{start:'2023-12-01',end:'2023-12-31'}]);
  assert.deepEqual(periodEnding('2028-02-29','monthly'),{start:'2028-02-01',end:'2028-02-29'});
  assert.equal(periodEnding('2028-02-28','monthly'),null);
  assert.equal(duePeriods('2023-12-30','daily',new Date('2024-01-01T22:00:00Z')).periods.length,3);
  assert.equal(duePeriods('2023-12-31','daily',before,'21:00').periods.length,1);
  assert.throws(()=>reportTime('25:00'));
});
test('returned quantities are independent of replacement and older replacements are period events',()=>{
  const snapshot=buildOperationalSnapshot('bad_stock',{entries:[
    {item_name:'Fish',quantity:5,unit:'kg',supplier_returned_quantity:5,resupply_required:true,replacement_total:0},
    {item_name:'Rice',quantity:4,unit:'kg',supplier_returned_quantity:0,resupply_required:false,replacement_total:0},
    {item_name:'Prawns',quantity:10,unit:'pieces',supplier_returned_quantity:8,returned_quantity:8,resupply_required:true,replacement_total:3},
    {item_name:'Oil',quantity:2,unit:'litres',supplier_returned_quantity:null,resupply_required:true,replacement_total:2}
  ],events:[{bad_stock_id:'older',quantity:2,unit:'kg',event_type:'Received',event_time:'2026-12-01T12:00:00Z'}]});
  assert.equal(snapshot.rows[0].resupply_status,'Awaiting Resupply');
  assert.equal(snapshot.rows[1].not_returned,4);
  assert.equal(snapshot.rows[2].outstanding_quantity,5);
  assert.equal(snapshot.rows[3].resupply_status,'Fully Resupplied');
  assert.equal(snapshot.summary.unknownReturn,1);
  assert.deepEqual(snapshot.summary.periodReplacement,[{unit:'kg',quantity:2}]);
  const mail=operationalEmail('weekly','bad_stock',{start:'2026-11-30',end:'2026-12-06'},snapshot);
  assert.match(mail.html,/Replacement movements in this period/);assert.match(mail.html,/older/);
  assert.match(mail.html,/Not recorded/);
});
test('supply and purchase remain separate and monetary totals and units are accurate',()=>{
  const entries=[{item_name:'Rice',item_count:2,count_unit:'bag',weight_kg:5,unit_price:100,price_basis:'weight',stock_destination:'kitchen_ingredients'}];
  const purchase=buildOperationalSnapshot('purchase',{entries});
  assert.equal(purchase.summary.expenditure,500);assert.equal(purchase.summary.transactions,1);
  assert.equal(purchase.summary.byDestination[0].name,'Kitchen Ingredients');
  assert.deepEqual(groupedQuantities([{quantity:1000,unit:'g'},{quantity:1,unit:'kg'}]),[{unit:'kg',quantity:2}]);
  const supply=buildOperationalSnapshot('supply',{entries,events:[{quantity:2,unit:'bag'},{quantity:-1,unit:'bag'}]});
  assert.deepEqual(supply.summary.replacement,[{unit:'bag',quantity:1}]);
  for(const module of ['supply','purchase','bad_stock']){
    const empty=buildOperationalSnapshot(module,{entries:[],events:[]});
    const mail=operationalEmail('monthly',module,{start:'2026-12-01',end:'2026-12-31'},empty);
    assert.match(mail.html,/No activity/);assert.match(mail.subject,/December 2026/);
  }
  assert.match(operationalEmail('daily','purchase',{start:'2026-12-01',end:'2026-12-01'},purchase).html,/Kitchen Ingredients/);
});
test('data queries use local boundaries and include old-record replacement events',async()=>{
  const calls=[],db={query:async(sql,args)=>{calls.push([sql,args]);return {rows:[]};}};
  await loadOperationalData(db,'team','supply',{start:'2026-12-01',end:'2026-12-07'});
  await loadOperationalData(db,'team','purchase',{start:'2026-12-01',end:'2026-12-07'});
  await loadOperationalData(db,'team','bad_stock',{start:'2026-12-01',end:'2026-12-07'});
  assert.match(calls[0][0],/daily_supplies/);assert.match(calls[2][0],/daily_purchases/);
  assert.match(calls[1][0],/r.created_at/);assert.match(calls[1][0],/r.reversed_at/);
  assert.match(calls[3][0],/supplier_returned_quantity|b\.\*/);
  for(const [sql,args] of calls){assert.match(sql,/Africa\/Lagos/);assert.deepEqual(args,['team','2026-12-01','2026-12-07']);}
});
test('only explicit SMTP rejection is retried; uncertain outcomes are held',()=>{
  assert.equal(deliveryOutcome({responseCode:451},1),'pending');
  assert.equal(deliveryOutcome({responseCode:451},5),'failed');
  assert.equal(deliveryOutcome({responseCode:550},1),'failed');
  assert.equal(deliveryOutcome(new Error('timeout'),1),'uncertain');
});
test('restarting the scheduler does not create duplicate period runs',async()=>{
  const cursors=new Map(['daily','weekly','monthly'].map(f=>[f,'2023-12-31'])),runs=new Map(),deliveries=[];
  const query=async(sql,args=[])=>{
    if(sql==='SELECT id FROM teams')return {rows:[{id:'team'}]};
    if(sql.includes('SELECT to_char(next_date'))return {rows:[{next_date:cursors.get(args[1])}]};
    if(sql.includes('SELECT email FROM users'))return {rows:[{email:'manager@example.com'}]};
    if(sql.includes('INSERT INTO operational_report_runs')){
      const key=args.slice(1,6).join('|');if(runs.has(key))return {rows:[]};
      runs.set(key,args[0]);return {rows:[{id:args[0]}]};
    }
    if(sql.includes('INSERT INTO operational_report_deliveries'))deliveries.push(args);
    if(sql.includes('UPDATE operational_report_schedule'))cursors.set(args[1],args[2]);
    return {rows:[]};
  };
  const pool={query,connect:async()=>({query,release(){}})};
  const options={now:new Date('2023-12-31T21:01:00Z'),load:async()=>({entries:[],events:[]})};
  assert.equal(await queueOperationalReports(pool,options),9);
  assert.equal(await queueOperationalReports(pool,options),0);
  assert.equal(runs.size,9);assert.equal(deliveries.length,9);
});
test('delivery claims are held on uncertain outcomes and never retried automatically',async()=>{
  const deliveries=[{id:'a',run_id:'r',attempts:1}],states=[];
  const pool={query:async(sql,args=[])=>{
    if(sql.includes("SET status='uncertain'"))return {rows:[]};
    if(sql.includes("SET status='sending'"))return {rows:deliveries.splice(0,1)};
    if(sql.includes('SELECT *,to_char'))return {rows:[{team_id:'team'}]};
    if(sql.includes('SELECT email FROM users'))return {rows:[{email:'manager@example.com'}]};
    if(sql.includes('SELECT *,to_char'))return {rows:[]};
    if(sql.includes('SET status=$2'))states.push(args[1]);
    return {rows:[]};
  }};
  // Supply the claimed recipient just as the database claim does.
  deliveries[0].recipient='manager@example.com';
  const result=await deliverOperationalReports(pool,async()=>{throw new Error('connection lost');});
  assert.equal(result.uncertain,1);assert.deepEqual(states,['uncertain']);
  assert.equal((await deliverOperationalReports(pool,async()=>{})).sent,0);
});
test('each module delivers its own rendered report once',async()=>{
  const pending=['supply','purchase','bad_stock'].map((module,i)=>({id:'d'+i,run_id:module,recipient:'manager@example.com',attempts:1}));
  const runs=new Map(pending.map(d=>[d.run_id,{team_id:'team',module:d.run_id,frequency:'daily',
    start:'2026-12-01',finish:'2026-12-01',snapshot:buildOperationalSnapshot(d.run_id,{entries:[],events:[]})}]));
  const sent=[],messages=[];
  const pool={query:async(sql,args=[])=>{
    if(sql.includes("SET status='sending'"))return {rows:pending.splice(0,1)};
    if(sql.includes('SELECT *,to_char'))return {rows:[runs.get(args[0])]};
    if(sql.includes('SELECT email FROM users'))return {rows:[{email:'manager@example.com'}]};
    if(sql.includes('SET status=$2'))sent.push([args[0],args[1]]);
    return {rows:[]};
  }};
  const send=async run=>{
    messages.push(operationalEmail(run.frequency,run.module,{start:run.start,end:run.finish},run.snapshot));
    return {messageId:'accepted'};
  };
  assert.equal((await deliverOperationalReports(pool,send)).sent,3);
  assert.equal((await deliverOperationalReports(pool,send)).sent,0);
  assert.deepEqual(sent,[['d0','sent'],['d1','sent'],['d2','sent']]);
  assert.equal(new Set(messages.map(m=>m.subject)).size,3);
});

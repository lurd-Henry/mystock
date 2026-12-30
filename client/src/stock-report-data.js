import { excelDate, excelMoney } from './xlsx-download.js';

const units={kg:['kg',1],g:['kg',.001],litres:['litres',1],litre:['litres',1],l:['litres',1],ml:['litres',.001],
  piece:['pieces',1],pieces:['pieces',1],pc:['pieces',1],pcs:['pieces',1]};
export function quantitySummary(measures) {
  const totals=new Map();
  for(const {quantity,unit} of measures){
    const raw=String(unit||'units').trim().toLowerCase(),[u,f]=units[raw]||[raw,1];
    totals.set(u,(totals.get(u)||0)+Number(quantity)*f);
  }
  return [...totals].sort(([a],[b])=>a.localeCompare(b)).map(([u,q])=>[u,Math.round(q*1e6)/1e6]);
}
export function measuresFor(r) {
  const m=[];
  if(Number(r.item_count??r.count_quantity)>0)m.push({quantity:Number(r.item_count??r.count_quantity),unit:r.count_unit||'pieces'});
  if(Number(r.weight_kg??r.quantity)>0)m.push({quantity:Number(r.weight_kg??r.quantity),unit:r.unit||'kg'});
  if(Number(r.volume_litres)>0)m.push({quantity:Number(r.volume_litres),unit:'litres'});
  return m;
}
export const watTime=value=>new Date(value).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT';
function summaryFor(records,measures,label){
  return [['Transactions',records.length],...quantitySummary(measures).map(([u,q])=>['Total '+u,q]),...(!measures.length?[['Total quantities',0]]:[])];
}
export function deductionExport(records) {
  const headings=['Deduction date/time (WAT)','Item','Quantity deducted','Unit','Destination / reason','Performed by','Transaction ID'];
  const all=records.flatMap(measuresFor);
  const rows=records.flatMap(r=>{
    const m=measuresFor(r);return (m.length?m:[{quantity:0,unit:''}]).map(v=>[
      excelDate(r.created_at),r.item_name,v.quantity,v.unit,[r.received_by,r.notes,r.reversed?'Reversed':''].filter(Boolean).join(' · '),r.performed_by||'',r.id]);
  });
  const pdfRows=records.flatMap(r=>(measuresFor(r).length?measuresFor(r):[{quantity:0,unit:''}]).map(v=>[
    watTime(r.created_at),r.item_name,v.quantity,v.unit,[r.received_by,r.notes,r.reversed?'Reversed':''].filter(Boolean).join(' · '),r.performed_by||'',r.id]));
  return {headings,rows,pdfRows,summary:summaryFor(records,all),widths:[25,30,20,16,40,25,40]};
}
export function dailyExport(records,kind) {
  const purchase=kind==='purchase';
  if(purchase){
    const rows=records.map(r=>{
      const quantity=measuresFor(r).map(m=>m.quantity+' '+m.unit).join(' / ');
      const basis=r.price_basis==='weight'?r.weight_kg:r.item_count;
      const total=r.unit_price==null||basis==null?'':excelMoney(Math.round(Number(r.unit_price)*Number(basis)*100)/100);
      return [r.item_name,quantity,total,r.recorded_by_name||''];
    });
    return {headings:['Item Name','Count / Weight','Total Price','Recorded By'],rows,widths:[32,28,20,26],summary:[]};
  }
  const headings=[(purchase?'Purchase':'Supply')+' date/time (WAT)','Item','Quantity','Unit',
    ...(purchase?['Unit price (NGN)','Total (NGN)']:[]),'Supplier','Recorded by','Reference','Notes',
    ...(!purchase?['Bad-stock resupply','Linked bad-stock reference']:[])];
  const rows=records.flatMap(r=>{
    const m=measuresFor(r);return (m.length?m:[{quantity:0,unit:''}]).map((v,index)=>{
      const priced=purchase&&((r.price_basis==='weight'&&v.unit==='kg')||(r.price_basis==='count'&&v.unit===r.count_unit))&&m.length>0;
      return [excelDate(r.entry_time),r.item_name,v.quantity,v.unit,...(purchase?[priced?excelMoney(r.unit_price):'',priced?excelMoney(Math.round(Number(r.unit_price)*v.quantity*100)/100):'']:[]),
        r.supplier_name||r.vendor_name||'',r.recorded_by_name||'',r.transaction_id||r.id,r.notes||r.description||'',
        ...(!purchase?[r.bad_stock_id?'Yes':'No',r.bad_stock_id||'']:[])];
    });
  });
  const summary=summaryFor(records,records.flatMap(measuresFor));
  if(purchase)summary.push(['Total expenditure (NGN)',excelMoney(Math.round(records.reduce((sum,r)=>sum+Number(r.unit_price||0)*Number(r.price_basis==='weight'?r.weight_kg:r.item_count||0),0)*100)/100)]);
  else for(const [u,q] of quantitySummary(records.filter(r=>r.bad_stock_id&&!r.reversed_at).flatMap(measuresFor)))summary.push(['Resupply '+u,q]);
  return {headings,rows,summary,widths:headings.map((_,i)=>i===0?25:i===1?30:22)};
}

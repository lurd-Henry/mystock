import { emailEscape as esc } from './restock-report.js';

const names={supply:'Supply',purchase:'Purchase',bad_stock:'Bad Stock'};
const fmt=n=>Number(n).toLocaleString('en-NG',{maximumFractionDigits:3});
const money=n=>`₦${Number(n).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const quantities=rows=>(rows||[]).map(r=>fmt(r.quantity)+' '+r.unit).join(' · ')||'None';
const time=v=>new Date(v).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT';
const date=v=>new Date(v+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
export function operationalEmail(frequency,module,period,snapshot){
  const label=frequency[0].toUpperCase()+frequency.slice(1)+' '+names[module]+' Report';
  const subject='MyStock | '+label+' | '+(frequency==='weekly'?'Week Ending ': '')+
    (frequency==='monthly'?new Date(period.end+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',month:'long',year:'numeric'}):date(period.end));
  const s=snapshot.summary,summary=[['Transactions',s.transactions]];
  if(module==='bad_stock'){
    summary[0]=['Bad-stock records',s.transactions];
    for(const [label,key] of [['Original','original'],['Returned to supplier','returned'],['Not returned','notReturned'],
      ['Resupplied for records in period','resupplied'],['Outstanding replacement','outstanding'],['Replacement movements in period (net)','periodReplacement']])
      summary.push([label,quantities(s[key])]);
    summary.push(['Return quantity not recorded',s.unknownReturn],['Partially resupplied',s.partial],
      ['Fully resupplied',s.complete],['Awaiting resupply',s.awaiting]);
  }else{
    summary.push(['Quantities',quantities(s.quantities)]);
    if(module==='supply')summary.push(['Bad-stock replacements in period (net)',quantities(s.replacement)]);
    if(module==='purchase')summary.push(['Total expenditure',money(s.expenditure)]);
    if(frequency==='monthly'){
      const breakdown=module==='supply'?[['Suppliers',s.bySupplier,false]]:[['Items',s.byItem,true],['Destinations',s.byDestination,true]];
      for(const [title,values,priced] of breakdown)for(const v of values)summary.push([title+' · '+v.name,priced?money(v.total):v.total]);
    }
  }
  let headings,rows;
  if(module==='bad_stock'){
    headings=['Item','Source','Original','Returned','Not returned','Resupplied','Outstanding','Status','Recorded','Recorded by'];
    rows=snapshot.rows.map(r=>[r.item_name,r.source_location||'Legacy record',fmt(r.quantity)+' '+r.unit,r.returned==null?'Not recorded':fmt(r.returned)+' '+r.unit,
      r.not_returned==null?'Not recorded':fmt(r.not_returned)+' '+r.unit,fmt(r.resupplied_quantity)+' '+r.unit,
      fmt(r.outstanding_quantity)+' '+r.unit,r.resupply_status,time(r.recorded_at),r.recorded_by_name||'Not recorded']);
  }else{
    headings=['Item','Quantity',...(module==='purchase'?['Total price','Destination']:['Destination','Supplier','Bad-stock resupply','Reference']),'Recorded by','Date / time'];
    rows=snapshot.rows.map(r=>[r.item_name,quantities(r.quantities),...(module==='purchase'?
      [money(r.total_price),r.stock_destination==='kitchen_ingredients'?'Kitchen Ingredients':'Main Inventory']:
      [r.stock_destination==='kitchen_ingredients'?'Kitchen Ingredients':'Main Inventory',r.supplier_name||r.vendor_name||'Not recorded',r.bad_stock_id?(r.reversed_at?'Reversed':'Yes'):'No',r.bad_stock_id||'-']),
      r.recorded_by_name||'Not recorded',time(r.entry_time)]);
  }
  if(snapshot.rows.some(r=>r.proteinClassification?.parent||r.proteinClassification?.status==='review')){
    headings.push('Protein category');
    rows=rows.map((row,i)=>[...row,snapshot.rows[i].proteinClassification?.parent||
      (snapshot.rows[i].proteinClassification?.status==='review'?'Needs review':'')]);
  }
  const eventHead=['Item','Quantity','Action','Date / time','Recorded by','Bad-stock reference'];
  const eventRows=(snapshot.events||[]).map(r=>[r.item_name,fmt(Math.abs(Number(r.quantity)))+' '+r.unit,r.event_type,time(r.event_time),r.recorded_by_name||'Not recorded',r.bad_stock_id]);
  const cell='padding:9px 12px;border:1px solid #e2e8f0;text-align:left;vertical-align:top;';
  const table=(heads,values)=>values.length?'<table style="border-collapse:collapse;font:14px Arial,sans-serif;color:#1e293b;width:100%"><thead><tr>'+
    heads.map(h=>`<th style="${cell}background:#312e81;color:white">${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+
    values.map((row,i)=>`<tr style="background:${i%2?'#f1f5f9':'#ffffff'}">`+row.map(v=>`<td style="${cell}">${esc(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>':
    '<p style="color:#64748b">No activity recorded for this period.</p>';
  const periodLabel=date(period.start)+(period.start===period.end?'':' – '+date(period.end));
  const events=module!=='purchase'&&frequency!=='daily'&&eventRows.length;
  const html=`<div style="font:14px Arial,sans-serif;color:#1e293b"><h2 style="color:#312e81">MyStock · ${esc(label)}</h2>
    <p style="color:#64748b">${esc(periodLabel)} · Africa/Lagos</p><h3 style="color:#312e81">Summary</h3>`+
    table(['Measure','Total'],summary)+'<h3 style="color:#312e81">Transactions</h3>'+table(headings,rows)+
    (events?'<h3 style="color:#312e81">Replacement movements in this period</h3>'+table(eventHead,eventRows):'')+
    (module==='bad_stock'&&s.unknownReturn?'<p>Unrecorded supplier returns are excluded from return totals. Replacement is tracked separately.</p>':'')+'</div>';
  const text=[label,periodLabel,...summary.map(r=>r.join(': ')),...rows.map(r=>r.join(' | ')),
    ...(events?['Replacement movements',...eventRows.map(r=>r.join(' | '))]:[])].join('\n');
  return {subject,html,text};
}

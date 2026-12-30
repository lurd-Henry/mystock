import { operationalEmail } from './operational-email-template.js';
import { emailEscape as esc } from './restock-report.js';
import { proteinSummariesForAlerts, proteinTotals } from './protein-classification.js';

export function adminInventoryEmail(period,s){
  const date=period.end,fmt=n=>Number(n).toLocaleString('en-NG',{maximumFractionDigits:3});
  const out=s.stock.filter(r=>r.report?.total.status==='Out of Stock').length;
  const low=s.stock.filter(r=>r.report?.total.status==='Low Stock').length;
  const overview=[['Supply transactions',s.supply.summary.transactions],['Purchase transactions',s.purchase.summary.transactions],
    ['Bad-stock records',s.bad_stock.summary.transactions],['Purchase expenditure','₦'+fmt(s.purchase.summary.expenditure)],
    ['Low across organisation',low],['Out across organisation',out],['Items requiring attention',s.stock.length]];
  const cell='padding:8px;border:1px solid #e2e8f0;text-align:left;vertical-align:top;';
  const table=(headers,rows)=>rows.length?`<table style="border-collapse:collapse;width:100%;font:14px Arial,sans-serif"><thead><tr>`+
    headers.map(h=>`<th style="${cell}background:#312e81;color:#fff">${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+
    rows.map((r,i)=>`<tr style="background:${i%2?'#f1f5f9':'#fff'}">`+r.map(v=>`<td style="${cell}">${esc(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>':'<p>No items require attention.</p>';
  const location=(r,key)=>r.report?.[key]?`${fmt(r.report[key].quantity)} ${r.unit} · ${r.report[key].status} · threshold ${r.report[key].threshold??'not set'}`:'Not recorded';
  const stockRows=s.stock.map(r=>[r.name,r.report?.label||r.level,location(r,'main'),location(r,'kitchen'),location(r,'total')]);
  const proteinRows=proteinSummariesForAlerts(s.stock).flatMap(p=>p.products.flatMap(item=>
    item.measures.map(m=>[p.category,p.status,proteinTotals(p),item.name,m.quantity+' '+m.unit,
      m.status==='out'?'Out of Stock':m.status==='low'?'Low Stock':'In Stock'])));
  const sections=['supply','purchase','bad_stock'].map(m=>operationalEmail('daily',m,period,s[m]));
  const heading='MyStock Daily Inventory Report - '+new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
  const generated=new Date(s.generated_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT';
  const html=`<div style="font:14px Arial,sans-serif;color:#1e293b;max-width:900px;margin:auto">
    <h2 style="color:#312e81">MyStock · Daily Inventory Report</h2><p>Reporting date: ${esc(date)} · Generated: ${esc(generated)}</p>
    <h3 style="color:#312e81">Daily inventory overview</h3>`+table(['Measure','Total'],overview)+
    sections[0].html+sections[1].html+`<h3 style="color:#312e81">Current stock requiring attention</h3>`+
    table(['Item','Alert','Main Inventory','Kitchen Storage','Organisation total'],stockRows)+
    (proteinRows.length?'<h3>Protein category availability</h3>'+table(['Category','Category status','Category total','Product','Available','Product status'],proteinRows):'')+sections[2].html+
    '<p style="color:#64748b">MyStock · Restaurant inventory operations</p></div>';
  const text=[heading,'Generated: '+generated,...overview.map(r=>r.join(': ')),sections[0].text,sections[1].text,
    'Current stock requiring attention',...stockRows.map(r=>r.join(' | ')),
    ...proteinRows.map(r=>r.join(' | ')),sections[2].text].join('\n');
  return {subject:heading,html,text};
}

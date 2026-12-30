import { proteinSummariesForAlerts, proteinTotals } from './protein-classification.js';
// Generate a paginated PDF attachment using the standard PDF fonts.
export function restockPdf(items,generatedAt=new Date()) {
  const ascii=v=>String(v??'').normalize('NFKD').replace(/[^\x20-\x7e]/g,'?');
  const literal=v=>ascii(v).replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
  const lines=items.flatMap(i=>{
    const status=Number(i.quantity)<=0?'OUT OF STOCK':'LOW STOCK';
    const line=i.urgency+' | '+status+' | '+i.name+' | '+(i.category||'Uncategorized')+
      ' | '+i.quantity+' '+(i.unit||'')+' | Threshold: '+(i.threshold??'Not set');
    return ascii(line).match(/.{1,92}/g)||[''];
  });
  for(const s of proteinSummariesForAlerts(items)){
    lines.push('',...ascii(s.category+' category | '+s.status+' | '+proteinTotals(s)).match(/.{1,92}/g)||[]);
    for(const p of s.products)for(const m of p.measures)
      lines.push(...ascii(p.name+' | '+m.quantity+' '+m.unit+' | '+(m.status==='out'?'Out of Stock':m.status==='low'?'Low Stock':'In Stock')).match(/.{1,92}/g)||[]);
  }
  if(!lines.length)lines.push('No low or out of stock items.');
  const pages=[];
  for(let i=0;i<lines.length;i+=42)pages.push(lines.slice(i,i+42));
  const objects=['','<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const ids=[];
  pages.forEach((entries,index)=>{
    const id=objects.length;ids.push(id);
    const line=(value,y,size)=>'BT /F1 '+size+' Tf 40 '+y+' Td ('+literal(value)+') Tj ET\n';
    let stream=line('LIST OF ITEMS FOR RESTOCK',800,15)+
      line('Generated: '+generatedAt.toISOString(),779,9)+
      line('Urgency | Status | Item | Category | Current quantity | Threshold',758,9);
    entries.forEach((entry,i)=>{stream+=line(entry,735-i*15,9);});
    stream+=line('Page '+(index+1)+' of '+pages.length,35,9);
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(id+1)+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  });
  objects[2]='<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>';
  let pdf='%PDF-1.4\n';const offsets=[0];
  for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=pdf.length;
  pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(const offset of offsets.slice(1))pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(pdf,'ascii');
}

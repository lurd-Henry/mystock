// Download the same rows shown in a report.
function download(name, blob) {
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function downloadCsv(name, headings, rows) {
  const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const content='\uFEFF'+[headings,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  download(name+'.csv',new Blob([content],{type:'text/csv;charset=utf-8'}));
}
// A text PDF using the standard Helvetica font. Pages are numbered.
export function reportPdf({title,restaurant,period,headings,rows}) {
  const ascii=v=>String(v??'').normalize('NFKD').replace(/[^\x20-\x7e]/g,'?');
  const literal=v=>ascii(v).replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
  const lines=[headings.join(' | '),...rows.map(row=>row.join(' | '))].flatMap(line=>{
    const s=ascii(line);return s.match(/.{1,95}/g)||[''];
  });
  const pages=[];
  for(let i=0;i<lines.length;i+=43)pages.push(lines.slice(i,i+43));
  if(!pages.length)pages.push([]);
  const objects=['','<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const ids=[];
  pages.forEach((lines,index)=>{
    const id=objects.length, streamId=id+1;ids.push(id);
    const line=(s,y,size)=>'BT /F1 '+size+' Tf 40 '+y+' Td ('+literal(s)+') Tj ET\n';
    let stream=line(restaurant||'MyStock',800,14)+line(title,778,13)+
      line('Period: '+period+' | Generated: '+new Date().toISOString().slice(0,10),757,9);
    lines.forEach((s,i)=>{stream+=line(s,730-i*15,9);});
    stream+=line('Page '+(index+1)+' of '+pages.length,35,9);
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+streamId+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  });
  objects[2]='<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>';
  let pdf='%PDF-1.4\n';const offsets=[0];
  for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=pdf.length;
  pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(const offset of offsets.slice(1))pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return pdf;
}
export function downloadPdf(name, report) {
  download(name+'.pdf',new Blob([reportPdf(report)],{type:'application/pdf'}));
}

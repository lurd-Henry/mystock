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
export function reportPdf({title,restaurant,period,headings,rows,summary=[],table=false}) {
  if(table)return tablePdf({title,restaurant,period,headings,rows,summary});
  const ascii=v=>String(v??'').normalize('NFKD').replace(/[^\x20-\x7e]/g,'?');
  const literal=v=>ascii(v).replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
  const generated=new Date().toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT';
  const lines=[headings.join(' | '),...(rows.length?rows.map(row=>row.join(' | ')):['No records for this period.']),
    ...(summary.length?['','Summary',...summary.map(row=>row.join(': '))]:[])].flatMap(line=>{
    return String(line).split(/\r?\n/).flatMap(part=>ascii(part).match(/.{1,95}/g)||['']);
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
      line('Period: '+period+' | Generated: '+generated,757,9);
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
function tablePdf({title,restaurant,period,headings,rows,summary}) {
  const literal=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\x20-\x7e]/g,'?').replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
  const text=(v,x,y,size=9,font='F1')=>'BT /'+font+' '+size+' Tf '+x+' '+y+' Td ('+literal(v)+') Tj ET\n';
  const width=762,weights=headings.map((_,i)=>[1.5,1.5,.8,.8,1.8,1.3,2][i]||1);
  const total=weights.reduce((a,b)=>a+b,0),cols=weights.map(w=>width*w/total);
  const wrap=(v,w)=>{
    const s=String(v??'').replace(/\s+/g,' '),limit=Math.max(5,Math.floor((w-10)/5.1)),out=[];
    for(let i=0;i<s.length;i+=limit)out.push(s.slice(i,i+limit));return out.length?out:[''];
  };
  const pages=[];let stream='',y=0;
  function start(){
    stream='0.16 0.13 0.38 rg\n'+text(restaurant||'MyStock',40,560,15,'F2')+text(title,40,537,13,'F2')+
      text('Period: '+period+' | Generated: '+new Date().toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT',40,518);
    y=498;draw(headings,true);
  }
  function draw(values,header=false){
    const lines=values.map((v,i)=>wrap(v,cols[i])),height=Math.max(...lines.map(a=>a.length))*12+8;
    if(header)stream+='0.88 0.86 0.98 rg\n40 '+(y-height)+' '+width+' '+height+' re f\n';
    stream+='0.78 0.78 0.84 RG 0.5 w\n';
    let x=40;
    lines.forEach((cell,i)=>{stream+=x+' '+(y-height)+' '+cols[i]+' '+height+' re S\n';
      stream+='0.12 0.12 0.20 rg\n';cell.forEach((line,j)=>{stream+=text(line,x+4,y-12-j*12,9,header?'F2':'F1');});x+=cols[i];});
    y-=height;
  }
  start();
  for(const row of rows){
    const h=Math.max(...row.map((v,i)=>wrap(v,cols[i]).length))*12+8;
    if(y-h<45&&y<460){pages.push(stream);start();}
    draw(row);
  }
  if(!rows.length){stream+=text('No records for this period.',40,y-20);y-=28;}
  if(summary.length){
    if(y-summary.length*15-30<40){pages.push(stream);start();}
    y-=20;stream+=text('Summary',40,y,11,'F2');y-=16;
    for(const row of summary){stream+=text(row.join(': '),40,y);y-=15;}
  }
  pages.push(stream);
  const objects=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'],ids=[];
  pages.forEach((s,i)=>{
    const id=objects.length;ids.push(id);
    s+='0.2 0.2 0.3 rg\n'+text('Page '+(i+1)+' of '+pages.length,40,22);
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(id+1)+' 0 R >>',
      '<< /Length '+s.length+' >>\nstream\n'+s+'endstream');
  });
  objects[2]='<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>';
  let pdf='%PDF-1.4\n';const offsets=[];
  for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=pdf.length;pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(const offset of offsets)pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  return pdf+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
}
export function downloadPdf(name, report) {
  download(name+'.pdf',new Blob([reportPdf(report)],{type:'application/pdf'}));
}

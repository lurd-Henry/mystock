import { proteinSummariesForAlerts, proteinTotals } from './protein-classification.js';
// Lightweight Excel workbook and email table for the same restock rows.
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export { xml as emailEscape };
const headers=['Urgency','Alert','Item','Category','Main Inventory','Main status','Main threshold','Kitchen Storage','Kitchen status','Kitchen threshold','Total available','Unit','Overall status','Overall threshold','Protein category','Category status','Category totals'];
function row(item) {
  const r=item.report;
  return [item.urgency,r?.label||(Number(item.quantity)<=0?'Out of stock':'Low stock'),item.name,item.category||'Uncategorized',
    r?.main.present?r.main.quantity:'',r?.main.status||'Not Present',r?.main.threshold??'',
    r?.kitchen.present?r.kitchen.quantity:'',r?.kitchen.status||'Not Present',r?.kitchen.threshold??'',
    item.quantity==null?'':Number(item.quantity),item.unit||'',r?.total.status||(Number(item.quantity)<=0?'Out of Stock':'Low Stock'),item.threshold??'',
    item.proteinSummary?.category||'',item.proteinSummary?.status||'',item.proteinSummary?proteinTotals(item.proteinSummary):''];
}
function reportTable(items) {
  const cell='padding:9px 12px;border:1px solid #e2e8f0;text-align:left;vertical-align:top;';
  const columns=['Item','Alert / urgency','Main Inventory','Kitchen Storage','Organisation total'];
  const balance=(r,unit)=>!r||r.status==='Not Present'?'Not Present':
    xml(r.quantity+' '+unit)+'<br><span style="color:#475569">'+xml(r.status)+'</span>'+
    (r.threshold==null?'':'<br><span style="color:#64748b">Threshold '+xml(r.threshold+' '+unit)+'</span>');
  return '<table style="border-collapse:collapse;font:14px Arial,sans-serif;color:#1e293b"><thead><tr>'+
    columns.map(h=>`<th style="${cell}background:#312e81;color:white">${xml(h)}</th>`).join('')+'</tr></thead><tbody>'+
    items.map((item,index)=>{
      const r=item.report,values=[xml(item.name),xml((r?.label||'Low stock')+' · '+item.urgency),
        balance(r?.main,item.unit),balance(r?.kitchen,item.unit),
        balance(r?.total||{quantity:item.quantity,status:Number(item.quantity)<=0?'Out of Stock':'Low Stock',threshold:item.threshold},item.unit)];
      return `<tr style="background:${index%2?'#f1f5f9':'#ffffff'}">`+
        values.map(v=>`<td style="${cell}">${v}</td>`).join('')+'</tr>';
    }).join('')+
    '</tbody></table>';
}
export function restockHtml(items){
  return '<h2 style="color:#312e81">MyStock · Stock report</h2><p>See the attached Excel workbook for the full list.</p>'+
    [['Out of stock across organisation',items.filter(i=>Number(i.quantity)<=0)],['Location and low-stock alerts',items.filter(i=>Number(i.quantity)>0)]]
      .filter(([,rows])=>rows.length).map(([title,rows])=>`<h3 style="color:#312e81">${title}</h3>`+reportTable(rows)).join('')+
    proteinSummariesForAlerts(items).map(s=>`<h3 style="color:#312e81">${xml(s.category)} category</h3><p>${xml(s.status+' · '+proteinTotals(s))}</p>`+
      '<table style="border-collapse:collapse;font:14px Arial,sans-serif"><tr><th>Product</th><th>Available</th><th>Status</th></tr>'+
      s.products.flatMap(p=>p.measures.map(m=>'<tr><td>'+xml(p.name)+'</td><td>'+xml(m.quantity+' '+m.unit)+'</td><td>'+
        xml(m.status==='out'?'Out of Stock':m.status==='low'?'Low Stock':'In Stock')+'</td></tr>')).join('')+'</table>').join('');
}
// ZIP with stored entries, as required by the Open XML workbook container.
function crc32(data) {
  let crc=0xffffffff;
  for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function zip(files) {
  const parts=[],directory=[];let offset=0;
  for(const [path,content] of Object.entries(files)){
    const name=Buffer.from(path),data=Buffer.from(content),crc=crc32(data);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
    parts.push(local,name,data);directory.push(central,name);offset+=local.length+name.length+data.length;
  }
  const dir=Buffer.concat(directory),end=Buffer.alloc(22),count=Object.keys(files).length;
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,dir,end]);
}
export function restockXlsx(items) {
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const data=[headers,...items.map(row)];
  const rows=data.map((values,index)=>`<row r="${index+1}">`+values.map((value,col)=>{
    const ref=String.fromCharCode(65+col)+(index+1),style=index===0?' s="1"':'';
    return typeof value==='number'&&Number.isFinite(value)?`<c r="${ref}"${style}><v>${value}</v></c>`:
      `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  }).join('')+'</row>').join('');
  return zip({
    '[Content_Types].xml':declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels':declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':declaration+`<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Restock list" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':declaration+`<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF312E81"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
'xl/worksheets/sheet1.xml':declaration+`<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${[14,34,32,25,20,20,20,20,20,20,20,14,22,20,20,20,30].map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData><autoFilter ref="A1:Q${data.length}"/></worksheet>`
  });
}

import { excelDate } from './xlsx-download.js';

export const badStockHeadings=['Item','Stock location','Original quantity','Unit','Returned to supplier',
  'Resupplied','Outstanding','Resupply status','Supplier reference','Reason','Recorded by','Recorded (WAT)'];
export const badStockWidths=[28,22,20,14,23,18,18,24,28,40,24,26];
export function badStockExportRows(rows,{excel=false}={}){
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'});
  return rows.map(r=>[r.item_name,r.source_location||'Legacy record',Number(r.quantity),r.unit,
    r.supplier_returned_quantity==null?'Not recorded':Number(r.supplier_returned_quantity),
    Number(r.resupplied_quantity||0),Number(r.outstanding_quantity||0),r.resupply_status||'',
    r.supplier_reference||'',r.reason||'',r.recorded_by_name||'',
    excel?excelDate(r.recorded_at):time.format(new Date(r.recorded_at))+' WAT']);
}

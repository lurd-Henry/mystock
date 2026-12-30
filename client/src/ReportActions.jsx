import { FileSpreadsheet, FileText } from 'lucide-react';
import './report-controls.css';

export function ReportActions({onExcel,onPdf,busy=false,disabled=false,excelLabel='Download Excel'}) {
  return <div className="report-actions">
    {onPdf&&<button type="button" className="secondary" disabled={busy||disabled} onClick={onPdf}><FileText size={16}/> Download PDF</button>}
    {onExcel&&<button type="button" className="secondary" disabled={busy||disabled} onClick={onExcel}><FileSpreadsheet size={16}/> {busy?'Preparing…':excelLabel}</button>}
  </div>;
}
export function DateRangeFields({value,onChange,onApply,onClear}) {
  return <form className="report-fields" onSubmit={e=>{e.preventDefault();onApply();}}>
    <label>From date<input type="date" value={value.from} max={value.to||undefined} onChange={e=>onChange({...value,from:e.target.value})}/></label>
    <label>To date<input type="date" value={value.to} min={value.from||undefined} onChange={e=>onChange({...value,to:e.target.value})}/></label>
    <button className="primary" type="submit">Apply filter</button>
    <button className="secondary" type="button" onClick={onClear}>Clear filter</button>
  </form>;
}

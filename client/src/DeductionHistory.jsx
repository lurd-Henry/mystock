import { useEffect, useState } from 'react';
import api from './api.js';
import { downloadPdf } from './report-downloads.js';
import { downloadXlsx } from './xlsx-download.js';
import { deductionExport, measuresFor, watTime } from './stock-report-data.js';
import { DateRangeFields, ReportActions } from './ReportActions.jsx';
import { collectReportPages } from './report-pages.js';

const empty={from:'',to:''},size=50;
export default function DeductionHistory({token,revision}) {
  const [draft,setDraft]=useState(empty),[range,setRange]=useState(empty),[offset,setOffset]=useState(0);
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[exporting,setExporting]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    const params=new URLSearchParams({...range,limit:String(size),offset:String(offset)});
    api('/api/inventory/deductions/report?'+params,{token,signal:controller.signal}).then(d=>{if(!controller.signal.aborted)setData(d);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[token,range,offset,revision]);
  function apply(){
    const next={from:draft.from||draft.to,to:draft.to||draft.from};
    setRange(next);setOffset(0);
  }
  function clear(){setDraft(empty);setRange({...empty});setOffset(0);}
  const period=range.from===range.to?range.from:range.from+' to '+range.to;
  async function exportReport(format){
    setExporting(true);setError('');
    try{
      const rows=await collectReportPages((offset,limit)=>{
        const params=new URLSearchParams({...range,offset:String(offset),limit:String(limit)});
        return api('/api/inventory/deductions/report?'+params,{token});
      },'rows');
      const report=deductionExport(rows),name='Deducted_Stock_'+(period? 'Report_'+period.replaceAll(' ','_'):'All_History');
      if(format==='pdf')downloadPdf(name,{title:range.from===range.to&&range.from?'Daily Stock Deduction Report':'Stock Deduction Report',
        restaurant:'MyStock',period:period||'All history',headings:report.headings,rows:report.pdfRows,summary:report.summary,table:true});
      else downloadXlsx(name,report.headings,report.rows,report);
    }catch(e){setError(e.message);}finally{setExporting(false);}
  }
  return <section className="workflow-panel report-panel">
    <div className="report-panel-head"><div><h2>Deducted stock history</h2><p className="workflow-muted">{period||'All history'} · Newest first</p></div>
      <ReportActions busy={exporting} disabled={loading||!!error} onExcel={()=>exportReport('xlsx')} onPdf={()=>exportReport('pdf')}/></div>
    <DateRangeFields value={draft} onChange={setDraft} onApply={apply} onClear={clear}/>
    {error&&<p className="error">{error}</p>}
    {loading?<p>Loading deductions…</p>:!data?.rows.length?<p>No deductions for this period.</p>:
      <div className="report-table-wrap"><table><thead><tr><th>Date (WAT)</th><th>Item</th><th>Deducted</th><th>Destination / reason</th><th>Performed by</th><th>Reference</th></tr></thead>
        <tbody>{data.rows.map(r=><tr key={r.id}><td>{watTime(r.created_at)}</td><td><b>{r.item_name}</b></td>
          <td>{measuresFor(r).map(m=>m.quantity+' '+m.unit).join(' · ')||'—'}</td>
          <td>{[r.received_by,r.notes,r.reversed?'Reversed':''].filter(Boolean).join(' · ')||'—'}</td><td>{r.performed_by||'—'}</td><td>{r.id}</td></tr>)}</tbody></table></div>}
    {!!data?.count&&<div className="report-pagination"><span>{offset+1}–{Math.min(offset+size,data.count)} of {data.count}</span>
      <div className="report-actions"><button className="secondary" disabled={loading||offset===0} onClick={()=>setOffset(Math.max(0,offset-size))}>Previous</button>
        <button className="secondary" disabled={loading||offset+size>=data.count} onClick={()=>setOffset(offset+size)}>Next</button></div></div>}
  </section>;
}

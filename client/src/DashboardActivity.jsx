import { useEffect, useState } from 'react';
import api from './api.js';
import { downloadCsv, downloadPdf } from './report-downloads.js';
import { downloadXlsx } from './xlsx-download.js';

const dateInZone=zone=>new Intl.DateTimeFormat('en-CA',{
  timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'
}).formatToParts(new Date()).reduce((a,p)=>(a[p.type]=p.value,a),{});
const today=zone=>{const p=dateInZone(zone);return p.year+'-'+p.month+'-'+p.day;};

export default function DashboardActivity({token,restaurant}) {
  const [date,setDate]=useState(()=>today('Africa/Lagos'));
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');setData(null);
    api('/api/inventory/activity?date='+date,{token,signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[token,date]);
  const headings=['Activity','Item','Weight','Weight unit','Count','Count unit'];
  const rows=(data?.activities||[]).map(a=>[a.type,a.item_name,a.quantity||0,a.unit||'',a.count_quantity||0,a.count_unit||'']);
  return <section className="overview-panel">
    <div className="panel-heading"><div><h2>Daily inventory overview</h2><p>Recorded stock activity for the selected date</p></div></div>
    <label>Report date <input type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)}/></label>
    {loading?<p>Loading activity.</p>:error?<p role="alert">{error}</p>:<>
      <div className="attention-list">{(data?.counts||[]).map(c=><div key={c.type}><b>{c.type}</b> · {c.count}</div>)}</div>
      {!rows.length&&<p>No activity recorded for this date.</p>}
      {rows.length===500&&<p>Downloads include the latest 500 matching entries.</p>}
      <div className="overview-actions">
        <button className="secondary" onClick={()=>downloadCsv('daily-inventory-'+date,headings,rows)}>Download CSV</button>
        <button className="secondary" onClick={()=>downloadXlsx('daily-inventory-'+date,headings,rows)}>Download XLSX</button>
        <button className="secondary" onClick={()=>downloadPdf('daily-inventory-'+date,{title:'Daily inventory overview',restaurant,period:date,headings,rows})}>Download PDF</button>
      </div>
    </>}
  </section>;
}

import { useCallback, useEffect, useState } from 'react';
import api from './api.js';

export default function AdminReports({token}){
  const [settings,setSettings]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    try{setSettings(await api('/api/admin-reports/settings',{token}));}catch(e){setError(e.message);}
  },[token]);
  useEffect(()=>{load();},[load]);
  async function save(e){
    e.preventDefault();setBusy(true);setError('');setMessage('');
    try{await api('/api/admin-reports/settings',{token,method:'PATCH',body:JSON.stringify(settings)});setMessage('Report settings saved.');await load();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function test(){
    setBusy(true);setError('');setMessage('');
    try{const r=await api('/api/admin-reports/test',{token,method:'POST',body:'{}'});
      setMessage(r.queued?'Report queued. The next operational email workflow run will deliver it.':'A test report has already been queued for today.');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">ADMINISTRATION</div>
    <h1>Daily inventory reports</h1><p>Manage the daily operational summary sent to active workspace administrators.</p></div></div>
    {error&&<div className="error">{error}</div>}{message&&<p role="status">{message}</p>}
    {!settings?<p>Loading settings.</p>:<form className="stack" onSubmit={save}>
      <label><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable daily reports</label>
      <label>Delivery time (West Africa Time)<input type="time" required value={settings.delivery_time}
        onChange={e=>setSettings({...settings,delivery_time:e.target.value})}/></label>
      <p>Recipients: {settings.recipients.join(', ')||'No active administrators'}</p>
      <button className="primary" disabled={busy}>Save settings</button>
      <button type="button" className="secondary" disabled={busy||!settings.recipients.length} onClick={test}>Queue today’s test report</button>
      <small>One test per day. Scheduled delivery is separate. The email workflow checks every 15 minutes.</small>
    </form>}
  </section>;
}

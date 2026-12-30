import { useCallback, useEffect, useState } from 'react';
import api from './api.js';

const name=r=>r.item_name||r.name;
const quantity=(r,d)=>d==='main_inventory'
  ?[Number(r.quantity)+' '+(r.unit||''),Number(r.count_quantity)+' '+(r.count_unit||'')].join(' / ')
  :Number(r.stock_quantity)+' '+(r.stock_unit||'');

export default function StockIdentityReview({token}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),
    [choice,setChoice]=useState(null),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    try{setData(await api('/api/stock-identity/audit',{token}));}catch(e){setError(e.message);}
  },[token]);
  useEffect(()=>{load();},[load]);
  function choose(group,source,target,spelling){
    setChoice({destination:group.destination,sourceId:source.id,targetId:target.id,confirmSpelling:spelling});
    setPreview(null);setError('');setMessage('');
  }
  async function inspect(){
    setBusy(true);setError('');
    try{setPreview(await api('/api/stock-identity/merge',{token,method:'POST',body:JSON.stringify(choice)}));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function apply(){
    if(!window.confirm('Merge these balances? The source will be archived and its history retained.'))return;
    setBusy(true);setError('');
    try{await api('/api/stock-identity/merge',{token,method:'POST',body:JSON.stringify({...choice,apply:true,expectedRevision:preview.revision})});
      setChoice(null);setPreview(null);setMessage('Balances merged. Original records and history were retained.');await load();}
    catch(e){setError(e.message);setPreview(null);}finally{setBusy(false);}
  }
  const group=(g,spelling=false)=><article className="kp-panel" key={g.destination+g.members.map(r=>r.id).join(':')}>
    <h3>{g.identity} · {g.destination==='main_inventory'?'Main Inventory':'Kitchen Ingredients'}</h3>
    {g.members.map(r=><p key={r.id}><b>{name(r)}</b> · {quantity(r,g.destination)}
      {r.storage_location?' · '+r.storage_location:''} · {r.movement_count} movements · {r.purchase_count} purchases</p>)}
    {g.destination==='main_inventory'&&data.kitchen.filter(b=>g.members.some(r=>r.id===b.item_id)).map(b=>
      <p key={b.id}>Kitchen batch: {b.item_name} · {b.quantity} {b.unit}{b.parent_batch_id?' · split':''}</p>)}
    {g.members.length===2&&<div className="row-actions">
      <button className="secondary" onClick={()=>choose(g,g.members[1],g.members[0],spelling)}>Keep {name(g.members[0])}</button>
      <button className="secondary" onClick={()=>choose(g,g.members[0],g.members[1],spelling)}>Keep {name(g.members[1])}</button>
    </div>}
    {g.members.length>2&&g.members.slice(1).map(r=><button className="secondary" key={r.id}
      onClick={()=>choose(g,r,g.members[0],spelling)}>Preview {name(r)} into {name(g.members[0])}</button>)}
  </article>;
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">ADMINISTRATION</div>
    <h1>Duplicate stock review</h1><p>Review physical balances before merging. Kitchen batches remain in the kitchen.</p></div></div>
    <button className="secondary" onClick={load}>Refresh audit</button>
    {error&&<p className="error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {choice&&<article className="kp-panel"><h2>Review merge</h2>
      {!preview?<button className="primary" disabled={busy} onClick={inspect}>Preview quantities</button>:<>
        <p>{name(preview.source)} → {name(preview.target)}</p><p>Result {JSON.stringify(preview.result)}</p>
        <button className="primary" disabled={busy} onClick={apply}>Confirm merge</button></>}
      <button className="secondary" onClick={()=>{setChoice(null);setPreview(null);}}>Cancel</button></article>}
    {!data?<p>Loading audit.</p>:<>
      <p>Audited {data.counts.inventory} inventory records, {data.counts.ingredients} ingredients and {data.counts.kitchenBatches} kitchen batches.</p>
      <h2>Normalized duplicates ({data.groups.length})</h2>
      {data.groups.length?data.groups.map(g=>group(g)):<p>No normalized duplicates found.</p>}
      <h2>Spelling suggestions ({data.suggestions.length})</h2>
      <p>Confirm only if both names refer to the same product.</p>
      {data.suggestions.length?data.suggestions.map(g=>group(g,true)):<p>No spelling suggestions.</p>}
      <h2>Completed merges ({data.merges.length})</h2>
      {data.merges.map(m=><p key={m.id}>{m.destination} · {m.source_id} → {m.target_id} · {new Date(m.merged_at).toLocaleString()}</p>)}
      <details><summary>Kitchen transfer and split balances ({data.kitchen.length})</summary>
        {data.kitchen.map(b=><p key={b.id}>{b.item_name} · {b.quantity} {b.unit} · {b.parent_batch_id?'Split from '+b.parent_batch_id:'Transferred'} · inventory {b.item_id}</p>)}
      </details>
      <details><summary>Historical records without a stock link ({data.unlinked.length})</summary>
        <p>These records are retained for manual review and are not included in balance merges.</p>
        {data.unlinked.map(r=><p key={r.register+r.id}>{r.register} · {r.item_name} · {new Date(r.recorded_at).toLocaleString()}</p>)}
      </details>
      <details><summary>Imported rows needing a stock link ({data.importReview.length})</summary>
        {data.importReview.map(r=><p key={r.source_name+r.source_key}>{r.source_name} · {r.source_key} · {r.destination}</p>)}
      </details>
    </>}
  </section>;
}

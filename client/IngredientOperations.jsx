import { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Plus, X } from 'lucide-react';
import { downloadPdf } from './report-downloads.js';
import { downloadXlsx } from './xlsx-download.js';
import { ReportActions } from './ReportActions.jsx';
import { filterBadStock } from './bad-stock-filter.js';
import { badStockHeadings, badStockWidths, badStockExportRows } from './bad-stock-export.js';
import StockExcelDownload from './StockExcelDownload.jsx';
import api from './api.js';
import './fitmeals-registers.css';

const units=['kg','g','litres','ml','pieces','pack','crate','carton','bag','bottle','box','tray','set','pair'];
const today=()=>{
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=k=>p.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day');
};
const amount=n=>Number(n).toLocaleString('en-NG',{maximumFractionDigits:3});
function Unit({value,onChange,disabled=false}) {
  return <select value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{units.map(u=><option key={u}>{u}</option>)}</select>;
}
function Dialog({title,onClose,children}) {
  return <div className="scrim" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section className="dialog workflow-dialog" role="dialog" aria-modal="true" aria-label={title}>
    <div className="dialog-top"><h2>{title}</h2><button className="close" aria-label="Close" onClick={onClose}><X size={18}/></button></div>{children}
  </section></div>;
}
function useRows(loader,revision) {
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const load=()=>loader().then(data=>{if(active){setRows(data);setError('');}})
      .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    setLoading(true);load();const timer=setInterval(load,15000);
    return()=>{active=false;clearInterval(timer);};
  },[loader,revision]);
  return {rows,loading,error};
}
function Feedback({error,message}) {
  return <>{error&&<p className="error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}</>;
}
export function ManagedIngredients({loadIngredients,manage,onImport,token}) {
  const [date,setDate]=useState(today),[revision,setRevision]=useState(0),[search,setSearch]=useState('');
  const [dialog,setDialog]=useState(null),[name,setName]=useState(''),[quantity,setQuantity]=useState(''),[unit,setUnit]=useState('kg');
  const [reason,setReason]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true);
  const [review,setReview]=useState(null);
  const [matches,setMatches]=useState(null),[decision,setDecision]=useState(''),[checking,setChecking]=useState(false);
  useEffect(()=>{
    setMatches(null);setDecision('');
    if(dialog?.type!=='add'||!name.trim()){setChecking(false);return;}
    const controller=new AbortController();setChecking(true);
    const timer=setTimeout(()=>api('/api/inventory/purchase-matches?'+new URLSearchParams({destination:'kitchen_ingredients',name:name.trim()}),
      {token,signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setMatches({...r,name:name.trim()});})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setChecking(false);}),250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[dialog?.type,name,token]);
  useEffect(()=>{
    let active=true;setLoading(true);
    const load=()=>loadIngredients(date).then(data=>{if(active){setRows(data);setError('');}})
      .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    load();const timer=setInterval(load,15000);return()=>{active=false;clearInterval(timer);};
  },[date,revision,loadIngredients]);
  function open(type,row=null){setDialog({type,row});setName(row?.name||'');setQuantity('');setUnit(row?.stock_unit||'kg');setReason('');setError('');setMessage('');}
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{
      if(dialog.type==='alias'){await manage('ingredientAlias',{values:{alias:name,canonical:reason}});setMessage('Ingredient mapping saved.');}
      else if(dialog.type==='archive')await manage('ingredientArchive',{id:dialog.row.id,reason});
      else if(dialog.type==='restock')await manage('ingredientRestock',{id:dialog.row.id,
        values:{quantity,unit,expectedQuantity:Number(dialog.row.stock_quantity)}});
      else {
        if(dialog.type==='add'&&(!matches||matches.name!==name.trim()||['multiple','suggested'].includes(matches.type)&&!decision))
          throw new Error('Review the ingredient matches before saving.');
        const result=await manage('ingredientAdd',{values:{name,quantity,unit,ingredientId:dialog.row?.id,
          ...(decision==='new'?{createNew:true}:decision?{matchId:decision}:{})}});
        setMessage(result.merged?'Stock added to existing ingredient.':'Opening stock saved.');
      }
      if(dialog.type==='archive'||dialog.type==='restock')setMessage(dialog.type==='archive'?'Ingredient removed from active inventory.':'Stock added.');
      setDialog(null);setRevision(v=>v+1);
    }catch(err){setError(err.message);}finally{setBusy(false);}
  }
  async function importData(){
    if(!window.confirm('Import the FitMeals lists? Existing stock will be preserved.'))return;
    setBusy(true);setError('');
    try{const c=await onImport();setMessage('Imported lists: '+c.ingredients+' ingredients, '+c.supplies+' supplies, '+c.inventory+' linked inventory rows.');setRevision(v=>v+1);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const filtered=rows.filter(r=>r.name.toLowerCase().includes(search.toLowerCase()));
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">SUPERVISOR REGISTER</div><h1>Ingredients</h1>
    <p>Available stock refreshes automatically as chefs record usage.</p></div><button className="primary" onClick={()=>open('add')}><Plus size={16}/> Add ingredient</button></div>
    <StockExcelDownload token={token} kind="ingredients"/>
    <div className="fm-filters"><label>Usage date<input type="date" max={today()} value={date} onChange={e=>e.target.value&&setDate(e.target.value)}/></label>
      <label>Search<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <button className="secondary" disabled={busy} onClick={importData}>Import FitMeals CSV lists</button></div>
    <button className="secondary" onClick={()=>open('alias')}>Map ingredient names</button>
    <button className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{setReview((await manage('ingredientMatchReview')).pairs);}catch(e){setError(e.message);}finally{setBusy(false);}}}>Review possible matches</button>
    {review&&<Dialog title="Review ingredient matches" onClose={()=>setReview(null)}><p>These names share a food term. Confirm a mapping only when they represent the same stock.</p>
      {review.length?review.map(([a,b])=><p key={a+'|'+b}>{a} / {b} <button onClick={()=>{setReview(null);open('alias');setName(a);setReason(b);}}>Review mapping</button></p>):<p>No candidates found.</p>}</Dialog>}
    <Feedback error={!dialog?error:''} message={message}/>
    {loading&&!rows.length?<p>Loading ingredients…</p>:<div className="fm-table-wrap"><table><thead><tr><th>Ingredient</th><th>Available</th><th>Used on date</th><th>Actions</th></tr></thead>
      <tbody>{filtered.map(r=><tr key={r.id}><td><b>{r.name}</b></td><td>{r.stock_unit?amount(r.stock_quantity)+' '+r.stock_unit:'Opening stock needed'}</td>
        <td>{r.used_measures?.map(c=>amount(c.quantity)+' '+c.unit).join(' / ')||'—'}</td>
        <td><div className="row-actions">{!r.stock_unit&&<button onClick={()=>open('opening',r)}>Set opening stock</button>}
          {r.stock_unit&&<button onClick={()=>open('restock',r)}>Add stock</button>}
          <button onClick={()=>open('archive',r)}>Remove</button></div></td></tr>)}</tbody></table>{!filtered.length&&<p>No ingredients found.</p>}</div>}
    {dialog&&dialog.type==='alias'&&<Dialog title="Map ingredient names" onClose={()=>setDialog(null)}><form className="stack" onSubmit={submit}>
      <p>Confirm only names that represent the same ingredient for stock reporting.</p>
      <label>Alternate name<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Canonical ingredient name<input required maxLength={150} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Existing ingredient name"/></label>
      <Feedback error={error}/><button className="primary" disabled={busy}>Confirm mapping</button></form></Dialog>}
    {dialog&&dialog.type!=='alias'&&<Dialog title={dialog.type==='archive'?'Remove ingredient':dialog.type==='restock'?'Add ingredient stock':dialog.type==='opening'?'Set opening stock':'Add ingredient'} onClose={()=>setDialog(null)}>
      <form className="stack" onSubmit={submit}>{dialog.type==='archive'?<><p>Remove {dialog.row.name} from active inventory? Its history will remain.</p>
        <label>Reason (optional)<input maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label></>:
        <><label>Ingredient name<input required maxLength={150} readOnly={!!dialog.row} value={name} onChange={e=>setName(e.target.value)}/></label>
          {dialog.type==='add'&&checking&&<small>Checking existing ingredients.</small>}
          {dialog.type==='add'&&matches&&['suggested','multiple'].includes(matches.type)&&<fieldset>
            <legend>Confirm the ingredient</legend>
            {matches.matches.map(r=><label key={r.id}><input type="radio" name="ingredient-match" checked={decision===r.id}
              onChange={()=>setDecision(r.id)}/> Use {r.name}</label>)}
            {matches.type==='suggested'&&<label><input type="radio" name="ingredient-match" checked={decision==='new'}
              onChange={()=>setDecision('new')}/> This is a different product</label>}
          </fieldset>}
          <label>{dialog.type==='restock'?'Quantity to add':'Opening quantity'}<input required type="number" min={dialog.type==='restock'?'0.001':'0'} step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
          <label>Unit<Unit value={unit} onChange={setUnit} disabled={dialog.type==='restock'}/></label></>}
        <Feedback error={error}/><div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDialog(null)}>Cancel</button>
          <button className="primary" disabled={busy}>{busy?'Saving…':dialog.type==='archive'?'Confirm removal':'Save'}</button></div></form></Dialog>}
  </section>;
}
export function ManagedSupplies({loadSupplies,manage}) {
  const [revision,setRevision]=useState(0),[search,setSearch]=useState(''),[dialog,setDialog]=useState(null);
  const [quantity,setQuantity]=useState(''),[unit,setUnit]=useState('pieces'),[reason,setReason]=useState('');
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const {rows,loading,error:loadError}=useRows(loadSupplies,revision);
  function open(type,row){setDialog({type,row});setQuantity(row.available_quantity==null?'':String(row.available_quantity));setUnit(row.stock_unit||'pieces');setReason('');setError('');setMessage('');}
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{await manage('supplyAdjust',{id:dialog.row.id,values:{quantity,unit,reason,archive:dialog.type==='archive'}});
      setMessage(dialog.type==='archive'?'Supply removed.':'Supply quantity updated.');setDialog(null);setRevision(v=>v+1);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const filtered=rows.filter(r=>(r.name+' '+(r.brand||'')).toLowerCase().includes(search.toLowerCase()));
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">SUPERVISOR REGISTER</div><h1>Kitchen supplies</h1>
    <p>Adjust physical quantities or remove retired equipment and crockery.</p></div></div>
    <div className="fm-filters"><label>Search<input value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
    <Feedback error={loadError||(!dialog?error:'')} message={message}/>
    {loading&&!rows.length?<p>Loading supplies…</p>:<div className="fm-table-wrap"><table><thead><tr><th>ITEM</th><th>BRAND</th><th>DESCRIPTION</th><th>QUANTITY</th><th>Actions</th></tr></thead>
      <tbody>{filtered.map(r=><tr key={r.id}><td><b>{r.name}</b></td><td>{r.brand||'—'}</td><td>{r.description||'—'}</td><td>{r.stock_unit?amount(r.available_quantity)+' '+r.stock_unit:r.quantity_description||'—'}</td>
        <td><div className="row-actions"><button onClick={()=>open('edit',r)}>Edit</button><button onClick={()=>open('archive',r)}>Delete</button></div></td></tr>)}</tbody></table>{!filtered.length&&<p>No supplies found.</p>}</div>}
    {dialog&&<Dialog title={dialog.type==='archive'?'Delete supply':'Edit supply quantity'} onClose={()=>setDialog(null)}>
      <form className="stack" onSubmit={submit}><p>{dialog.row.name}</p>
        {dialog.type==='archive'?<p>Remove this supply from the active register? Adjustment history will remain.</p>:<>
          <label>Available quantity<input type="number" required min="0" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
          <label>Unit<Unit value={unit} disabled={!!dialog.row.stock_unit} onChange={setUnit}/></label></>}
        <label>Reason (optional)<input maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <Feedback error={error}/><div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDialog(null)}>Cancel</button>
          <button className="primary" disabled={busy}>{busy?'Saving…':dialog.type==='archive'?'Confirm delete':'Save quantity'}</button></div></form></Dialog>}
  </section>;
}
export function BadStockRegister({loadSources,manage,loadBadStock,onResupply}) {
  const [revision,setRevision]=useState(0),[open,setOpen]=useState(false),[type,setType]=useState('ingredient'),[id,setId]=useState('');
  const [name,setName]=useState(''),[quantity,setQuantity]=useState(''),[unit,setUnit]=useState('kg'),[reason,setReason]=useState('');
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [ingredients,setIngredients]=useState([]),requestId=useRef('');
  const [required,setRequired]=useState(true),[returned,setReturned]=useState(''),[supplier,setSupplier]=useState('');
  const [actualReturned,setActualReturned]=useState('');
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[search,setSearch]=useState(''),[configure,setConfigure]=useState(null);
  const [history,setHistory]=useState(null);
  const {rows,loading,error:loadError}=useRows(loadBadStock,revision);
  const visible=filterBadStock(rows,from,to,search);
  const exportName='bad-stock-'+(from||to||'all')+(from&&to&&from!==to?'-to-'+to:'');
  useEffect(()=>{let active=true;loadSources().then(r=>{if(active)setIngredients(r);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[loadSources,revision]);
  const selected=ingredients.find(i=>i.type+':'+i.id===id);
  function start(){setType('ingredient');setId('');setName('');setQuantity('');setUnit('kg');setReason('');setRequired(true);setReturned('');setActualReturned('');setSupplier('');setError('');setMessage('');requestId.current=crypto.randomUUID();setOpen(true);}
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{await manage('badStockAdd',{values:{sourceType:selected?.type,sourceId:selected?.id,
      quantity,unit,reason,resupplyRequired:required,returnedQuantity:required?returned:null,supplierReturnedQuantity:actualReturned,supplierReference:supplier,requestId:requestId.current}});
      setOpen(false);setMessage('Bad stock recorded and deducted from the selected location.');setRevision(v=>v+1);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function beginConfig(r){setConfigure(r);setRequired(r.resupply_required);setReturned(r.returned_quantity??'');setActualReturned(r.supplier_returned_quantity??'');setSupplier(r.supplier_reference||'');setError('');}
  async function saveConfig(e){e.preventDefault();setBusy(true);try{
    await manage('badStockConfigure',{id:configure.id,values:{required,returnedQuantity:required?returned:null,supplierReturnedQuantity:actualReturned,supplierReference:supplier}});
    setConfigure(null);setRevision(v=>v+1);setMessage('Resupply settings saved.');
  }catch(e){setError(e.message);}finally{setBusy(false);}}
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">STOCK MONITORING</div><h1>Bad / Spoilt Stocks</h1>
    <p>Record spoilage against the stock location where it occurred.</p></div><button className="primary" onClick={start}><Plus size={16}/> Record spoilage</button></div>
    <ReportActions disabled={loading||!visible.length} onPdf={()=>downloadPdf(exportName,{title:'Bad / Spoilt Stocks',restaurant:'MyStock',
      period:(from||'Beginning')+' to '+(to||'Latest'),headings:badStockHeadings,rows:badStockExportRows(visible)})}/>
    <div className="report-fields"><label>From Date<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>To Date<input type="date" min={from} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label>Search<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <button type="button" className="secondary" onClick={()=>{const date=today();setFrom(date);setTo(date);}}>Today</button>
      <button className="secondary" onClick={()=>{setFrom('');setTo('');setSearch('');}}>Clear filters</button></div>
    <div className="bad-stock-export">
      <span>{visible.length} matching record{visible.length===1?'':'s'}</span>
      <button type="button" className="bad-stock-excel" disabled={loading||!visible.length}
        onClick={()=>downloadXlsx(exportName,badStockHeadings,badStockExportRows(visible,{excel:true}),{widths:badStockWidths})}>
        <FileSpreadsheet size={17}/> Download filtered Excel
      </button>
    </div>
    <Feedback error={loadError||(!open?error:'')} message={message}/>
    {loading&&!rows.length?<p>Loading records…</p>:<div className="fm-table-wrap"><table><thead><tr><th>Item</th><th>Original</th><th>Returned to supplier</th><th>Resupplied</th><th>Outstanding</th><th>Reason</th><th>Resupply status</th><th>Recorded</th><th>Actions</th></tr></thead>
      <tbody>{visible.map(r=><tr key={r.id}><td><b>{r.item_name}</b><br/><small>{r.source_location||'Legacy record'}</small></td><td>{amount(r.quantity)} {r.unit}</td>
        <td>{r.supplier_returned_quantity==null?'Not recorded':amount(r.supplier_returned_quantity)+' '+r.unit}</td><td>{amount(r.resupplied_quantity)} {r.unit}</td>
        <td>{amount(r.outstanding_quantity)} {r.unit}</td><td>{r.reason||'—'}</td><td><span className="kp-tag">{r.resupply_status}</span></td>
        <td>{new Date(r.recorded_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})} WAT</td><td>
          <button className="secondary report-small-action" disabled={r.status==='pending'||r.resupply_status==='Fully Resupplied'} onClick={()=>r.resupply_required?onResupply(r.id):beginConfig(r)}>Resupply</button>
          <button className="secondary report-small-action" onClick={async()=>{try{setHistory({name:r.item_name,rows:(await manage('badStockHistory',{id:r.id})).rows});}catch(e){setError(e.message);}}}>History</button>
          <button className="secondary report-small-action" onClick={()=>beginConfig(r)}>Settings</button></td></tr>)}</tbody></table>{!visible.length&&<p>No matching spoilage records.</p>}</div>}
    {configure&&<Dialog title={'Resupply settings · '+configure.item_name} onClose={()=>setConfigure(null)}><form className="stack" onSubmit={saveConfig}>
      <label>Quantity actually returned to supplier ({configure.unit}) <small>Optional, 0 if none</small><input type="number" min="0" max={configure.quantity} step="0.001" value={actualReturned} onChange={e=>setActualReturned(e.target.value)}/></label>
      <label><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/> Resupply Required?</label>
      {required&&<><label>Quantity returned for replacement ({configure.unit})<input type="number" min="0.001" max={configure.quantity} step="0.001" value={returned} onChange={e=>setReturned(e.target.value)} placeholder="Original quantity if blank"/></label>
        <label>Supplier or reference<input maxLength={250} value={supplier} onChange={e=>setSupplier(e.target.value)}/></label></>}
      <Feedback error={error}/><button className="primary" disabled={busy}>Save settings</button></form></Dialog>}
    {history&&<Dialog title={'Resupply history · '+history.name} onClose={()=>setHistory(null)}>
      {history.rows.length?history.rows.map(r=><p key={r.id}>{amount(r.quantity)} {r.unit} · {new Date(r.created_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})} WAT · {r.confirmed_by_name}{r.reversed_at?' · Reversed: '+r.reversal_reason:''}</p>):<p>No replacement deliveries recorded.</p>}
    </Dialog>}
    {open&&<Dialog title="Record spoilage" onClose={()=>setOpen(false)}><form className="stack" onSubmit={submit}>
      <label>Stock item and location<select required value={id} onChange={e=>{
        const source=ingredients.find(i=>i.type+':'+i.id===e.target.value);
        setId(e.target.value);setUnit(source?.measures[0]?.unit||'');setQuantity('');
      }}><option value="">Select stock source</option>
        {ingredients.map(i=><option key={i.type+':'+i.id} value={i.type+':'+i.id}>{i.name} | {i.location} | {i.measures.map(m=>amount(m.quantity)+' '+m.unit).join(', ')}</option>)}</select></label>
      {selected&&<label>Measurement unit<select value={unit} onChange={e=>{setUnit(e.target.value);setQuantity('');}}>
        {selected.measures.map((m,i)=><option key={i} value={m.unit}>{m.unit} | {amount(m.quantity)} available</option>)}</select></label>}
      <label>Quantity {selected?'('+unit+')':''}<input required type="number" min="0.001" step="0.001"
        max={selected?.measures.find(m=>m.unit===unit)?.quantity} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <label>Reason (optional)<input maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <label>Quantity actually returned to supplier <small>Optional, 0 if none</small><input type="number" min="0" max={quantity||undefined} step="0.001" value={actualReturned} onChange={e=>setActualReturned(e.target.value)}/></label>
      <label><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/> Resupply Required?</label>
      {required&&<><label>Quantity returned for replacement (optional)<input type="number" min="0.001" max={quantity||undefined} step="0.001" value={returned} onChange={e=>setReturned(e.target.value)} placeholder="Original quantity if blank"/></label>
        <label>Supplier or reference (optional)<input maxLength={250} value={supplier} onChange={e=>setSupplier(e.target.value)}/></label></>}
      <Feedback error={error}/><button className="primary" disabled={busy||!selected}>{busy?'Saving…':'Save spoilage'}</button>
    </form></Dialog>}
  </section>;
}
export function KitchenStock({ingredients,pending=[],recordUsage,processSpoilage,onChanged,hideDeduction=false}) {
  const [id,setId]=useState(''),[quantity,setQuantity]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef('');
  const selected=ingredients.find(i=>i.id===id);
  async function submit(e){
    e.preventDefault();setBusy(true);setMessage('');
    if(!request.current)request.current=crypto.randomUUID();
    try{await recordUsage(id,{quantity,unit:selected.stock_unit,requestId:request.current});request.current='';setQuantity('');setMessage('Ingredient deducted.');await onChanged();}
    catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  async function process(id){
    setBusy(true);setMessage('');
    try{await processSpoilage(id);setMessage('Spoilage deducted.');await onChanged();}
    catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  return <section className="fm-register"><h2>Kitchen ingredients</h2>
    {hideDeduction&&<div className="fm-table-wrap"><table><thead><tr><th>Ingredient</th><th>Available</th></tr></thead>
      <tbody>{ingredients.map(i=><tr key={i.id}><td><b>{i.name}</b></td><td>{amount(i.stock_quantity)} {i.stock_unit}</td></tr>)}</tbody></table>
      {!ingredients.length&&<p>No matching ingredients.</p>}</div>}
    {!hideDeduction&&<p>Deduct available ingredients directly.</p>}
    <fieldset hidden={hideDeduction} disabled={hideDeduction}>
    <form className="fm-form" onSubmit={submit}><label>Ingredient<select required value={id} onChange={e=>{setId(e.target.value);request.current='';}}>
      <option value="">Select ingredient</option>{ingredients.filter(i=>i.stock_unit).map(i=><option key={i.id} value={i.id}>{i.name} · {amount(i.stock_quantity)} {i.stock_unit}</option>)}</select></label>
      <label>Quantity {selected?'('+selected.stock_unit+')':''}<input required type="number" min="0.001" step="0.001" max={selected?.stock_quantity} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <button className="primary" disabled={busy||!selected}>Deduct ingredient</button></form>
    </fieldset><Feedback message={message}/>
    <h3>Pending spoilage</h3>{!pending.length?<p>No pending spoilage.</p>:pending.map(r=><article className="kp-panel" key={r.id}>
      <b>{r.item_name}</b><p>{amount(r.quantity)} {r.unit} · {r.reason||'No reason supplied'}</p>
      <button className="primary" disabled={busy} onClick={()=>process(r.id)}>Confirm spoilage deduction</button></article>)}
  </section>;
}

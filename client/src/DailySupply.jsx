import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, PackagePlus, Plus, X } from 'lucide-react';
import api from './api.js';
import { ReportActions, DateRangeFields } from './ReportActions.jsx';
import { dailyExport } from './stock-report-data.js';
import { downloadXlsx } from './xlsx-download.js';
import { collectReportPages } from './report-pages.js';
import './daily-supply.css';

const zone = 'Africa/Lagos';
const units = ['pieces','pack','crate','carton','bag','bottle','basket','box','tray','set','pair','other'];

function todayInLagos() {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get = type => parts.find(p=>p.type===type)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
function dateLabel(date, options) {
  return new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',...options});
}
function shiftMonth(month, offset) {
  const [year, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year,m-1+offset,1));
  return date.toISOString().slice(0,7);
}
function clockLabel(value) {
  return new Date(value).toLocaleTimeString('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
function number(value) {
  return Number(value).toLocaleString('en-NG',{maximumFractionDigits:3});
}

function SupplyCalendar({month,selected,today,days,onMonth,onSelect}) {
  const [year,m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year,m-1,1));
  const offset = (first.getUTCDay()+6)%7;
  const length = new Date(Date.UTC(year,m,0)).getUTCDate();
  const counts = Object.fromEntries(days.map(d=>[d.date,d.count]));
  return <section className="supply-calendar supply-panel">
    <div className="supply-calendar-head">
      <h2>{dateLabel(month+'-01',{month:'long',year:'numeric'})}</h2>
      <div><button className="secondary" aria-label="Previous month" onClick={()=>onMonth(shiftMonth(month,-1))}><ChevronLeft size={17}/></button>
        <button className="secondary" aria-label="Next month" onClick={()=>onMonth(shiftMonth(month,1))}><ChevronRight size={17}/></button></div>
    </div>
    <div className="supply-calendar-grid">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span className="supply-weekday" key={d}>{d}</span>)}
      {Array.from({length:offset},(_,i)=><span key={'empty'+i}/>)}
      {Array.from({length},(_,i)=>{
        const date=month+'-'+String(i+1).padStart(2,'0');
        return <button key={date} className={(date===selected?'selected ':'')+(date===today?'today':'')}
          aria-label={date+(counts[date]?', '+counts[date]+' supplies':'')} aria-pressed={date===selected} onClick={()=>onSelect(date)}>
          {i+1}{counts[date]>0&&<i/>}</button>;
      })}
    </div>
    <p className="supply-calendar-key"><i/> Date with recorded supplies</p>
    <button className="secondary supply-today" onClick={()=>onSelect(today)}>Go to today</button>
  </section>;
}

function SupplyForm({token,onClose,onSaved,kind,resupplyId}) {
  const purchase=kind==='purchase';
  const [name,setName]=useState(''),[count,setCount]=useState(''),[unit,setUnit]=useState('pieces'),[weight,setWeight]=useState('');
  const [volume,setVolume]=useState('');
  const [price,setPrice]=useState(''),[basis,setBasis]=useState('weight'),[category,setCategory]=useState(''),[location,setLocation]=useState('');
  const [destination,setDestination]=useState(''),[match,setMatch]=useState(null),[decision,setDecision]=useState('');
  const [checking,setChecking]=useState(false),[matchError,setMatchError]=useState('');
  const requestId=useRef(crypto.randomUUID());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [badRows,setBadRows]=useState([]),[badId,setBadId]=useState(resupplyId||'');
  const selectedBad=badRows.find(r=>r.id===badId);
  const matchDestination=purchase?destination:'main_inventory';
  const checked=match?.name===name.trim()&&match?.destination===matchDestination;
  useEffect(()=>{
    if(!matchDestination||!name.trim()||(!purchase&&badId)){setMatch(null);setChecking(false);return;}
    const controller=new AbortController();setChecking(true);setMatch(null);setDecision('');setMatchError('');
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({destination:matchDestination,name:name.trim()});
      api('/api/inventory/purchase-matches?'+params,{token,signal:controller.signal})
        .then(data=>{if(!controller.signal.aborted)setMatch({...data,name:name.trim(),destination});})
        .catch(e=>{if(!controller.signal.aborted)setMatchError(e.message);})
        .finally(()=>{if(!controller.signal.aborted)setChecking(false);});
    },250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[purchase,token,matchDestination,name,badId]);
  const needsDecision=checked&&['suggested','multiple'].includes(match.type);
  useEffect(()=>{if(purchase)return;api('/api/bad-stock',{token})
    .then(d=>setBadRows((d.rows||[]).filter(r=>r.resupply_required&&r.status!=='pending'&&Number(r.outstanding_quantity)>0)))
    .catch(e=>setError(e.message));},[token,purchase]);
  useEffect(()=>{if(selectedBad){setName(selectedBad.item_name);setCount('');setWeight('');setVolume('');
    if(selectedBad.unit!=='kg'&&units.includes(selectedBad.unit))setUnit(selectedBad.unit);}},[selectedBad]);
  async function submit(e) {
    e.preventDefault();setError('');
    if (!count&&!weight&&!volume) {setError('Enter a count, weight, or volume.');return;}
    if(purchase&&(!destination||!checked||needsDecision&&!decision)){setError('Choose a destination and review the matching items first.');return;}
    if(!purchase&&!badId&&(!checked||needsDecision&&!decision)){setError('Review the matching items before saving.');return;}
    setBusy(true);
    try {
      const priceBasis=weight&&count?basis:weight?'weight':'count';
      const result=await api(!purchase&&badId&&badId!=='choose'?'/api/bad-stock/'+badId+'/resupply':'/api/inventory',{token,method:'POST',body:JSON.stringify({
        dailyRegister:kind,itemName:name,count:count||null,countUnit:unit,weightKg:weight||null,volumeLitres:volume||null,requestId:requestId.current,
        category,storageLocation:location,...(!purchase&&badId?{badStockId:badId}:{}),
        ...(!purchase&&needsDecision?(decision==='new'?{createNew:true}:{matchId:decision}):{}),
        ...(purchase?{unitPrice:price,priceBasis,destination,...(needsDecision?(decision==='new'?{createNew:true}:{matchId:decision}):{})}:{})
      })});
      onSaved(result.entry);
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <div className="scrim" onMouseDown={e=>e.target===e.currentTarget&&!busy&&onClose()}>
    <section className="dialog workflow-dialog" role="dialog" aria-modal="true" aria-labelledby="supply-form-title">
      <div className="dialog-top"><span className="dialog-icon"><PackagePlus size={18}/></span><button className="close" aria-label="Close" disabled={busy} onClick={onClose}><X size={18}/></button></div>
      <h2 id="supply-form-title">Add today's {kind}</h2>
      <p className="supply-muted">Saving records the date and time in WAT and adds the quantity to {purchase?'the selected destination':'inventory'}.</p>
      <form className="stack dialog-form" onSubmit={submit}>
        {!purchase&&<><label><input type="checkbox" checked={!!badId} onChange={e=>setBadId(e.target.checked?'choose':'')}/> Is this a Bad Stock Resupply?</label>
          {!!badId&&<label>Outstanding bad-stock record<select required value={badId==='choose'?'':badId} onChange={e=>setBadId(e.target.value||'choose')}>
            <option value="">Select a record</option>{badRows.map(r=><option key={r.id} value={r.id}>{r.item_name} · {r.outstanding_quantity} {r.unit} · {new Date(r.recorded_at).toLocaleDateString('en-GB',{timeZone:zone})}</option>)}</select>
            {selectedBad&&<small>Outstanding {selectedBad.outstanding_quantity} {selectedBad.unit}. Enter the quantity received below.</small>}</label>}</>}
        {purchase&&<label>Where should this purchased item be added?
          <select required value={destination} onChange={e=>{setDestination(e.target.value);if(e.target.value==='kitchen_ingredients'&&unit==='other')setUnit('pieces');}}>
            <option value="">Select destination</option><option value="main_inventory">Main Inventory</option>
            <option value="kitchen_ingredients">Kitchen Ingredients</option></select></label>}
        <label>Item name<input autoFocus required readOnly={!!selectedBad} maxLength={150} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Tomatoes"/></label>
        {matchDestination&&!badId&&name.trim()&&<div className="purchase-match" aria-live="polite">
          {checking?'Checking existing items…':matchError?<span className="error">{matchError}</span>:
            checked&&['exact','normalized'].includes(match.type)?<span>Existing match: <b>{match.matches[0].name}</b>. This purchase will be added to that record.
              {destination==='kitchen_ingredients'&&match.matches[0].unit?' Stock unit: '+match.matches[0].unit+'.':''}</span>:
            needsDecision?<><span>Possible matches. Choose the correct record before saving.</span>
              {match.matches.map(r=><label className="purchase-option" key={r.id}><input type="radio" name="purchase-match" checked={decision===r.id} onChange={()=>setDecision(r.id)}/>
                {r.name} · {r.unit||r.count_unit||'stock'}</label>)}
              {match.type==='suggested'&&<label className="purchase-option"><input type="radio" name="purchase-match" checked={decision==='new'} onChange={()=>setDecision('new')}/> Create a new item</label>}</>:
            checked?'No matching item found. A new record will be created.':null}
        </div>}
        <div className="form-row"><label>Count <small>Optional</small><input type="number" min="1" max="2147483647" step="1" value={count} onChange={e=>setCount(e.target.value)}/></label>
          <label>Count unit<select value={unit} disabled={!count} onChange={e=>setUnit(e.target.value)}>{units.filter(u=>destination!=='kitchen_ingredients'||u!=='other').map(u=><option key={u} value={u}>{u}</option>)}</select></label></div>
        <label>Weight in kg <small>Optional</small><input type="number" min="0.001" max="999999999.999" step="0.001" value={weight} onChange={e=>setWeight(e.target.value)}/></label>
        {!purchase&&<label>Volume in litres <small>Use separately from weight and count</small><input type="number" min="0.001" max="999999999.999" step="0.001" value={volume} onChange={e=>setVolume(e.target.value)}/></label>}
        <small className="supply-muted">Enter at least one quantity. For grams or millilitres, enter the equivalent in kg or litres.</small>
        {purchase&&destination==='kitchen_ingredients'&&weight&&count&&<small className="supply-muted">Kitchen Ingredients tracks one unit per item. Both measurements are saved on the purchase. Existing stock uses its configured unit. For a new ingredient, the price basis determines its stock unit.</small>}
        {purchase&&<>{weight&&count&&<label>Price per<select value={basis} onChange={e=>setBasis(e.target.value)}>
          <option value="weight">Kilogram</option><option value="count">{unit}</option></select></label>}
          <label>Unit price (₦ per {weight&&count?(basis==='weight'?'kg':unit):weight?'kg':count?unit:'unit'})
            <input required type="number" min="0" max="9999999999.99" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
          {(weight||count)&&price!==''&&<small className="supply-muted">Total purchase value ₦{(Number(price)*Number(weight&&count?(basis==='weight'?weight:count):weight||count)).toLocaleString('en-NG',{maximumFractionDigits:2})}</small>}</>}
        {destination!=='kitchen_ingredients'&&<><label>Category <small>Optional for new items</small><input maxLength={100} value={category} onChange={e=>setCategory(e.target.value)}/></label>
        <label>Storage location <small>Optional for new items</small><input maxLength={150} value={location} onChange={e=>setLocation(e.target.value)}/></label></>}
        {error&&<div className="error">{error}</div>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy||!!badId&&!selectedBad||purchase&&(!checked||needsDecision&&!decision)}>{busy?'Saving…':'Save '+kind}</button></div>
      </form>
    </section>
  </div>;
}

export default function DailySupply({token,kind='supply',canAdd=false,canExport=canAdd,onPosted,resupplyId,clearResupply}) {
  const purchase=kind==='purchase', title=purchase?'Daily Purchase':'Daily Supply', base='/api/daily-'+kind;
  const [today,setToday]=useState(todayInLagos);
  const [selected,setSelected]=useState(today),[month,setMonth]=useState(today.slice(0,7));
  const [entries,setEntries]=useState([]),[days,setDays]=useState([]),[loading,setLoading]=useState(true);
  const [error,setError]=useState(''),[calendarError,setCalendarError]=useState(''),[form,setForm]=useState(false),[revision,setRevision]=useState(0);
  const [reversing,setReversing]=useState(null),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
  const [scope,setScope]=useState('day'),[draft,setDraft]=useState({from:'',to:''}),[range,setRange]=useState({from:'',to:''});
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  const [offset,setOffset]=useState(0),[nextOffset,setNextOffset]=useState(null);
  useEffect(()=>{if(resupplyId)setForm(true);},[resupplyId]);
  useEffect(()=>{
    const timer=setInterval(()=>{
      const next=todayInLagos();
      if(next!==today) {if(selected===today){setSelected(next);setMonth(next.slice(0,7));}setToday(next);}
    },30000);
    return ()=>clearInterval(timer);
  },[today,selected]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');setEntries([]);
    const query=scope==='day'?base+'?date='+selected:base+'/report?'+new URLSearchParams({...scope==='range'?range:{from:'',to:''},limit:'50',offset:String(offset)});
    if(scope==='range'&&!range.from&&!range.to){setEntries([]);setLoading(false);return ()=>controller.abort();}
    api(query,{token,signal:controller.signal})
      .then(d=>{setEntries(d.entries||[]);setNextOffset(d.nextOffset??null);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[token,selected,revision,base,scope,range,offset]);
  useEffect(()=>{
    const controller=new AbortController();
    setDays([]);setCalendarError('');
    api(base+'/calendar?month='+month,{token,signal:controller.signal})
      .then(d=>setDays(d.days||[])).catch(e=>{if(!controller.signal.aborted)setCalendarError(e.message);});
    return ()=>controller.abort();
  },[token,month,revision,base]);
  function select(date) {setSelected(date);setMonth(date.slice(0,7));setScope('day');setOffset(0);}
  function saved(entry) {setForm(false);clearResupply?.();setToday(todayInLagos());select(entry.entry_date||entry.supply_date);setRevision(v=>v+1);onPosted?.();}
  async function exportExcel(){
    setExporting(true);setExportError('');
    const dates=scope==='day'?{from:selected,to:selected}:scope==='range'?range:{from:'',to:''};
    try{
      const rows=await collectReportPages((offset,limit)=>{
        const params=new URLSearchParams({...dates,offset:String(offset),limit:String(limit)});
        return api(base+'/report?'+params,{token});
      },'entries');
      const report=dailyExport(rows,kind);
      const period=dates.from||dates.to?[(dates.from||'Start'),...(dates.from===dates.to?[]:[dates.to||'End'])].join('_to_'):'All_History';
      downloadXlsx('Daily_'+(purchase?'Purchase':'Supply')+'_Report_'+period,report.headings,report.rows,report);
    }catch(e){setExportError(e.message);}finally{setExporting(false);}
  }
  async function reverse(e){e.preventDefault();setBusy(true);setError('');try{
    await api('/api/inventory/'+reversing.inventory_item_id+'/reverse/'+reversing.transaction_id,{token,method:'POST',body:JSON.stringify({reason})});
    setReversing(null);setReason('');setRevision(v=>v+1);onPosted?.();
  }catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="content supply-page">
    <div className="page-title"><div><div className="kicker">{purchase?'PURCHASE':'SUPPLY'} REGISTER</div><h1>{title}</h1>
      <p>Record {purchase?'purchases':'deliveries'} by date and add quantities to inventory.</p></div>
      {canAdd&&<button className="primary" onClick={()=>setForm(true)}><Plus size={17}/> Add today's {kind}</button>}</div>
    {canExport&&<section className="supply-panel report-panel">
      <div className="report-panel-head"><div><h2>Excel reports</h2><p className="supply-muted">Download the complete register for your chosen period.</p></div>
        <ReportActions onExcel={exportExcel} busy={exporting} disabled={scope==='range'&&!range.from&&!range.to}/></div>
      <div className="report-fields"><label>View and export period<select value={scope} onChange={e=>{setScope(e.target.value);setOffset(0);setExportError('');}}>
        <option value="all">All history</option><option value="day">Selected calendar day</option><option value="range">Date range</option></select></label></div>
      {scope==='range'&&<DateRangeFields value={draft} onChange={setDraft} onApply={()=>{setRange({from:draft.from||draft.to,to:draft.to||draft.from});setOffset(0);}}
        onClear={()=>{setDraft({from:'',to:''});setRange({from:'',to:''});setScope('all');setOffset(0);}}/>}
      {scope==='range'&&range.from&&<p className="supply-muted">Applied: {range.from} to {range.to}</p>}
      {exportError&&<p className="error">{exportError}</p>}
    </section>}
    <div className="supply-layout">
      <section className="supply-panel supply-entries">
        <div className="supply-heading"><span className="supply-icon"><CalendarDays size={19}/></span><div>
          <h2>{scope==='all'?title+' history':scope==='range'?title+' date range':selected===today?"Today's "+(purchase?'Purchase':'Supply'):title}</h2>
          <p>{scope==='all'?'All history':scope==='range'?(range.from?range.from+' to '+range.to:'Apply a date range'):dateLabel(selected,{weekday:'long',day:'numeric',month:'long',year:'numeric'})} · WAT</p></div></div>
        {error?<div className="error">{error}</div>:loading?<p className="supply-muted">Loading supplies…</p>:!entries.length?
          <div className="supply-empty"><PackagePlus size={25}/><b>No {purchase?'purchases':'supplies'} recorded</b><p>{selected===today?'Add today’s first entry to get started.':'Choose another date or return to today.'}</p></div>:
          <div className="supply-table-wrap"><table className="supply-table"><thead><tr><th>Item name</th><th>Count</th><th>Weight</th>{purchase&&<><th>Destination</th><th>Unit price</th><th>Total</th></>}<th>Time (WAT)</th><th>Recorded by</th></tr></thead>
            <tbody>{entries.map(e=><tr key={e.id}><td><b>{e.item_name}</b></td><td>{e.item_count?number(e.item_count)+' '+e.count_unit:'—'}</td>
              <td>{e.weight_kg?number(e.weight_kg)+' kg':e.volume_litres?number(e.volume_litres)+' litres':'—'}</td>
              {purchase&&<><td>{e.stock_destination==='kitchen_ingredients'?'Kitchen Ingredients':'Main Inventory'}</td>
                <td>₦{Number(e.unit_price).toLocaleString('en-NG')} / {e.price_basis==='weight'?'kg':e.count_unit}</td>
                <td>₦{(Number(e.unit_price)*Number(e.price_basis==='weight'?e.weight_kg:e.item_count)).toLocaleString('en-NG',{maximumFractionDigits:2})}</td></>}
              <td><Clock3 size={13}/> {scope!=='day'&&new Date(e.supplied_at).toLocaleDateString('en-GB',{timeZone:zone})+' '}{clockLabel(e.supplied_at)}</td><td>{e.recorded_by_name}
                {e.bad_stock_id&&(e.reversed_at?<small> · Reversed</small>:<><small> · Bad-stock resupply</small>{canAdd&&<button onClick={()=>{setReversing(e);setReason('');}}>Reverse</button>}</>)}
              </td></tr>)}</tbody></table></div>}
        {scope!=='day'&&(offset>0||nextOffset!=null)&&<div className="report-pagination"><span>Showing {offset+1}–{offset+entries.length}</span>
          <div className="report-actions"><button className="secondary" disabled={loading||offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</button>
          <button className="secondary" disabled={loading||nextOffset==null} onClick={()=>setOffset(nextOffset)}>Next</button></div></div>}
      </section>
      <div><SupplyCalendar month={month} selected={selected} today={today} days={days} onMonth={setMonth} onSelect={select}/>
        {calendarError&&<div className="error">{calendarError}</div>}</div>
    </div>
    {form&&<SupplyForm token={token} kind={kind} resupplyId={resupplyId} onClose={()=>{setForm(false);clearResupply?.();}} onSaved={saved}/>}
    {reversing&&<div className="scrim"><section className="dialog workflow-dialog" role="dialog" aria-modal="true" aria-label="Reverse resupply">
      <h2>Reverse resupply</h2><p>This removes the received quantity from inventory and restores the outstanding replacement balance.</p>
      <form className="stack" onSubmit={reverse}><label>Reason<input required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        {error&&<p className="error">{error}</p>}<button className="primary" disabled={busy}>Confirm reversal</button>
        <button type="button" disabled={busy} onClick={()=>setReversing(null)}>Cancel</button></form></section></div>}
  </div>;
}

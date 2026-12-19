import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, PackagePlus, Plus, X } from 'lucide-react';
import api from './api.js';
import './daily-supply.css';

const zone = 'Africa/Lagos';
const units = ['pieces','pack','crate','carton','bag','bottle','basket','box','tray','other'];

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

function SupplyForm({token,onClose,onSaved,kind}) {
  const purchase=kind==='purchase';
  const [name,setName]=useState(''),[count,setCount]=useState(''),[unit,setUnit]=useState('pieces'),[weight,setWeight]=useState('');
  const [price,setPrice]=useState(''),[basis,setBasis]=useState('weight'),[category,setCategory]=useState(''),[location,setLocation]=useState('');
  const requestId=useRef(crypto.randomUUID());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e) {
    e.preventDefault();setError('');
    if (!count&&!weight) {setError('Enter a count, weight, or both.');return;}
    setBusy(true);
    try {
      const priceBasis=weight&&count?basis:weight?'weight':'count';
      const result=await api('/api/inventory',{token,method:'POST',body:JSON.stringify({
        dailyRegister:kind,itemName:name,count:count||null,countUnit:unit,weightKg:weight||null,requestId:requestId.current,
        category,storageLocation:location,...(purchase?{unitPrice:price,priceBasis}:{})
      })});
      onSaved(result.entry);
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <div className="scrim" onMouseDown={e=>e.target===e.currentTarget&&!busy&&onClose()}>
    <section className="dialog workflow-dialog" role="dialog" aria-modal="true" aria-labelledby="supply-form-title">
      <div className="dialog-top"><span className="dialog-icon"><PackagePlus size={18}/></span><button className="close" aria-label="Close" disabled={busy} onClick={onClose}><X size={18}/></button></div>
      <h2 id="supply-form-title">Add today's {kind}</h2>
      <p className="supply-muted">Saving records the date and time in WAT and adds the quantity to inventory.</p>
      <form className="stack dialog-form" onSubmit={submit}>
        <label>Item name<input autoFocus required maxLength={150} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Tomatoes"/></label>
        <div className="form-row"><label>Count <small>Optional</small><input type="number" min="1" max="2147483647" step="1" value={count} onChange={e=>setCount(e.target.value)}/></label>
          <label>Count unit<select value={unit} disabled={!count} onChange={e=>setUnit(e.target.value)}>{units.map(u=><option key={u} value={u}>{u}</option>)}</select></label></div>
        <label>Weight in kg <small>Optional</small><input type="number" min="0.001" max="999999999.999" step="0.001" value={weight} onChange={e=>setWeight(e.target.value)}/></label>
        <small className="supply-muted">Enter at least one quantity.</small>
        {purchase&&<>{weight&&count&&<label>Price per<select value={basis} onChange={e=>setBasis(e.target.value)}>
          <option value="weight">Kilogram</option><option value="count">{unit}</option></select></label>}
          <label>Unit price (₦ per {weight&&count?(basis==='weight'?'kg':unit):weight?'kg':count?unit:'unit'})
            <input required type="number" min="0" max="9999999999.99" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
          {(weight||count)&&price!==''&&<small className="supply-muted">Total purchase value ₦{(Number(price)*Number(weight&&count?(basis==='weight'?weight:count):weight||count)).toLocaleString('en-NG',{maximumFractionDigits:2})}</small>}</>}
        <label>Category <small>Optional for new items</small><input maxLength={100} value={category} onChange={e=>setCategory(e.target.value)}/></label>
        <label>Storage location <small>Optional for new items</small><input maxLength={150} value={location} onChange={e=>setLocation(e.target.value)}/></label>
        {error&&<div className="error">{error}</div>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy?'Saving…':'Save '+kind}</button></div>
      </form>
    </section>
  </div>;
}

export default function DailySupply({token,kind='supply',canAdd=false,onPosted}) {
  const purchase=kind==='purchase', title=purchase?'Daily Purchase':'Daily Supply', base='/api/daily-'+kind;
  const [today,setToday]=useState(todayInLagos);
  const [selected,setSelected]=useState(today),[month,setMonth]=useState(today.slice(0,7));
  const [entries,setEntries]=useState([]),[days,setDays]=useState([]),[loading,setLoading]=useState(true);
  const [error,setError]=useState(''),[calendarError,setCalendarError]=useState(''),[form,setForm]=useState(false),[revision,setRevision]=useState(0);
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
    api(base+'?date='+selected,{token,signal:controller.signal})
      .then(d=>setEntries(d.entries||[])).catch(e=>{if(!controller.signal.aborted)setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[token,selected,revision,base]);
  useEffect(()=>{
    const controller=new AbortController();
    setDays([]);setCalendarError('');
    api(base+'/calendar?month='+month,{token,signal:controller.signal})
      .then(d=>setDays(d.days||[])).catch(e=>{if(!controller.signal.aborted)setCalendarError(e.message);});
    return ()=>controller.abort();
  },[token,month,revision,base]);
  function select(date) {setSelected(date);setMonth(date.slice(0,7));}
  function saved(entry) {setForm(false);setToday(todayInLagos());select(entry.entry_date||entry.supply_date);setRevision(v=>v+1);onPosted?.();}
  return <div className="content supply-page">
    <div className="page-title"><div><div className="kicker">{purchase?'PURCHASE':'SUPPLY'} REGISTER</div><h1>{title}</h1>
      <p>Record {purchase?'purchases':'deliveries'} by date and add quantities to inventory.</p></div>
      {canAdd&&<button className="primary" onClick={()=>setForm(true)}><Plus size={17}/> Add today's {kind}</button>}</div>
    <div className="supply-layout">
      <section className="supply-panel supply-entries">
        <div className="supply-heading"><span className="supply-icon"><CalendarDays size={19}/></span><div>
          <h2>{selected===today?"Today's "+(purchase?'Purchase':'Supply'):title}</h2>
          <p>{dateLabel(selected,{weekday:'long',day:'numeric',month:'long',year:'numeric'})} · WAT</p></div></div>
        {error?<div className="error">{error}</div>:loading?<p className="supply-muted">Loading supplies…</p>:!entries.length?
          <div className="supply-empty"><PackagePlus size={25}/><b>No {purchase?'purchases':'supplies'} recorded</b><p>{selected===today?'Add today’s first entry to get started.':'Choose another date or return to today.'}</p></div>:
          <div className="supply-table-wrap"><table className="supply-table"><thead><tr><th>Item name</th><th>Count</th><th>Weight</th>{purchase&&<><th>Unit price</th><th>Total</th></>}<th>Time (WAT)</th><th>Recorded by</th></tr></thead>
            <tbody>{entries.map(e=><tr key={e.id}><td><b>{e.item_name}</b></td><td>{e.item_count?number(e.item_count)+' '+e.count_unit:'—'}</td>
              <td>{e.weight_kg?number(e.weight_kg)+' kg':'—'}</td>
              {purchase&&<><td>₦{Number(e.unit_price).toLocaleString('en-NG')} / {e.price_basis==='weight'?'kg':e.count_unit}</td>
                <td>₦{(Number(e.unit_price)*Number(e.price_basis==='weight'?e.weight_kg:e.item_count)).toLocaleString('en-NG',{maximumFractionDigits:2})}</td></>}
              <td><Clock3 size={13}/> {clockLabel(e.supplied_at)}</td><td>{e.recorded_by_name}</td></tr>)}</tbody></table></div>}
      </section>
      <div><SupplyCalendar month={month} selected={selected} today={today} days={days} onMonth={setMonth} onSelect={select}/>
        {calendarError&&<div className="error">{calendarError}</div>}</div>
    </div>
    {form&&<SupplyForm token={token} kind={kind} onClose={()=>setForm(false)} onSaved={saved}/>}
  </div>;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChartNoAxesColumn, ClipboardList, Clock3, Wheat } from 'lucide-react';
import { KitchenStock } from './IngredientOperations.jsx';
import MealProduction from './MealProduction.jsx';
import IngredientUsageEditor from './IngredientUsageEditor.jsx';
import { downloadCsv, downloadPdf } from './report-downloads.js';
import { downloadXlsx } from './xlsx-download.js';
import { productionNotes } from './kitchen-production-notes.js';
import './kitchen-portal.css';

const zone='Africa/Lagos';
function lagosDate(now) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=t=>parts.find(p=>p.type===t)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
function shift(date,days) {
  const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
function monday(date) {
  const day=new Date(date+'T12:00:00Z').getUTCDay();return shift(date,-((day+6)%7));
}
function label(date,options={day:'numeric',month:'short'}) {
  return new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',...options});
}
function quantities(row) {
  return [Number(row.weight)>0?Number(row.weight)+' '+(row.weight_unit||'kg'):'',
    Number(row.item_count)>0?Number(row.item_count)+' '+(row.count_unit||'pieces'):''].filter(Boolean).join(' / ')||'—';
}
function balance(row) {return Number(row.opening_portions)+Number(row.prepared_portions)-Number(row.used_portions);}
const rounded=n=>Number(Number(n).toFixed(3));
const measured=unit=>['kg','g','litres','ml'].includes(unit);
const todayProductions=production=>(production?.history||[]).filter(h=>lagosDate(new Date(h.produced_at))===lagosDate(new Date()));
const productionLabel=record=>`${record.meal_name||record.recipe_snapshot?.meal||record.recipe_snapshot?.food_name||'Meal'} · ${new Date(record.produced_at).toLocaleTimeString('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'})} · ${record.chef_name||'Chef'} · ${record.servings} servings`;
function UsageDownloads({days,ingredients,production,start,end}) {
  const headings=['Date','Item','Unit','Portion','Used','Remaining','Notes'];
  const ingredientNotes=new Map(), receivedNotes=new Map();
  for(const h of production?.history||[]){
    const date=lagosDate(new Date(h.produced_at));
    for(const l of h.consumption_snapshot||[]){
      const note=productionNotes(h,l);
      if(!note)continue;
      const map=l.kind==='ingredient'?ingredientNotes:l.dayId?receivedNotes:null;
      if(!map)continue;
      const key=l.kind==='ingredient'?date+':'+l.id+':'+l.unit:l.dayId;
      const entries=map.get(key)||new Set();entries.add(note);map.set(key,entries);
    }
  }
  const rows=[
    ...ingredients.map(r=>[r.usage_date,r.item_name,r.unit,Number(r.portion),Number(r.used),Number(r.remaining),
      [...(ingredientNotes.get(r.usage_date+':'+r.ingredient_id+':'+r.unit)||[])].join('\n')]),
    ...days.map(r=>[r.usage_date,r.item_name,Number(r.weight)>0?r.weight_unit:r.count_unit,
      Number(r.opening_portions)+Number(r.prepared_portions),Number(r.used_portions),balance(r),
      [...(receivedNotes.get(r.id)||[])].join('\n')]),
    ...(production?.history||[]).flatMap(h=>{
      const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(h.produced_at));
      const p=t=>parts.find(x=>x.type===t).value;
      const date=p('year')+'-'+p('month')+'-'+p('day');
      return date<start||date>end?[]:(h.consumption_snapshot||[]).filter(l=>l.kind==='inventory')
        .map(l=>[date,l.name,l.unit,Number(l.quantity)+Number(l.remaining),l.quantity,l.remaining,productionNotes(h,l)]);
    })
  ];
  const name='kitchen-usage-'+start+(end!==start?'-to-'+end:'');
  return <div className="kp-actions">
    <button onClick={()=>downloadCsv(name,headings,rows)}>CSV</button>
    <button onClick={()=>downloadXlsx(name,headings,rows)}>XLSX</button>
    <button onClick={()=>downloadPdf(name,{title:'Kitchen Usage',restaurant:'MyStock',period:start+' to '+end,headings,rows})}>PDF</button>
  </div>;
}

function IngredientDailyRow({row,editable,save}) {
  const [used,setUsed]=useState(String(Number(row.used))),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const [portion,setPortion]=useState(String(Number(row.portion)));
  const request=useRef('');
  const total=Number(portion), prior=Number(row.used), value=Number(used);
  const available=rounded(Number(row.remaining)+prior);
  useEffect(()=>{setUsed(String(Number(row.used)));request.current='';},[row.used]);
  useEffect(()=>{setPortion(String(Number(row.portion)));},[row.portion]);
  const valid=used!==''&&portion!==''&&Number.isFinite(value)&&Number.isFinite(total)&&value>=prior&&value<=total&&total<=available&&
    (measured(row.unit)||Number.isInteger(value)&&Number.isInteger(total))&&
    Math.abs(value*1000-Math.round(value*1000))<0.0001&&Math.abs(total*1000-Math.round(total*1000))<0.0001;
  async function submit(e) {
    e.preventDefault();
    if(!valid||(value===prior&&total===Number(row.portion)))return;
    if(!request.current)request.current=crypto.randomUUID();
    setBusy(true);setStatus('');
    try {
      await save(row.ingredient_id,{used:value,portion:total,unit:row.unit,date:row.usage_date,expectedUsed:prior,requestId:request.current});
      request.current='';setStatus('Saved');
    }catch(err){setStatus(err.message||'Could not save.');}
    finally{setBusy(false);}
  }
  return <article className="kp-row kp-ingredient-row">
    <div className="kp-row-heading"><div><b>{row.item_name}</b><small>Ingredient · {row.unit}</small></div></div>
    <form onSubmit={submit}>
      <div className="kp-cells">
        <label>Portion ({row.unit}){editable?<input type="number" aria-label={'Portion for '+row.item_name}
          min={prior} max={available} step={measured(row.unit)?'0.001':'1'} value={portion}
          onChange={e=>{setPortion(e.target.value);setStatus('');request.current='';}}/>:<strong>{total}</strong>}</label>
        <label>Amount used ({row.unit}){editable?<input type="number" aria-label={'Amount used for '+row.item_name}
          min={prior} max={total} step={measured(row.unit)?'0.001':'1'} value={used}
          onChange={e=>{setUsed(e.target.value);setStatus('');request.current='';}}/>:<strong>{prior}</strong>}</label>
        <div>Remaining<strong>{valid?rounded(total-value):'-'} {row.unit}</strong></div>
      </div>
      {editable&&<div className="kp-actions"><button className="primary" disabled={busy||!valid||(value===prior&&total===Number(row.portion))}>{busy?'Saving.':'Save usage'}</button>
        <span role="status">{status}</span></div>}
    </form>
  </article>;
}

function IngredientWeek({rows}) {
  const groups=new Map();
  [...rows].sort((a,b)=>a.usage_date.localeCompare(b.usage_date)).forEach(r=>{
    const g=groups.get(r.ingredient_id)||{name:r.item_name,unit:r.unit,used:0,remaining:0,days:[]};
    g.used=rounded(g.used+Number(r.used));g.remaining=Number(r.remaining);g.days.push(r);groups.set(r.ingredient_id,g);
  });
  if(!groups.size)return null;
  return <section className="kp-panel"><h2>Ingredient usage</h2>
    {[...groups].map(([id,g])=><details className="kp-week-batch" key={id}><summary><b>{g.name}</b>
      <small>Used {g.used} {g.unit} · Remaining {g.remaining} {g.unit}</small></summary>
      {g.days.map(d=><p key={d.usage_date}>{label(d.usage_date)} · Portion {Number(d.portion)} · Used {Number(d.used)} · Remaining {Number(d.remaining)} {g.unit}</p>)}
    </details>)}</section>;
}

function UsageRow({row,editable,save,production,availableRows=[],split}) {
  const [splitOpen,setSplitOpen]=useState(false),[splitName,setSplitName]=useState(''),[splitQty,setSplitQty]=useState('');
  const total=Number(row.opening_portions)+Number(row.prepared_portions);
  const savedBasis=row.portion_basis||(Number(row.weight)>0?'weight':'count');
  const [basis,setBasis]=useState(savedBasis);
  const [portion,setPortion]=useState(String(total)),[used,setUsed]=useState(String(row.used_portions));
  const [status,setStatus]=useState(''),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
  const [dialog,setDialog]=useState(false),[mealId,setMeal]=useState(''),[chefId,setChef]=useState(''),[productionMode,setProductionMode]=useState('new'),[productionId,setProductionId]=useState('');
  const [servings,setServings]=useState('1'),[notes,setNotes]=useState(''),[search,setSearch]=useState('');
  const [extras,setExtras]=useState([]),[extraId,setExtraId]=useState('');
  const todayHistory=todayProductions(production);
  const reference=useRef('');
  useEffect(()=>{setPortion(String(total));setUsed(String(row.used_portions));setBasis(savedBasis);},[total,row.used_portions,row.version,savedBasis]);
  const unit=basis==='weight'?row.weight_unit:row.count_unit;
  const canSwitch=editable&&Number(row.weight)>0&&Number(row.item_count)>0;
  const factor=basis===savedBasis?1:basis==='count'?Number(row.item_count)/Number(row.weight):Number(row.weight)/Number(row.item_count);
  const opening=rounded(Number(row.opening_portions)*factor);
  const priorUsed=rounded(Number(row.used_portions)*factor);
  const precise=v=>Number.isFinite(Number(v))&&Math.abs(Number(v)*1000-Math.round(Number(v)*1000))<0.0001;
  const valid=portion!==''&&used!==''&&precise(portion)&&precise(used)&&
    Number(portion)>=opening&&Number(used)>=priorUsed&&Number(used)<=Number(portion)&&
    (basis!=='count'||Number.isInteger(Number(portion))&&Number.isInteger(Number(used)));
  async function submit() {
    if(!valid){setStatus('Used must be between zero and the total portions.');return;}
    if(Number(used)<priorUsed){setStatus('Recorded usage cannot be reduced.');return;}
    if(Number(used)>priorUsed){setDialog(true);return;}
    setBusy(true);setStatus('Saving…');
    try {await save(row.id,{total:Number(portion),used:Number(used),version:row.version,portionBasis:basis});setStatus('Saved');}
    catch(e){setStatus(e.message||'Could not save.');}
    finally {setBusy(false);}
  }
  async function confirmUsage() {
    if(!mealId||!chefId||busy||extras.some(e=>!Number.isFinite(Number(e.quantity))||Number(e.quantity)<=0))return;
    if(!reference.current)reference.current=crypto.randomUUID();
    setBusy(true);setStatus('');
    try{
      await save(row.id,{total:Number(portion),used:Number(used),version:row.version,portionBasis:basis,
        mealId,chefId,servings:Number(servings),notes,requestId:reference.current,
        productionId:productionMode==='existing'?productionId:undefined,
        extras:extras.map(e=>({dayId:e.id,version:e.version,quantity:Number(e.quantity)}))});
      reference.current='';setExtras([]);setExtraId('');setDialog(false);setStatus('Saved');
    }catch(e){setStatus(e.message||'Could not save.');}finally{setBusy(false);}
  }
  return <article className="kp-row">
    <div className="kp-row-heading"><div><b>{row.item_name}</b><small>{quantities(row)}</small></div>
      {row.carried_forward&&<span className="kp-tag">Carried forward</span>}</div>
    {editable&&Number(row.remaining)>0&&<div><button type="button" onClick={()=>setSplitOpen(!splitOpen)}>Split stock</button>
      {splitOpen&&<form onSubmit={async e=>{e.preventDefault();setBusy(true);try{
        await split({dayId:row.id,name:splitName,quantity:Number(splitQty),version:row.version});
        setSplitOpen(false);setSplitName('');setSplitQty('');setStatus('Stock split saved.');
      }catch(err){setStatus(err.message);}finally{setBusy(false);}}}>
        <label>New item name<input required maxLength={150} value={splitName} onChange={e=>setSplitName(e.target.value)} placeholder="Grilled Chicken Laps"/></label>
        <label>Quantity ({savedBasis==='weight'?row.weight_unit:row.count_unit})<input required type="number" min={savedBasis==='weight'?'0.001':'1'} step={savedBasis==='weight'?'0.001':'1'} max={Number(row.remaining)} value={splitQty} onChange={e=>setSplitQty(e.target.value)}/></label>
        <button disabled={busy}>Save split</button><button type="button" onClick={()=>setSplitOpen(false)}>Cancel</button>
      </form>}</div>}
    <details className="kp-details-button"><summary>Received</summary>
      <p>Received {quantities(row)} on {label(row.received_date)}</p>
      <p>Portions {total} · Used {row.used_portions} · Remaining {balance(row)}</p>
    </details>
    <label>Portion measure
      <select value={basis} disabled={!editable||!canSwitch} onChange={e=>{
        const next=e.target.value,ratio=next===basis?1:next==='count'?Number(row.item_count)/Number(row.weight):Number(row.weight)/Number(row.item_count);
        const nextPortion=rounded(Number(portion)*ratio),nextUsed=rounded(Number(used)*ratio);
        const nextOpening=rounded(Number(row.opening_portions)*(next===savedBasis?1:next==='count'?Number(row.item_count)/Number(row.weight):Number(row.weight)/Number(row.item_count)));
        if(next==='count'&&![nextPortion,nextUsed,nextOpening].every(Number.isInteger)){setStatus('This balance does not convert to a whole count. Keep weight selected.');return;}
        setBasis(next);setPortion(String(nextPortion));setUsed(String(nextUsed));setStatus('');
      }}>
        {Number(row.weight)>0&&<option value="weight">Weight · {row.weight_unit||'kg'}</option>}
        {Number(row.item_count)>0&&<option value="count">Count · {row.count_unit||'pieces'}</option>}
      </select>
    </label>
    <div className="kp-cells">
      <label>Portion ({unit}){editable?<input aria-label={'Portion for '+row.item_name} type="number" min={opening} step={basis==='weight'?'0.001':'1'} value={portion} onChange={e=>{setPortion(e.target.value);setStatus('');}}/>:<strong>{total}</strong>}</label>
      <label>Amount used ({unit}){editable?<input aria-label={'Amount used for '+row.item_name} type="number" min="0" step={basis==='weight'?'0.001':'1'} value={used} onChange={e=>{setUsed(e.target.value);setStatus('');}}/>:<strong>{row.used_portions}</strong>}</label>
      <div>Remaining<strong>{valid?rounded(Number(portion)-Number(used)):'-'} {unit}</strong></div>
    </div>
    {editable&&<div className="kp-actions"><button className="primary" disabled={busy||!valid} onClick={submit}>Save</button><span role="status">{status}</span></div>}
    {dialog&&<div className="kp-modal-backdrop"><div className="kp-panel kp-usage-dialog" role="dialog" aria-modal="true" aria-label="Link usage to a meal">
      <h3>Link usage to a meal</h3><p>{row.item_name} · {rounded(Number(used)-Number(row.used_portions))} portions used</p>
      <label>Production entry<select value={productionMode} onChange={e=>{setProductionMode(e.target.value);setProductionId('');setMeal('');setChef('');setServings('1');reference.current='';}}>
        <option value="new">Start a new meal entry</option><option value="existing" disabled={!todayHistory.length}>Add to a meal produced today</option></select></label>
      {productionMode==='existing'?<label>Today's meal<select value={productionId} onChange={e=>{
        const record=todayHistory.find(h=>h.id===e.target.value);setProductionId(e.target.value);setMeal(record?.meal_id||'');setChef(record?.chef_id||'');setServings(String(record?.servings||''));reference.current='';
      }}><option value="">Select today's production</option>{todayHistory.map(h=><option key={h.id} value={h.id}>{productionLabel(h)}</option>)}</select></label>:<>
        <label>Search meals<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <label>Meal<select value={mealId} onChange={e=>setMeal(e.target.value)}><option value="">Select meal</option>
          {(production?.meals||[]).filter(m=>m.id===mealId||m.name.toLowerCase().includes(search.toLowerCase())).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label>Chef responsible<select value={chefId} onChange={e=>setChef(e.target.value)}><option value="">Select chef</option>
          {(production?.chefs||[]).map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
        <label>Servings prepared<input type="number" min="1" step="1" value={servings} onChange={e=>setServings(e.target.value)}/></label>
        <label>Notes<input maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      </>}
      <p>{extras.length+1} of 30 items</p>
      {extras.map((e,i)=><div className="kp-panel" key={e.id}><b>{e.item_name}</b>
        <label>Portions used<input type="number" min="0.001" step="0.001" max={e.available} value={e.quantity}
          onChange={event=>setExtras(old=>old.map((x,j)=>j===i?{...x,quantity:event.target.value}:x))}/></label>
        <button onClick={()=>setExtras(old=>old.filter((_,j)=>j!==i))}>Remove</button></div>)}
      {extras.length<29&&<><label>Another received item<select value={extraId} onChange={e=>setExtraId(e.target.value)}>
        <option value="">Select item</option>{availableRows.filter(r=>r.id!==row.id&&!extras.some(e=>e.id===r.id)&&balance(r)>0)
          .map(r=><option key={r.id} value={r.id}>{r.item_name} · {balance(r)} portions available</option>)}</select></label>
        <button disabled={!extraId} onClick={()=>{
          const item=availableRows.find(r=>r.id===extraId);
          if(item)setExtras(old=>[...old,{id:item.id,version:item.version,item_name:item.item_name,available:balance(item),quantity:''}]);
          setExtraId('');
        }}>Add ingredient</button></>}
      <div className="kp-actions"><button className="primary" disabled={busy||(productionMode==='existing'?!productionId:!mealId||!chefId||!Number.isSafeInteger(Number(servings))||Number(servings)<1)||
        extras.some(e=>!Number.isFinite(Number(e.quantity))||Number(e.quantity)<=0||Number(e.quantity)>e.available)}
        onClick={confirmUsage}>Confirm usage</button><button disabled={busy} onClick={()=>setDialog(false)}>Cancel</button>
        <span role="status">{status}</span></div>
    </div></div>}
    <button className="kp-details-button" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>{expanded?'Hide details':'Item details'}</button>
    {expanded&&<div className="kp-details"><span>Received by {row.received_name||'Not recorded'}</span>
      <span>Recorded by {row.recorded_name||'Not recorded'}</span><span>Received {new Date(row.received_at).toLocaleString('en-GB',{timeZone:zone})} WAT</span>
      <span>Source transaction {row.transaction_id}</span><span>Opening portions {row.opening_portions}</span></div>}
  </article>;
}

function WeeklyTable({days,start,end}) {
  const batches=useMemo(()=>{
    const map=new Map();
    [...days].sort((a,b)=>a.usage_date.localeCompare(b.usage_date)).forEach(d=>{
      const b=map.get(d.batch_id)||{row:d,prepared:0,used:0,remaining:0,days:[]};
      b.prepared+=Number(d.prepared_portions);b.used+=Number(d.used_portions);b.remaining=balance(d);b.days.push(d);map.set(d.batch_id,b);
    });return [...map.values()];
  },[days]);
  const prepared=batches.reduce((a,b)=>a+b.prepared,0), used=batches.reduce((a,b)=>a+b.used,0), remaining=batches.reduce((a,b)=>a+b.remaining,0);
  const received=batches.filter(b=>b.row.received_date>=start&&b.row.received_date<=end);
  const unique=new Set(received.map(b=>b.row.item_id)).size;
  function receivedUnits(quantity,unit) {
    const totals=new Map();
    received.forEach(({row})=>{
      const amount=Number(row[quantity]||0), name=row[unit];
      if(amount>0&&name)totals.set(name,(totals.get(name)||0)+amount);
    });
    return [...totals].map(([name,amount])=>Number(amount.toFixed(3))+' '+name).join(' / ')||'0';
  }
  const carried=batches.filter(b=>b.days.some(d=>d.usage_date===start&&d.carried_forward)).length;
  const chart=Array.from({length:7},(_,i)=>{
    const date=shift(start,i);return {date,used:days.filter(d=>d.usage_date===date).reduce((a,d)=>a+Number(d.used_portions),0)};
  });
  const max=Math.max(1,...chart.map(d=>d.used));
  return <>
    <div className="kp-stats">{[['Items received',unique],['Portions prepared',prepared],['Portions used',used],['Closing portions',remaining],['Carried batches',carried]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
    <section className="kp-panel"><h2>Received this week</h2><p>Weight by unit · {receivedUnits('weight','weight_unit')}</p>
      <p>Count by unit · {receivedUnits('item_count','count_unit')}</p></section>
    <section className="kp-panel"><h2>Daily portions used</h2><div className="kp-chart">{chart.map(d=><div key={d.date}><b>{d.used}</b><i style={{height:(d.used/max*90)+'px'}}/><small>{label(d.date,{weekday:'short'})}</small></div>)}</div></section>
    <section className="kp-panel"><h2>Weekly breakdown</h2>{!batches.length&&<p>No usage recorded.</p>}
      {batches.map(b=><details className="kp-week-batch" key={b.row.batch_id}><summary><b>{b.row.item_name}</b>
        <small>Taken {received.includes(b)?quantities(b.row):'Before this week'} · Prepared {b.prepared} · Used {b.used} · Remaining {b.remaining}</small></summary>
        {b.days.map(d=><p key={d.id}>{label(d.usage_date)} · Opening {d.opening_portions} · Prepared {d.prepared_portions} · Used {d.used_portions} · Closing {balance(d)}</p>)}</details>)}
    </section>
  </>;
}

// readDays(start,end) returns {today,days}; saveDay(id,values) persists and returns the updated row.
// Supply these adapters from the application's existing data layer.
export default function KitchenPortal({readDays,saveDay,saveIngredientDay,ingredients=[],pending=[],recordUsage,processSpoilage,productionAction,receivedAction,onExit}) {
  const [now,setNow]=useState(()=>new Date()),[selected,setSelected]=useState(()=>lagosDate(new Date()));
  const [mode,setMode]=useState('daily'),[week,setWeek]=useState(()=>monday(lagosDate(new Date())));
  const [days,setDays]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  const [ingredientDays,setIngredientDays]=useState([]);
  const [production,setProduction]=useState(null);
  const [query,setQuery]=useState('');
  const matches=row=>[row.item_name,row.name,row.category,row.unit,row.weight_unit,row.count_unit]
    .some(value=>String(value||'').toLowerCase().includes(query.trim().toLowerCase()));
  const visibleDays=days.filter(matches),visibleIngredientDays=ingredientDays.filter(matches);
  const visibleIngredients=ingredients.filter(i=>Number(i.stock_quantity)>0&&matches(i));
  const visibleProduction=production&&{...production,history:(production.history||[]).map(h=>{
    if(!query.trim()||[h.meal_name,h.chef_name,h.recipe_snapshot?.food_name].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase())))return h;
    return {...h,consumption_snapshot:(h.consumption_snapshot||[]).filter(matches)};
  }).filter(h=>(h.consumption_snapshot||[]).length)};
  const today=lagosDate(now);
  const previousToday=useRef(today);
  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const prior=previousToday.current;
    if(prior!==today){setSelected(s=>s===prior?today:s);previousToday.current=today;}
  },[today]);
  const start=mode==='weekly'?week:selected;
  const end=mode==='weekly'?(shift(week,6)>today?today:shift(week,6)):selected;
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setDays([]);setIngredientDays([]);
    readDays(start,end).then(data=>{if(active){setDays(data.days||[]);setIngredientDays(data.ingredientDays||[]);setProduction(data.production);}}).catch(e=>{if(active)setError(e.message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[readDays,start,end,revision]);
  useEffect(()=>{
    let active=true;
    const timer=setInterval(()=>readDays(start,end).then(data=>{if(active){setDays(data.days||[]);setIngredientDays(data.ingredientDays||[]);setProduction(data.production);}}).catch(()=>{}),15000);
    return()=>{active=false;clearInterval(timer);};
  },[readDays,start,end]);
  async function refresh(){const data=await readDays(start,end);setDays(data.days||[]);setIngredientDays(data.ingredientDays||[]);setProduction(data.production);}
  async function saveIngredient(id,values){await saveIngredientDay(id,values);await refresh();}
  async function saveIngredientProduction(values){await productionAction('mealProduction',values);await refresh();}
  async function saveReceived(id,values){await receivedAction(id,values);await refresh();}
  async function save(id,values) {
    const result=await saveDay(id,values);
    setDays(rows=>rows.map(r=>r.id===id?{...r,...result}:r));
  }
  function goToday(){setSelected(today);setWeek(monday(today));setMode('daily');}
  return <main className="kitchen-portal">
    <header className="kp-header"><b>MyStock <span>Kitchen</span></b>{onExit&&<button onClick={onExit}>Exit</button>}</header>
    <div className="kp-content">
      <div className="kp-search"><label>{mode==='daily'||mode==='weekly'||mode==='received'?'Search kitchen usage':'Search kitchen items'}
        <input type="search" placeholder={mode==='daily'||mode==='weekly'||mode==='received'?'Find an item, ingredient or meal in usage':'Search items, ingredients or meals'} value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>{query&&<button onClick={()=>setQuery('')}>Clear</button>}</div>
      {mode==='production'?<MealProduction data={production} action={productionAction} refresh={refresh} searchFilter={query}/>:mode==='ingredients'?<KitchenStock ingredients={visibleIngredients} pending={pending} recordUsage={recordUsage} processSpoilage={processSpoilage} hideDeduction onChanged={refresh}/>:mode==='daily'||mode==='received'?<><section className="kp-intro"><small>KITCHEN USAGE</small>
        <h1>{mode==='received'?'Received stock':selected===today?'Today’s kitchen usage':'Daily kitchen usage'}</h1>
        <p>{label(selected,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p>
        <p><Clock3 size={15}/> {now.toLocaleTimeString('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'})} WAT</p></section>
        <div className="kp-date"><button onClick={()=>setSelected(shift(selected,-1))}>Previous</button>
          <input type="date" aria-label="Usage date" value={selected} max={today} onChange={e=>e.target.value&&setSelected(e.target.value)}/>
          <button disabled={selected>=today} onClick={()=>setSelected(shift(selected,1))}>Next</button></div>
        <p className="kp-notice">Daily usage is automatically locked at 12:00 AM WAT. Previous-day records are available for viewing but cannot be edited.</p>
      </>:<section className="kp-intro"><small>KITCHEN ANALYTICS</small><h1>Weekly kitchen usage</h1>
        <p>{label(week)} – {label(shift(week,6),{day:'numeric',month:'long',year:'numeric'})}</p>
        <div className="kp-date"><button onClick={()=>setWeek(shift(week,-7))}>Previous week</button>
          <button disabled={week>=monday(today)} onClick={()=>setWeek(shift(week,7))}>Next week</button></div></section>}
      {error&&<p className="kp-notice" role="alert">{error}</p>}
      {(mode==='daily'||mode==='weekly'||mode==='received')&&!loading&&!error&&
        <UsageDownloads days={visibleDays} ingredients={mode==='received'?[]:visibleIngredientDays} production={mode==='received'?null:visibleProduction} start={start} end={end}/>}
      {mode==='daily'&&!loading&&visibleIngredientDays.filter(row=>selected!==today||Number(row.remaining)>0).map(row=>
        selected===today?<IngredientUsageEditor key={row.ingredient_id+row.usage_date} row={row} production={production} save={saveIngredientProduction}/>:
          <IngredientDailyRow key={row.ingredient_id+row.usage_date} row={row} editable={false} save={saveIngredient}/>)}
      {mode==='weekly'&&!loading&&<IngredientWeek rows={visibleIngredientDays}/>}
      {mode==='ingredients'||mode==='production'?null:loading?<p>Loading usage…</p>:mode==='weekly'?<WeeklyTable days={visibleDays} start={start} end={end}/>:
        !visibleDays.length?((mode==='received'||!visibleIngredientDays.some(row=>selected!==today||Number(row.remaining)>0))&&<p className="kp-panel">{query?'No matching items.':'No kitchen usage recorded for this date.'}</p>):
        visibleDays.map(row=><UsageRow key={row.id} row={row} editable={selected===today} save={saveReceived} production={production} availableRows={days} split={async values=>{await productionAction('splitStock',values);await refresh();}}/>)}
    </div>
    <nav className="kp-nav"><button className={mode==='daily'&&selected===today?'active':''} onClick={goToday}><CalendarDays size={20}/>Today</button>
      <button className={mode==='daily'&&selected!==today?'active':''} onClick={()=>setMode('daily')}><ClipboardList size={20}/>Daily</button>
      <button className={mode==='weekly'?'active':''} onClick={()=>{setWeek(monday(today));setMode('weekly');}}><ChartNoAxesColumn size={20}/>Weekly</button>
      <button className={mode==='ingredients'?'active':''} onClick={()=>setMode('ingredients')}><Wheat size={20}/>Ingredients</button>
      <button className={mode==='received'?'active':''} onClick={()=>{setSelected(today);setMode('received');}}><ClipboardList size={20}/>Received</button>
      <button className={mode==='production'?'active':''} onClick={()=>setMode('production')}><ClipboardList size={20}/>Production</button></nav>
  </main>;
}

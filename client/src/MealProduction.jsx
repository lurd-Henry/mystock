import { useMemo, useRef, useState } from 'react';
import { downloadCsv, downloadPdf } from './report-downloads.js';
import { downloadXlsx } from './xlsx-download.js';
import { productionNotes } from './kitchen-production-notes.js';

export default function MealProduction({data,action,refresh,searchFilter=''}) {
  const [tab,setTab]=useState('history'),[mealId,setMeal]=useState(''),[chefId,setChef]=useState('');
  const [servings,setServings]=useState(''),[notes,setNotes]=useState(''),[lines,setLines]=useState([]);
  const [search,setSearch]=useState(''),[chefSearch,setChefSearch]=useState(''),[newMeal,setNewMeal]=useState(''),[adding,setAdding]=useState(false);
  const [picker,setPicker]=useState(false),[period,setPeriod]=useState('daily');
  const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [filter,setFilter]=useState('');
  const [date,setDate]=useState(()=>{
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'})
      .formatToParts(new Date()).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  });
  const request=useRef(''), lock=useRef(false);
  const stocks=useMemo(()=>[
    ...(data?.ingredients||[]).map(i=>({kind:'ingredient',id:i.id,name:i.name,quantity:i.stock_quantity,unit:i.stock_unit})),
    ...(data?.inventory||[]).flatMap(i=>[
      ...(Number(i.quantity)>0&&i.unit?[{kind:'inventory',id:i.id,name:i.item_name,quantity:i.quantity,unit:i.unit}]:[]),
      ...(Number(i.count_quantity)>0&&i.count_unit&&i.count_unit!==i.unit?[{kind:'inventory',id:i.id,name:i.item_name,quantity:i.count_quantity,unit:i.count_unit}]:[])
    ])
  ],[data]);
  const key=s=>s.kind+':'+s.id+':'+s.unit;
  const unitsFor=unit=>['kg','g'].includes(unit)?['kg','g']:['litres','ml'].includes(unit)?['litres','ml']:[unit];
  const inStockUnit=(quantity,unit,stockUnit)=>Number(quantity)*(unit==='kg'||unit==='litres'?1000:1)/(stockUnit==='kg'||stockUnit==='litres'?1000:1);
  const selected=lines.map(l=>({...l,stock:stocks.find(s=>key(s)===l.key)}));
  const valid=!!mealId&&!!chefId&&Number.isSafeInteger(Number(servings))&&Number(servings)>0&&lines.length>0&&
    selected.every(l=>l.stock&&Number(l.quantity)>0&&inStockUnit(l.quantity,l.unit,l.stock.unit)<=Number(l.stock.quantity)&&
      (['kg','g','litres','ml'].includes(l.unit)||Number.isInteger(Number(l.quantity))));
  function changeLine(index,patch){setLines(old=>old.map((l,i)=>i===index?{...l,...patch}:l));}
  function addLine(s){
    if(lines.length>=30||lines.some(l=>l.key===key(s)))return;
    if(lines.some(l=>l.stockId===s.id&&l.kind===s.kind))return;
    setLines(old=>[...old,{key:key(s),stockId:s.id,kind:s.kind,unit:s.unit,quantity:''}]);setSearch('');setPicker(false);
  }
  async function createMeal(e){
    e.preventDefault();setBusy(true);setError('');
    try{const m=await action('addMeal',{name:newMeal});await refresh();setMeal(m.id);setAdding(false);setNewMeal('');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(){
    if(lock.current||!valid)return;
    lock.current=true;setBusy(true);setError('');
    if(!request.current)request.current=crypto.randomUUID();
    try{
      const result=await action('mealProduction',{mealId,chefId,servings:Number(servings),notes,requestId:request.current,
        lines:selected.map(l=>({kind:l.stock.kind,id:l.stock.id,quantity:Number(l.quantity),unit:l.unit,stockUnit:l.stock.unit,notes:l.notes||''}))});
      setMessage('Production recorded. Reference '+result.id);setLines([]);setServings('');setNotes('');
      setConfirm(false);setTab('history');setFilter('');setPeriod('daily');request.current='';await refresh();
    }catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}
  }
  const history=(data?.history||[]).filter(h=>{
    const meal=h.meal_name||h.recipe_snapshot?.food_name||'';
    const chef=h.chef_name||'';
    const ingredients=(h.consumption_snapshot||[]).map(l=>l.name).join(' ');
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(h.produced_at));
    const part=t=>parts.find(p=>p.type===t).value;
    const day=part('year')+'-'+part('month')+'-'+part('day');
    const weekStart=new Date(date+'T12:00:00Z');
    if(date&&period==='weekly')weekStart.setUTCDate(weekStart.getUTCDate()-((weekStart.getUTCDay()+6)%7));
    const weekEnd=new Date(weekStart);weekEnd.setUTCDate(weekEnd.getUTCDate()+6);
    return (!date||(period==='monthly'?day.slice(0,7)===date.slice(0,7):period==='weekly'?
      day>=weekStart.toISOString().slice(0,10)&&day<=weekEnd.toISOString().slice(0,10):day===date))&&
      (meal+' '+chef+' '+ingredients).toLowerCase().includes(filter.toLowerCase())&&
      (meal+' '+chef+' '+ingredients).toLowerCase().includes(searchFilter.trim().toLowerCase());
  });
  const headings=['Reference','Meal','Chef','Servings','Date','Ingredient','Category','Quantity','Unit','Notes'];
  const exportRows=history.flatMap(h=>(h.consumption_snapshot||[]).map(l=>[
    h.id,h.meal_name||h.recipe_snapshot?.food_name,h.chef_name,h.servings,
    new Date(h.produced_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos'}),l.name,l.category||'',l.quantity,l.unit,productionNotes(h,l)
  ]));
  if(!data)return <p>Loading meal production.</p>;
  return <section className="kp-panel kp-production">
    <header className="kp-production-header">
      <div><span className="kp-production-eyebrow">KITCHEN · DAILY OPERATIONS</span>
        <h2>Production journal</h2>
        <p>Record each meal, who prepared it, and the stock used for the shift.</p></div>
      <div className="kp-production-mark" aria-hidden="true"><span>↗</span><i/><i/><i/></div>
    </header>
    <nav className="kp-production-tabs" aria-label="Production pages">
      <button className={tab==='history'?'active':''} onClick={()=>setTab('history')}>Production history</button>
      <button className={tab==='record'?'active':''} onClick={()=>{setTab('record');setMessage('');setError('');}}>＋ Add a meal</button>
    </nav>
    <div className="kp-production-body">
    {error&&<p role="alert" className="error">{error}</p>}{message&&<p role="status">{message}</p>}
    {tab==='record'?<>
      <label>Search meals<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <label>Meal name<select value={mealId} onChange={e=>setMeal(e.target.value)} disabled={confirm}>
        <option value="">Select meal</option>{(data.meals||[]).filter(m=>m.id===mealId||m.name.toLowerCase().includes(filter.toLowerCase())).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <button onClick={()=>setAdding(!adding)}>Add meal to menu</button>
      {adding&&<form onSubmit={createMeal}><label>New meal name<input required maxLength={150} value={newMeal} onChange={e=>setNewMeal(e.target.value)}/></label><button disabled={busy}>Save meal</button></form>}
      <label>Search chefs<input value={chefSearch} onChange={e=>setChefSearch(e.target.value)} disabled={confirm}/></label>
      <label>Chef responsible<select value={chefId} onChange={e=>setChef(e.target.value)} disabled={confirm}>
        <option value="">Select chef</option>{(data.chefs||[]).filter(c=>c.id===chefId||c.full_name.toLowerCase().includes(chefSearch.toLowerCase())).map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}
      </select></label>
      <label>Servings prepared<input type="number" min="1" step="1" value={servings} onChange={e=>setServings(e.target.value)} disabled={confirm}/></label>
      <p>{lines.length} of 30 ingredients added</p>
      {picker&&<label>Search ingredients and stock<input value={search} onChange={e=>setSearch(e.target.value)}/></label>}
      {picker&&lines.length<30&&<div className="kp-actions">{stocks.filter(s=>s.name.toLowerCase().includes(search.toLowerCase())&&!lines.some(l=>l.stockId===s.id&&l.kind===s.kind)).slice(0,12).map(s=>
        <button key={key(s)} disabled={confirm} onClick={()=>addLine(s)}>{s.name} · {Number(s.quantity)} {s.unit}</button>)}</div>}
      <button disabled={lines.length>=30||confirm} onClick={()=>{setSearch('');setPicker(!picker);}}>Add Ingredient</button>
      {selected.map((l,i)=><div className="kp-panel" key={l.key}><b>{l.stock?.name||'Unavailable'}</b>
        <p>Available {Number(l.stock?.quantity||0)} {l.stock?.unit}</p>
        <label>Quantity to deduct<input type="number" min="0.001" step="0.001"
          value={l.quantity} disabled={confirm} onChange={e=>changeLine(i,{quantity:e.target.value})}/></label>
        <label>Measurement unit<select value={l.unit} disabled={confirm} onChange={e=>changeLine(i,{unit:e.target.value})}>
          {unitsFor(l.stock?.unit).map(u=><option key={u}>{u}</option>)}</select></label>
        <label>Item notes (optional)<textarea maxLength={1000} value={l.notes||''} disabled={confirm}
          onChange={e=>changeLine(i,{notes:e.target.value})}/></label>
        <button disabled={confirm} onClick={()=>setLines(old=>old.filter((_,j)=>i!==j))}>Remove Ingredient</button></div>)}
      <label>Notes (optional)<textarea value={notes} maxLength={1000} disabled={confirm} onChange={e=>setNotes(e.target.value)}/></label>
      {confirm?<div className="kp-panel"><h3>Confirm production</h3>
        <p>{data.meals.find(m=>m.id===mealId)?.name} · {data.chefs.find(c=>c.id===chefId)?.full_name} · {servings} servings</p>
        {selected.map(l=><p key={l.key}>{l.stock?.name} · {l.quantity} {l.unit}</p>)}
        <div className="kp-actions"><button className="primary" disabled={busy} onClick={submit}>Confirm Production and Deduct Stock</button>
          <button disabled={busy} onClick={()=>setConfirm(false)}>Back</button></div></div>:
        <button className="primary" disabled={!valid||busy} onClick={()=>{setError('');setConfirm(true);}}>Review production</button>}
    </>:<>
      <label>Filter meal, chef or ingredient<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <label>Period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <label>Reference date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <p>{history.length} production entries · {history.reduce((sum,h)=>sum+Number(h.servings),0)} servings prepared</p>
      {data.history.length===500&&<p>Showing the latest 500 production entries.</p>}
      <div className="kp-actions">
        <button onClick={()=>downloadCsv('meal-production',headings,exportRows)}>CSV</button>
        <button onClick={()=>downloadXlsx('meal-production',headings,exportRows)}>XLSX</button>
        <button onClick={()=>downloadPdf('meal-production',{title:'Meal Production History',restaurant:'MyStock',period:period+' '+(date||'all loaded dates'),headings,rows:exportRows})}>PDF</button>
      </div>
      {!history.length&&<p>No production records found.</p>}
      {history.map(h=><article className="kp-panel kp-meal-card" key={h.id}>
        <h3>{h.meal_name||h.recipe_snapshot?.food_name||h.recipe_snapshot?.meal||'Meal'}</h3>
        <p>Chef {h.chef_name||'Recorded chef'} · {h.servings} servings</p>
        <p>{new Date(h.produced_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})} WAT</p>
        <h4>Ingredients used</h4>
        <div className="kp-meal-table"><table><thead><tr><th>Ingredient</th><th>Used</th><th>Remaining</th></tr></thead>
          <tbody>{(h.consumption_snapshot||[]).map((l,i)=><tr key={l.dayId||l.id||i}>
            <td>{l.name}</td><td>{l.quantity} {l.unit}</td><td>{l.remaining==null?'—':l.remaining+' '+l.unit}</td>
          </tr>)}</tbody></table></div>
        {h.notes&&<p>Notes {h.notes}</p>}
        <details><summary>Production reference</summary>{h.id}</details>
      </article>)}
    </>}
    </div>
  </section>;
}

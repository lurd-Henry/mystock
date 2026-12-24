import { useEffect, useRef, useState } from 'react';

const round=n=>Number(Number(n).toFixed(3));
const lagosDate=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export default function IngredientUsageEditor({row,production,save}) {
  const prior=Number(row.used), available=Number(row.remaining);
  const [used,setUsed]=useState(String(prior)),[dialog,setDialog]=useState(false);
  const [mealId,setMeal]=useState(''),[chefId,setChef]=useState(''),[servings,setServings]=useState('1');
  const [productionMode,setProductionMode]=useState('new'),[productionId,setProductionId]=useState('');
  const [notes,setNotes]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef(''),locked=useRef(false);
  useEffect(()=>{setUsed(String(prior));request.current='';},[prior]);
  const value=Number(used), delta=round(value-prior);
  const measured=['kg','g','litres','ml'].includes(row.unit);
  const valid=used!==''&&Number.isFinite(value)&&delta>0&&delta<=available&&
    (measured||Number.isInteger(value))&&Math.abs(value*1000-Math.round(value*1000))<0.0001;
  const todayHistory=(production?.history||[]).filter(h=>lagosDate(h.produced_at)===lagosDate(new Date()));
  const selectedProduction=todayHistory.find(h=>h.id===productionId);
  const productionLabel=record=>`${record.meal_name||record.recipe_snapshot?.meal||record.recipe_snapshot?.food_name||'Meal'} · ${new Date(record.produced_at).toLocaleTimeString('en-GB',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit'})} · ${record.chef_name||'Chef'} · ${record.servings} servings`;
  async function confirm(){
    if(locked.current||!valid||(productionMode==='existing'?!selectedProduction:!mealId||!chefId||!Number.isSafeInteger(Number(servings))||Number(servings)<1))return;
    locked.current=true;setBusy(true);setError('');
    if(!request.current)request.current=crypto.randomUUID();
    try{
      await save({mealId,chefId,servings:Number(servings),notes,requestId:request.current,productionId:productionMode==='existing'?productionId:undefined,
        expectedDailyUsed:prior,lines:[{kind:'ingredient',id:row.ingredient_id,quantity:delta,unit:row.unit,stockUnit:row.unit}]});
      setDialog(false);setError('Usage saved.');request.current='';
    }catch(e){setError(e.message||'Could not save usage.');}finally{locked.current=false;setBusy(false);}
  }
  return <article className="kp-row kp-ingredient-row">
    <div className="kp-row-heading"><div><b>{row.item_name}</b><small>Ingredient · {row.unit}</small></div></div>
    <div className="kp-cells">
      <div>Portion<strong>{round(available+prior)} {row.unit}</strong></div>
      <label>Amount used ({row.unit})<input type="number" aria-label={'Amount used for '+row.item_name}
        min={prior} max={round(available+prior)} step={measured?'0.001':'1'} value={used}
        onChange={e=>{setUsed(e.target.value);setError('');request.current='';}}/></label>
      <div>Remaining<strong>{round(available-Math.max(0,delta))} {row.unit}</strong></div>
    </div>
    <small>Enter the total used today. Previously recorded usage can be increased here.</small>
    <div className="kp-actions"><button className="primary" disabled={!valid||busy} onClick={()=>setDialog(true)}>Save usage</button>
      {!dialog&&<span role="status">{error}</span>}</div>
    {dialog&&<div className="kp-modal-backdrop"><div className="kp-panel kp-usage-dialog" role="dialog" aria-modal="true" aria-label="Link usage to a meal">
      <h3>Link usage to a meal</h3><p>{row.item_name} · {delta} {row.unit}</p>
      <label>Production entry<select value={productionMode} onChange={e=>{setProductionMode(e.target.value);setProductionId('');setMeal('');setChef('');setServings('1');request.current='';}}>
        <option value="new">Start a new meal entry</option><option value="existing" disabled={!todayHistory.length}>Add to a meal produced today</option></select></label>
      {productionMode==='existing'?<label>Today's meal<select value={productionId} onChange={e=>{
        const record=todayHistory.find(h=>h.id===e.target.value);setProductionId(e.target.value);setMeal(record?.meal_id||'');setChef(record?.chef_id||'');setServings(String(record?.servings||''));request.current='';
      }}><option value="">Select today's production</option>{todayHistory.map(h=><option key={h.id} value={h.id}>{productionLabel(h)}</option>)}</select></label>:<>
        <label>Meal<select value={mealId} onChange={e=>setMeal(e.target.value)}><option value="">Select meal</option>
          {(production?.meals||[]).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label>Chef responsible<select value={chefId} onChange={e=>setChef(e.target.value)}><option value="">Select chef</option>
          {(production?.chefs||[]).map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
        <label>Servings prepared<input type="number" min="1" step="1" value={servings} onChange={e=>setServings(e.target.value)}/></label>
        <label>Notes<input maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="kp-actions"><button className="primary" disabled={busy||(productionMode==='existing'?!selectedProduction:!mealId||!chefId||!Number.isSafeInteger(Number(servings))||Number(servings)<1)}
        onClick={confirm}>Confirm usage</button><button disabled={busy} onClick={()=>setDialog(false)}>Cancel</button></div>
    </div></div>}
  </article>;
}

import { useEffect, useRef, useState } from 'react';

const round=n=>Number(Number(n).toFixed(3));
export default function IngredientUsageEditor({row,production,save}) {
  const prior=Number(row.used), available=Number(row.remaining);
  const [used,setUsed]=useState(String(prior)),[dialog,setDialog]=useState(false);
  const [mealId,setMeal]=useState(''),[chefId,setChef]=useState(''),[servings,setServings]=useState('1');
  const [notes,setNotes]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef(''),locked=useRef(false);
  useEffect(()=>{setUsed(String(prior));request.current='';},[prior]);
  const value=Number(used), delta=round(value-prior);
  const measured=['kg','g','litres','ml'].includes(row.unit);
  const valid=used!==''&&Number.isFinite(value)&&delta>0&&delta<=available&&
    (measured||Number.isInteger(value))&&Math.abs(value*1000-Math.round(value*1000))<0.0001;
  async function confirm(){
    if(locked.current||!valid||!mealId||!chefId||!Number.isSafeInteger(Number(servings))||Number(servings)<1)return;
    locked.current=true;setBusy(true);setError('');
    if(!request.current)request.current=crypto.randomUUID();
    try{
      await save({mealId,chefId,servings:Number(servings),notes,requestId:request.current,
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
      <label>Meal<select value={mealId} onChange={e=>setMeal(e.target.value)}><option value="">Select meal</option>
        {(production?.meals||[]).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Chef responsible<select value={chefId} onChange={e=>setChef(e.target.value)}><option value="">Select chef</option>
        {(production?.chefs||[]).map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
      <label>Servings prepared<input type="number" min="1" step="1" value={servings} onChange={e=>setServings(e.target.value)}/></label>
      <label>Notes<input maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="kp-actions"><button className="primary" disabled={busy||!mealId||!chefId||!Number.isSafeInteger(Number(servings))||Number(servings)<1}
        onClick={confirm}>Confirm usage</button><button disabled={busy} onClick={()=>setDialog(false)}>Cancel</button></div>
    </div></div>}
  </article>;
}

import { useEffect, useState } from 'react';
import './fitmeals-registers.css';

function today() {
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=k=>p.find(x=>x.type===k)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}

// loadIngredients(date) returns the rows from listIngredients.
export function IngredientRegister({loadIngredients,onImport}) {
  const [date,setDate]=useState(today),[query,setQuery]=useState(''),[rows,setRows]=useState([]);
  const [loading,setLoading]=useState(true),[error,setError]=useState('');
  const [importing,setImporting]=useState(false),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    loadIngredients(date).then(data=>{if(active)setRows(data);}).catch(e=>{if(active)setError(e.message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[date,loadIngredients,revision]);
  async function importData(){
    if(!window.confirm('Import the FitMeals ingredient, equipment and inventory lists? Existing balances and prices will be preserved.'))return;
    setImporting(true);setNotice('');setError('');
    try{const counts=await onImport();setNotice('Import complete. '+counts.ingredients+' ingredients, '+counts.supplies+' supplies and '+counts.inventory+' linked inventory rows.');setRevision(v=>v+1);}
    catch(e){setError(e.message);}finally{setImporting(false);}
  }
  const filtered=rows.filter(r=>r.name.toLowerCase().includes(query.toLowerCase()));
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">SUPERVISOR REGISTER</div>
    <h1>Ingredients</h1><p>Monitor kitchen ingredient usage by date.</p></div>
      {onImport&&<button className="primary" disabled={importing} onClick={importData}>{importing?'Importing…':'Import FitMeals CSV lists'}</button>}</div>
    {notice&&<p role="status">{notice}</p>}
    <div className="fm-filters"><label>Usage date<input type="date" value={date} max={today()} onChange={e=>e.target.value&&setDate(e.target.value)}/></label>
      <label>Search ingredients<input value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    {error&&<p role="alert" className="error">{error}</p>}
    {loading?<p>Loading ingredients…</p>:<div className="fm-table-wrap"><table><thead><tr><th>Ingredient</th><th>Source unit</th><th>Used weight</th><th>Used count</th><th>Entries</th></tr></thead>
      <tbody>{filtered.map(r=><tr key={r.id}><td><b>{r.name}</b></td><td>{r.source_unit||'—'}</td>
        <td>{Number(r.used_weight_kg)||0} kg</td><td>{r.used_counts?.map(c=>c.quantity+' '+c.count_unit).join(' / ')||'—'}</td><td>{r.usage_entries}</td></tr>)}</tbody>
    </table>{!filtered.length&&<p>No ingredients found.</p>}</div>}
  </section>;
}

// loadSupplies() returns the rows from listKitchenSupplies.
export function KitchenSupplyRegister({loadSupplies}) {
  const [rows,setRows]=useState([]),[query,setQuery]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    loadSupplies().then(data=>{if(active)setRows(data);}).catch(e=>{if(active)setError(e.message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[loadSupplies]);
  const filtered=rows.filter(r=>(r.name+' '+(r.brand||'')).toLowerCase().includes(query.toLowerCase()));
  return <section className="fm-register content"><div className="page-title"><div><div className="kicker">SUPERVISOR REGISTER</div>
    <h1>Kitchen supplies</h1><p>Equipment, crockery and kitchen supplies.</p></div></div>
    <div className="fm-filters"><label>Search supplies<input value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    {error&&<p role="alert" className="error">{error}</p>}
    {loading?<p>Loading supplies…</p>:<div className="fm-table-wrap"><table><thead><tr><th>Item</th><th>Brand</th><th>Description</th><th>Quantity</th><th>Condition</th></tr></thead>
      <tbody>{filtered.map(r=><tr key={r.id}><td><b>{r.name}</b></td><td>{r.brand||'—'}</td><td>{r.description||'—'}</td>
        <td>{r.quantity_description||'—'}</td><td>{r.item_condition||'—'}</td></tr>)}</tbody></table>{!filtered.length&&<p>No supplies found.</p>}</div>}
  </section>;
}

// The kitchen uses the same ingredient catalogue, without inventory deductions.
export function KitchenIngredients({ingredients,recordUsage}) {
  const [selected,setSelected]=useState(''),[weight,setWeight]=useState(''),[count,setCount]=useState('');
  const [unit,setUnit]=useState('pieces'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault();
    if(!weight&&!count){setMessage('Enter a weight or count.');return;}
    setBusy(true);setMessage('');
    try{await recordUsage(selected,{weightKg:weight||null,count:count||null,countUnit:count?unit:null});
      setWeight('');setCount('');setMessage('Usage recorded.');}
    catch(err){setMessage(err.message);}finally{setBusy(false);}
  }
  return <section className="fm-register"><h2>Kitchen ingredients</h2><p>Record ingredient use directly. This does not deduct supervisor inventory.</p>
    <form className="fm-form" onSubmit={submit}><label>Ingredient<select required value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">Select ingredient</option>{ingredients.map(i=><option key={i.id} value={i.id}>{i.name}{i.source_unit?' · '+i.source_unit:''}</option>)}</select></label>
      <label>Weight (kg)<input type="number" min="0.001" step="0.001" value={weight} onChange={e=>setWeight(e.target.value)}/></label>
      <label>Count<input type="number" min="1" step="1" value={count} onChange={e=>setCount(e.target.value)}/></label>
      <label>Count unit<select value={unit} onChange={e=>setUnit(e.target.value)}>{['pieces','pack','crate','carton','bag','bottle','box'].map(u=><option key={u}>{u}</option>)}</select></label>
      <button className="primary" disabled={busy||!selected}>{busy?'Saving…':'Record usage'}</button><p role="status">{message}</p></form>
  </section>;
}

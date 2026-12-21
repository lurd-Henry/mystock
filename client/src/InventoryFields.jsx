import { useEffect, useState } from 'react';
import api from './api.js';

const defaults=['Farm Produce','Vegetables','Seafoods','Proteins','Oil'];
const locations=['Dry Storage','Walk-in Fridge','Deep Freezer'];
function unique(values) {
  const seen=new Set();
  return values.map(v=>String(v||'').trim()).filter(v=>{
    const key=v.toLowerCase();
    if(!key||seen.has(key))return false;
    seen.add(key);return true;
  });
}
export function CategoryField({value,onChange}) {
  const [categories,setCategories]=useState(defaults);
  const [adding,setAdding]=useState(false);
  useEffect(()=>{
    let active=true;
    let token;
    try{token=JSON.parse(localStorage.getItem('mystock-auth'))?.token;}catch{return;}
    if(token)api('/api/inventory',{token}).then(data=>{
      if(active)setCategories(unique([...defaults,...(data.items||[]).map(i=>i.category)]));
    }).catch(()=>{});
    return()=>{active=false;};
  },[]);
  const options=unique([...categories,value]);
  return <label>Category
    <select required={!adding} value={adding?'__new__':options.find(c=>c.toLowerCase()===String(value||'').trim().toLowerCase())||''}
      onChange={e=>{const next=e.target.value;setAdding(next==='__new__');onChange(next==='__new__'?'':next);}}>
      <option value="">Select category</option>
      {options.map(c=><option key={c} value={c}>{c}</option>)}
      <option value="__new__">+ Add new category</option>
    </select>
    {adding&&<><input required maxLength={100} placeholder="Enter category name" value={value} onChange={e=>onChange(e.target.value)}/>
      <button type="button" onClick={()=>{setAdding(false);onChange('');}}>Cancel new category</button></>}
  </label>;
}
export function StorageField({value,onChange}) {
  const [adding,setAdding]=useState(false);
  const options=unique([...locations,value]);
  return <label>Storage location <small>Optional</small>
    <select value={adding?'__new__':value||''} onChange={e=>{const next=e.target.value;setAdding(next==='__new__');onChange(next==='__new__'?'':next);}}>
      <option value="">Select storage location</option>
      {options.map(l=><option key={l} value={l}>{l}</option>)}
      <option value="__new__">+ Other location</option>
    </select>
    {adding&&<><input maxLength={150} placeholder="Enter storage location" value={value||''} onChange={e=>onChange(e.target.value)}/>
      <button type="button" onClick={()=>{setAdding(false);onChange('');}}>Cancel location</button></>}
  </label>;
}

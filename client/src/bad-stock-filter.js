export function badStockDate(value){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date(value)).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function filterBadStock(rows,from,to,search=''){
  return rows.filter(r=>(!from||badStockDate(r.recorded_at)>=from)&&(!to||badStockDate(r.recorded_at)<=to)&&
    r.item_name.toLowerCase().includes(search.trim().toLowerCase()));
}

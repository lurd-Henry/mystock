import { measurement } from './stock-reconciliation.js';
import { resupplySummary } from './bad-stock-resupply.js';
import { classifyReportRows } from './protein-classification-store.js';

const zone='Africa/Lagos';
export function lagosClock(now=new Date()){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
  return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`};
}
export function shiftDay(date,n){
  const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);
}
export function reportTime(value='22:00'){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw new Error('REPORT_TIME_WAT must use HH:mm.');
  return value;
}
export function periodEnding(date,frequency){
  const day=new Date(date+'T12:00:00Z').getUTCDay();
  if(frequency==='daily')return {start:date,end:date};
  if(frequency==='weekly'&&day===0)return {start:shiftDay(date,-6),end:date};
  if(frequency==='monthly'&&shiftDay(date,1).slice(0,7)!==date.slice(0,7))
    return {start:date.slice(0,7)+'-01',end:date};
  return null;
}
export function duePeriods(nextDate,frequency,now=new Date(),dailyTime='22:00',maxDays=366){
  const clock=lagosClock(now),time=frequency==='daily'?reportTime(dailyTime):'22:00',periods=[];
  let date=nextDate,days=0;
  while(days<maxDays&&(date<clock.date||date===clock.date&&clock.time>=time)){
    const period=periodEnding(date,frequency);if(period)periods.push(period);
    date=shiftDay(date,1);days++;
  }
  return {periods,nextDate:date};
}
export function groupedQuantities(entries){
  const totals=new Map();
  for(const {quantity,unit} of entries){
    if(quantity==null||!unit||!Number.isFinite(Number(quantity)))continue;
    const [u,f]=measurement(unit);totals.set(u,(totals.get(u)||0)+Number(quantity)*f);
  }
  return [...totals].sort(([a],[b])=>a.localeCompare(b)).map(([unit,quantity])=>({unit,quantity:Math.round(quantity*1e6)/1e6}));
}
function quantities(row){
  return [{quantity:row.item_count,unit:row.count_unit},{quantity:row.weight_kg,unit:'kg'},
    {quantity:row.volume_litres,unit:'litres'}].filter(x=>x.quantity!=null&&Number(x.quantity)>0);
}
export function buildOperationalSnapshot(module,data){
  if(module==='supply'||module==='purchase'){
    const rows=data.entries.map(r=>({...r,quantities:quantities(r),...(module==='purchase'?
      {total_price:Math.round(Number(r.unit_price)*Number(r.price_basis==='weight'?r.weight_kg:r.item_count)*100)/100}:{} )}));
    return {rows,summary:{transactions:rows.length,quantities:groupedQuantities(rows.flatMap(r=>r.quantities)),
      ...(module==='purchase'?{expenditure:Math.round(rows.reduce((n,r)=>n+r.total_price,0)*100)/100,
        byItem:sumBy(rows,r=>r.item_name,r=>r.total_price),
        byDestination:sumBy(rows,r=>r.stock_destination==='kitchen_ingredients'?'Kitchen Ingredients':'Main Inventory',r=>r.total_price)}:
        {replacement:groupedQuantities(data.events||[]) }),
      ...(module==='supply'?{bySupplier:sumBy(rows,r=>r.supplier_name||r.vendor_name||'Not recorded',()=>1)}:{})},events:data.events||[]};
  }
  const rows=data.entries.map(r=>{
    const returned=r.supplier_returned_quantity==null?null:Number(r.supplier_returned_quantity);
    return {...r,returned,not_returned:returned==null?null:Math.round((Number(r.quantity)-returned)*1000)/1000,
      ...resupplySummary(r,r.replacement_total)};
  });
  const q=(field,filter=()=>true)=>groupedQuantities(rows.filter(filter).map(r=>({quantity:r[field],unit:r.unit})));
  return {rows,events:data.events||[],summary:{transactions:rows.length,original:q('quantity'),returned:q('returned'),
    notReturned:q('not_returned'),unknownReturn:rows.filter(r=>r.returned==null).length,
    resupplied:q('resupplied_quantity'),outstanding:q('outstanding_quantity'),
    partial:rows.filter(r=>r.resupply_status==='Partially Resupplied').length,
    complete:rows.filter(r=>r.resupply_status==='Fully Resupplied').length,
    awaiting:rows.filter(r=>r.resupply_status==='Awaiting Resupply').length,
    periodReplacement:groupedQuantities(data.events||[])}};
}
function sumBy(rows,key,value){
  const map=new Map();for(const r of rows){const k=key(r)||'Not recorded';map.set(k,(map.get(k)||0)+value(r));}
  return [...map].map(([name,total])=>({name,total:Math.round(total*100)/100}));
}

// All date boundaries are local calendar midnights, including historical resupplies.
export async function loadOperationalData(db,team,module,{start,end}){
  const args=[team,start,end];
  const bounds=column=>`${column} >= ($2::date::timestamp AT TIME ZONE 'Africa/Lagos')
    AND ${column} < (($3::date+1)::timestamp AT TIME ZONE 'Africa/Lagos')`;
  const events=async()=> (await db.query(`SELECT r.id,r.bad_stock_id,b.item_name,r.quantity,r.unit,
    r.created_at AS event_time,'Received' AS event_type,u.full_name AS recorded_by_name
    FROM bad_stock_resupplies r JOIN bad_stock_records b ON b.id=r.bad_stock_id
    LEFT JOIN users u ON u.id=r.recorded_by WHERE r.team_id=$1 AND ${bounds('r.created_at')}
    UNION ALL
    SELECT r.id,r.bad_stock_id,b.item_name,-r.quantity,r.unit,r.reversed_at,'Reversed',u.full_name
    FROM bad_stock_resupplies r JOIN bad_stock_records b ON b.id=r.bad_stock_id
    LEFT JOIN users u ON u.id=r.reversed_by WHERE r.team_id=$1 AND ${bounds('r.reversed_at')}
    ORDER BY event_time,id`,args)).rows;
  if(module==='supply'||module==='purchase'){
    const supply=module==='supply',table=supply?'daily_supplies':'daily_purchases',time=supply?'supplied_at':'purchased_at';
    const entries=(await db.query(`SELECT s.*,COALESCE(si.display_name,${supply?'NULL':'sg.display_name'},ci.item_name,${supply?'NULL':'cg.name'},s.item_name) AS item_name,
      u.full_name AS recorded_by_name,s.${time} AS entry_time
      ${supply?',r.bad_stock_id,r.reversed_at':''} FROM ${table} s LEFT JOIN users u ON u.id=s.recorded_by
      LEFT JOIN inventory_items i ON i.id=s.inventory_item_id LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
      LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
      ${supply?'':'LEFT JOIN ingredient_catalog g ON g.id=s.ingredient_id LEFT JOIN ingredient_catalog cg ON cg.id=g.merged_into_id LEFT JOIN stock_identities sg ON sg.id=g.stock_identity_id'}
      ${supply?'LEFT JOIN bad_stock_resupplies r ON r.daily_supply_id=s.id':''}
      WHERE s.team_id=$1 AND ${bounds('s.'+time)} ORDER BY s.${time},s.id`,args)).rows;
    return {entries:await classifyReportRows(db,team,entries),events:supply?await events():[]};
  }
  if(module!=='bad_stock')throw new Error('Unknown report module.');
  const entries=(await db.query(`SELECT b.*,COALESCE(si.display_name,sg.display_name,ci.item_name,cg.name,b.item_name) AS item_name,
    u.full_name AS recorded_by_name,COALESCE(r.total,0) AS replacement_total
    FROM bad_stock_records b LEFT JOIN users u ON u.id=b.recorded_by
    LEFT JOIN inventory_items i ON b.source_type='inventory' AND i.id=b.source_id
    LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
    LEFT JOIN ingredient_catalog g ON g.id=b.ingredient_id LEFT JOIN ingredient_catalog cg ON cg.id=g.merged_into_id
    LEFT JOIN stock_identities si ON si.id=i.stock_identity_id LEFT JOIN stock_identities sg ON sg.id=g.stock_identity_id
    LEFT JOIN LATERAL (SELECT SUM(quantity) AS total FROM bad_stock_resupplies
      WHERE bad_stock_id=b.id AND created_at < LEAST(NOW(),(($3::date+1)::timestamp AT TIME ZONE 'Africa/Lagos'))
      AND (reversed_at IS NULL OR reversed_at >= LEAST(NOW(),(($3::date+1)::timestamp AT TIME ZONE 'Africa/Lagos')))) r ON TRUE
    WHERE b.team_id=$1 AND ${bounds('b.recorded_at')} ORDER BY b.recorded_at,b.id`,args)).rows;
  return {entries:await classifyReportRows(db,team,entries),events:await events()};
}

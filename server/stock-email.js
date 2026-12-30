import { randomUUID } from 'node:crypto';
import { readKitchenDays } from './kitchen-ledger.js';

export function stockLevel(quantity,threshold) {
  if(quantity==null||quantity===''||!Number.isFinite(Number(quantity)))return 'ok';
  if(Number(quantity)<=0)return 'out';
  return threshold!=null&&Number(threshold)>0&&Number(quantity)<=Number(threshold)?'low':'ok';
}
// Inventory weight and count share an item ID. Pick the most urgent measured
// balance, keeping the selected unit and its own threshold together.
export function consolidateStockLevels(rows) {
  const groups=new Map();
  const rank={out:2,low:1,ok:0};
  for(const row of rows){
    const inventory=/^(weight|count):(.+)$/.exec(row.item_key);
    const kitchen=/^kitchen:(.+):(weight|count)$/.exec(row.item_key);
    const key=inventory?`inventory:${inventory[2]}`:kitchen?`kitchen:${kitchen[1]}`:row.item_key;
    const candidate={...row,item_key:key};
    const group=JSON.stringify([row.team_id,key]);
    const previous=groups.get(group);
    const level=stockLevel(row.quantity,row.threshold);
    const previousLevel=previous?stockLevel(previous.quantity,previous.threshold):null;
    if(!previous||rank[level]>rank[previousLevel]||
      (rank[level]===rank[previousLevel]&&level==='low'&&
        Number(row.quantity)/Number(row.threshold)<Number(previous.quantity)/Number(previous.threshold))){
      groups.set(group,candidate);
    }
  }
  return [...groups.values()];
}
const normalizedName=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const containsName=(a,b)=>!!a&&!!b&&(` ${a} `.includes(` ${b} `)||` ${b} `.includes(` ${a} `));
const unitKey=unit=>{
  const u=String(unit||'').trim().toLowerCase();
  if(['piece','pieces','pcs','pc'].includes(u))return 'pieces';
  return u.replace(/s$/,'');
};
// Kitchen balances represent stock already withdrawn from the store. Only
// suppress a store alert when comparable kitchen stock is still above its limit.
export function kitchenAwareAlerts(rows) {
  const kitchen=rows.filter(r=>r.item_key.startsWith('kitchen:'));
  const ordinary=rows.filter(r=>!r.item_key.startsWith('kitchen:'));
  const assigned=new Map();
  for(const k of kitchen){
    const linked=i=>i.item_key===`inventory:weight:${k.item_key.split(':')[1]}`||i.item_key===`inventory:count:${k.item_key.split(':')[1]}`;
    const candidates=ordinary.filter(i=>i.team_id===k.team_id&&unitKey(k.unit)===unitKey(i.unit)&&
      (linked(i)||containsName(normalizedName(i.name),normalizedName(k.name))));
    candidates.sort((a,b)=>{
      return Number(linked(b))-Number(linked(a))||normalizedName(b.name).length-normalizedName(a.name).length;
    });
    if(candidates.length)assigned.set(k,candidates[0]);
  }
  const result=[];
  for(const item of ordinary){
    const matches=kitchen.filter(k=>assigned.get(k)===item);
    if(!matches.length){result.push(item);continue;}
    const quantity=matches.reduce((sum,k)=>sum+Number(k.quantity||0),0);
    const threshold=matches.reduce((sum,k)=>sum+Number(k.threshold||0),0);
    // Include the store balance, in the same unit, in the total available.
    result.push({...item,quantity:Number(item.quantity||0)+quantity,
      threshold:threshold+(Number(item.quantity)>0?Number(item.threshold||0):0)});
  }
  for(const k of kitchen)if(!assigned.has(k))result.push(k);
  return result;
}
export async function listStockLevels(pool) {
  const date=lagosDate();
  const teams=(await pool.query('SELECT id FROM teams')).rows;
  for(const team of teams)await readKitchenDays(pool,team.id,date,date);
  const rows=(await pool.query(`SELECT i.team_id,'ingredient:'||i.id AS item_key,i.name,i.stock_unit AS unit,
      i.stock_quantity AS quantity,COALESCE(i.low_stock_threshold,(
        SELECT m.new_quantity/2 FROM ingredient_stock_movements m WHERE m.ingredient_id=i.id
          AND m.action IN ('opening','restock') ORDER BY m.created_at DESC LIMIT 1
      )) AS threshold,'Kitchen ingredient' AS category
    FROM ingredient_catalog i WHERE i.archived_at IS NULL AND i.stock_unit IS NOT NULL
    UNION ALL SELECT team_id,'supply:'||id,name,stock_unit,available_quantity,low_stock_threshold,'Kitchen supply'
    FROM kitchen_supply_register WHERE archived_at IS NULL AND available_quantity IS NOT NULL
    UNION ALL SELECT team_id,'weight:'||id,item_name,unit,quantity,minimum_stock,category
    FROM inventory_items WHERE archived_at IS NULL AND unit IS NOT NULL
      AND (quantity>0 OR minimum_stock>0 OR initial_weight>0)
    UNION ALL SELECT team_id,'count:'||id,item_name,count_unit,count_quantity,minimum_count_quantity,category
    FROM inventory_items WHERE archived_at IS NULL AND count_unit IS NOT NULL
      AND (count_quantity>0 OR minimum_count_quantity>0 OR initial_count>0)
    UNION ALL SELECT b.team_id,'kitchen:'||b.item_id||':'||COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END),
      b.item_name,CASE WHEN COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END)='weight' THEN b.weight_unit ELSE b.count_unit END,
      SUM(GREATEST(0,d.opening_portions+d.prepared_portions-d.used_portions)),
      SUM(CASE WHEN b.parent_batch_id IS NOT NULL THEN 0 WHEN COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END)='weight' THEN b.weight ELSE b.item_count END)/4,
      'Kitchen usage' AS category
    FROM kitchen_usage_batches b JOIN LATERAL (
      SELECT d.opening_portions,d.prepared_portions,d.used_portions,d.portion_basis FROM kitchen_usage_days d
      WHERE d.batch_id=b.id AND d.usage_date<=$1::date ORDER BY d.usage_date DESC LIMIT 1
    ) d ON TRUE JOIN inventory_items i ON i.id=b.item_id AND i.archived_at IS NULL
    GROUP BY b.team_id,b.item_id,b.item_name,b.weight_unit,b.count_unit,
      COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END)`,[date])).rows;
  // Keep separate measurements until kitchen matching has been evaluated.
  const inventoryRows=rows.filter(r=>/^(weight|count):/.test(r.item_key));
  const otherRows=rows.filter(r=>!/^(weight|count):/.test(r.item_key));
  const combined=kitchenAwareAlerts([...inventoryRows.map(r=>({...r,item_key:'inventory:'+r.item_key})),...otherRows]);
  return consolidateStockLevels(combined.map(r=>({...r,item_key:r.item_key.replace(/^inventory:(weight|count):/,'$1:')})));
}
export function restockItems(items,team) {
  return items.filter(i=>i.team_id===team&&stockLevel(i.quantity,i.threshold)!=='ok')
    .map(i=>({...i,urgency:stockLevel(i.quantity,i.threshold)==='out'?'Critical':
      Number(i.quantity)<=Number(i.threshold)/2?'High':'Medium'}))
    .sort((a,b)=>['Critical','High','Medium'].indexOf(a.urgency)-['Critical','High','Medium'].indexOf(b.urgency)
      ||a.name.localeCompare(b.name));
}
function lagosDate(date=new Date()) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function sixHourWindow(date=new Date()) {
  const intervalMs=6*60*60*1000;
  return new Date(Math.floor(date.getTime()/intervalMs)*intervalMs);
}
function lagosTime(date) {
  return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
}
// One reminder per restaurant in each six-hour UTC cron window, sent to active supervisors.
export async function queueDailyStockEmails(pool,baseUrl,runAt=new Date()) {
  const reportDate=lagosDate(runAt),periodStart=sixHourWindow(runAt);
  const items=await listStockLevels(pool);
  const teamIds=[...new Set(items.filter(i=>stockLevel(i.quantity,i.threshold)!=='ok').map(i=>i.team_id))];
  let queued=0;
  for(const teamId of teamIds){
    const alerts=restockItems(items,teamId);
    if(!alerts.length)continue;
    const recipients=(await pool.query(`SELECT email FROM users WHERE team_id=$1 AND role='inventory_supervisor' AND is_active=TRUE`,[teamId])).rows;
    if(!recipients.length)continue;
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      const run=await db.query(`INSERT INTO stock_email_daily_runs(team_id,report_date,period_start) VALUES($1,$2::date,$3)
        ON CONFLICT(team_id,period_start) DO NOTHING RETURNING team_id`,[teamId,reportDate,periodStart]);
      if(!run.rowCount){await db.query('COMMIT');continue;}
      const subject=`Stock reminder - ${alerts.length} item${alerts.length===1?'':'s'} need attention`;
      const body=[`MyStock stock check for ${reportDate} at ${lagosTime(runAt)} WAT. Reminders are sent every six hours while stock needs attention.`,
        `${alerts.filter(i=>Number(i.quantity)<=0).length} out of stock · ${alerts.filter(i=>Number(i.quantity)>0).length} low on stock`,
        '',...alerts.map(i=>`${i.urgency} · ${Number(i.quantity)<=0?'OUT OF STOCK':'LOW STOCK'} · ${i.name} · ${i.category||'Uncategorized'} · ${i.quantity} ${i.unit||''} (threshold ${i.threshold??'not set'} ${i.unit||''})`),
        '',`View inventory: ${baseUrl.replace(/\/$/,'')}/inventory`].join('\n');
      for(const recipient of recipients){
        await db.query(`INSERT INTO stock_email_outbox(team_id,recipient,subject,body) VALUES($1,$2,$3,$4)`,[teamId,recipient.email,subject,body]);
        queued++;
      }
      await db.query('COMMIT');
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  }
  return queued;
}
// Run periodically. A replenishment observed on a later run resets the alert state.
export async function queueStockEmails(pool,baseUrl) {
  const items=await listStockLevels(pool);
  for(const item of items){
    const level=stockLevel(item.quantity,item.threshold),db=await pool.connect();
    try{
      await db.query('BEGIN');
      await db.query(`INSERT INTO stock_email_states(team_id,item_key,level) VALUES($1,$2,'ok')
        ON CONFLICT DO NOTHING`,[item.team_id,item.item_key]);
      const previous=(await db.query(`SELECT level FROM stock_email_states
        WHERE team_id=$1 AND item_key=$2 FOR UPDATE`,[item.team_id,item.item_key])).rows[0].level;
      if(level!==previous){
        await db.query('UPDATE stock_email_states SET level=$3 WHERE team_id=$1 AND item_key=$2',[item.team_id,item.item_key,level]);
        if(level!=='ok'){
          const recipients=(await db.query(`SELECT email FROM users WHERE team_id=$1 AND role='inventory_supervisor' AND is_active=TRUE`,[item.team_id])).rows;
          const subject=(level==='out'?'Out of Stock':'Low Stock Alert')+' - '+item.name;
          const body=[item.name+' is '+(level==='out'?'out of stock':'running low')+'.',
            'Category: '+(item.category||'Uncategorized'),'Current: '+item.quantity+' '+item.unit,
            'Threshold: '+(item.threshold??'Not set')+' '+item.unit,
            'Date: '+new Date().toISOString(),'Stock alerts: '+baseUrl.replace(/\/$/,'')+'/inventory'].join('\n');
          for(const recipient of recipients)await db.query(`INSERT INTO stock_email_outbox(id,team_id,recipient,subject,body)
            VALUES($1,$2,$3,$4,$5)`,[randomUUID(),item.team_id,recipient.email,subject,body]);
        }
      }
      await db.query('COMMIT');
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  }
}
// The provider callback receives the stable message ID for delivery deduplication.
export async function deliverStockEmails(pool,send) {
  const ids=(await pool.query("SELECT id FROM stock_email_outbox WHERE status<>'sent' AND attempts<5 ORDER BY created_at LIMIT 100")).rows;
  let delivered=0,failed=0;
  for(const {id} of ids){
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      const message=(await db.query(`SELECT * FROM stock_email_outbox
        WHERE id=$1 AND status<>'sent' AND attempts<5 FOR UPDATE SKIP LOCKED`,[id])).rows[0];
      if(!message){await db.query('COMMIT');continue;}
      let status='sent';
      try{await send(message);}catch{status='failed';failed++;}
      await db.query(`UPDATE stock_email_outbox SET status=$2,attempts=attempts+1,
        delivered_at=CASE WHEN $2='sent' THEN NOW() ELSE NULL END WHERE id=$1`,[id,status]);
      await db.query('COMMIT');
      if(status==='sent')delivered++;
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  }
  return {delivered,failed};
}

import { randomUUID } from 'node:crypto';

export function stockLevel(quantity,threshold) {
  if(Number(quantity)<=0)return 'out';
  return threshold!=null&&Number(threshold)>0&&Number(quantity)<=Number(threshold)?'low':'ok';
}
export async function listStockLevels(pool) {
  return (await pool.query(`SELECT team_id,'ingredient:'||id AS item_key,name,stock_unit AS unit,
      stock_quantity AS quantity,low_stock_threshold AS threshold,'Ingredient' AS category
    FROM ingredient_catalog WHERE archived_at IS NULL AND stock_unit IS NOT NULL
    UNION ALL SELECT team_id,'supply:'||id,name,stock_unit,available_quantity,low_stock_threshold,'Kitchen supply'
    FROM kitchen_supply_register WHERE archived_at IS NULL AND available_quantity IS NOT NULL
    UNION ALL SELECT team_id,'weight:'||id,item_name,unit,quantity,minimum_stock,category
    FROM inventory_items WHERE archived_at IS NULL AND unit IS NOT NULL
    UNION ALL SELECT team_id,'count:'||id,item_name,count_unit,count_quantity,minimum_count_quantity,category
    FROM inventory_items WHERE archived_at IS NULL AND count_unit IS NOT NULL
      AND (count_quantity>0 OR minimum_count_quantity>0 OR initial_count IS NOT NULL)`)).rows;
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
// One daily digest per restaurant and Lagos calendar date, sent to each active supervisor.
export async function queueDailyStockEmails(pool,baseUrl,reportDate=lagosDate()) {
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
      const run=await db.query(`INSERT INTO stock_email_daily_runs(team_id,report_date) VALUES($1,$2::date)
        ON CONFLICT(team_id,report_date) DO NOTHING RETURNING team_id`,[teamId,reportDate]);
      if(!run.rowCount){await db.query('COMMIT');continue;}
      const subject=`Daily stock alert - ${alerts.length} item${alerts.length===1?'':'s'} need attention`;
      const body=[`MyStock daily stock check for ${reportDate} (West Africa Time).`,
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

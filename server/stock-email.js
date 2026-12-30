import { randomUUID } from 'node:crypto';
import { listReconciledStock, stockLevel } from './stock-reconciliation.js';
import { proteinSummariesForAlerts, proteinTotals } from './protein-classification.js';
export { stockLevel } from './stock-reconciliation.js';
export const listStockLevels=listReconciledStock;
export async function stockEmailRecipients(db,team){
  return (await db.query("SELECT email FROM users WHERE team_id=$1 AND role='inventory_supervisor' AND is_active=TRUE",[team])).rows;
}

export function restockItems(items,team){
  return items.filter(i=>i.team_id===team&&(i.report?!!i.report.label:stockLevel(i.quantity,i.threshold)!=='ok'))
    .map(i=>({...i,urgency:i.quantity<=0?'Critical':i.report?.main.status==='Out of Stock'||i.report?.kitchen.status==='Out of Stock'||i.quantity<=i.threshold/2?'High':'Medium'}))
    .sort((a,b)=>['Critical','High','Medium'].indexOf(a.urgency)-['Critical','High','Medium'].indexOf(b.urgency)||a.name.localeCompare(b.name));
}

// One transaction per team serializes state transitions and queues one report.
// A repeated check with the same statuses does not enqueue another message.
export async function queueStockEmails(pool,baseUrl,{loadStock=listReconciledStock,force=false}={}){
  const teams=(await pool.query('SELECT id FROM teams')).rows;
  let queued=0;
  for(const {id:team} of teams){
    await loadStock(pool,team); // materialize today's kitchen carry forward
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      await db.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE',[team]);
      // Use this connection so the team lock and state updates share a transaction.
      const items=await loadStock(db,team,{materialize:false});
      const states=(await db.query('SELECT item_key,level FROM stock_email_states WHERE team_id=$1',[team])).rows;
      const previous=new Map(states.map(s=>[s.item_key,s.level]));
      let changed=false;
      const present=new Set();
      for(const item of items){
        present.add(item.item_key);
        const level=item.report?(item.report.label?item.report.state:'ok'):stockLevel(item.quantity,item.threshold),old=previous.get(item.item_key)||'ok';
        if(level!==old){
          if(level!=='ok')changed=true;
          await db.query(`INSERT INTO stock_email_states(team_id,item_key,level) VALUES($1,$2,$3)
            ON CONFLICT(team_id,item_key) DO UPDATE SET level=EXCLUDED.level`,[team,item.item_key,level]);
          await db.query(`INSERT INTO stock_reconciliation_events(team_id,item_key,item_name,level)
            VALUES($1,$2,$3,$4)`,[team,item.item_key,item.name,level==='ok'?'resolved':stockLevel(item.quantity,item.threshold)==='out'?'out':'low']);
        }
      }
      for(const [key,level] of previous)if(key.startsWith('group:')&&!present.has(key)&&level!=='ok'){
        await db.query("UPDATE stock_email_states SET level='ok' WHERE team_id=$1 AND item_key=$2",[team,key]);
        // Removed groups are reset without claiming a physical restock occurred.
      }
      const alerts=restockItems(items,team);
      if((changed&&alerts.length)||(force&&alerts.length)){
        const recipients=await stockEmailRecipients(db,team);
        const subject=`MyStock stock report · ${alerts.length} item${alerts.length===1?'':'s'} need attention`;
        const body=['MyStock consolidated stock report',...alerts.map(i=>
          i.report?`${i.report.label} · ${i.name} · Main Inventory ${i.report.main.quantity} ${i.unit} (${i.report.main.status}) · Kitchen Storage ${i.report.kitchen.quantity} ${i.unit} (${i.report.kitchen.status}) · Total ${i.quantity} ${i.unit} (${i.report.total.status})`:
          `${i.quantity<=0?'OUT OF STOCK':'LOW STOCK'} · ${i.name} · ${i.quantity} ${i.unit} · Threshold ${i.threshold??'not set'}`),
          ...proteinSummariesForAlerts(alerts).flatMap(s=>[
            s.category+' category | '+s.status+' | '+proteinTotals(s),
            ...s.products.map(p=>'  '+p.name+' | '+p.measures.map(m=>m.quantity+' '+m.unit+' ('+
              (m.status==='out'?'Out of Stock':m.status==='low'?'Low Stock':'In Stock')+')').join(' / '))]),
          `View inventory: ${baseUrl.replace(/\/$/,'')}/inventory`].join('\n');
        for(const recipient of recipients){
          await db.query(`INSERT INTO stock_email_outbox(id,team_id,recipient,subject,body,report_items,notification_kind)
            VALUES($1,$2,$3,$4,$5,$6::jsonb,'digest')`,[randomUUID(),team,recipient.email,subject,body,JSON.stringify(alerts)]);
          queued++;
        }
      }
      await db.query('COMMIT');
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  }
  return queued;
}
// Compatibility entry point uses the same transition policy.
export const queueDailyStockEmails=queueStockEmails;

export async function deliverStockEmails(pool,send){
  const ids=(await pool.query("SELECT id FROM stock_email_outbox WHERE notification_kind='digest' AND status<>'sent' AND attempts<5 ORDER BY created_at LIMIT 100")).rows;
  let delivered=0,failed=0;
  for(const {id} of ids){
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      const message=(await db.query(`SELECT * FROM stock_email_outbox WHERE id=$1 AND notification_kind='digest'
        AND status<>'sent' AND attempts<5 FOR UPDATE SKIP LOCKED`,[id])).rows[0];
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

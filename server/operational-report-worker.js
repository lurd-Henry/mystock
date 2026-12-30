import { randomUUID } from 'node:crypto';
import { duePeriods, lagosClock, loadOperationalData, buildOperationalSnapshot } from './operational-reports.js';
import { stockEmailRecipients } from './stock-email.js';
import { adminRecipients } from './admin-inventory-reports.js';

const frequencies=['daily','weekly','monthly'],modules=['supply','purchase','bad_stock'];
export async function queueOperationalReports(pool,{now=new Date(),dailyTime='22:00',load=loadOperationalData}={}){
  const teams=(await pool.query('SELECT id FROM teams')).rows;
  let queued=0;
  for(const {id:team} of teams)for(const frequency of frequencies){
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      await db.query(`INSERT INTO operational_report_schedule(team_id,frequency,next_date) VALUES($1,$2,$3::date)
        ON CONFLICT DO NOTHING`,[team,frequency,lagosClock(now).date]);
      const cursor=(await db.query(`SELECT to_char(next_date,'YYYY-MM-DD') AS next_date FROM operational_report_schedule
        WHERE team_id=$1 AND frequency=$2 FOR UPDATE`,[team,frequency])).rows[0];
      const {periods,nextDate}=duePeriods(cursor.next_date,frequency,now,dailyTime);
      const recipients=periods.length?[...new Set((await stockEmailRecipients(db,team)).map(r=>r.email))]:[];
      for(const period of periods)for(const module of modules){
        const snapshot=buildOperationalSnapshot(module,await load(db,team,module,period));
        const run=(await db.query(`INSERT INTO operational_report_runs(id,team_id,frequency,module,period_start,period_end,snapshot,status)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT DO NOTHING RETURNING id`,
          [randomUUID(),team,frequency,module,period.start,period.end,JSON.stringify(snapshot),recipients.length?'queued':'no_recipients'])).rows[0];
        if(!run)continue;
        for(const email of recipients)await db.query(`INSERT INTO operational_report_deliveries(id,run_id,recipient)
          VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[randomUUID(),run.id,email]);
        queued++;
      }
      if(nextDate!==cursor.next_date)await db.query(`UPDATE operational_report_schedule SET next_date=$3::date
        WHERE team_id=$1 AND frequency=$2`,[team,frequency,nextDate]);
      await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
  return queued;
}
// Only an explicit SMTP rejection is safe to retry. Lost responses and crashes
// after claiming a message require reconciliation before any resend.
export function deliveryOutcome(error,attempts){
  const code=Number(error?.responseCode);
  if(code>=400&&code<500)return attempts<5?'pending':'failed';
  if(code>=500&&code<600)return 'failed';
  return 'uncertain';
}
async function refreshRun(pool,run){
  await pool.query(`UPDATE operational_report_runs r SET status=CASE
    WHEN EXISTS(SELECT 1 FROM operational_report_deliveries d WHERE d.run_id=r.id AND d.status IN ('failed','uncertain')) THEN 'attention'
    WHEN EXISTS(SELECT 1 FROM operational_report_deliveries d WHERE d.run_id=r.id AND d.status IN ('pending','sending')) THEN 'queued'
    ELSE 'complete' END WHERE r.id=$1`,[run]);
}
export async function deliverOperationalReports(pool,send,{max=100}={}){
  const stale=(await pool.query(`UPDATE operational_report_deliveries SET status='uncertain'
    WHERE status='sending' AND attempted_at < NOW()-INTERVAL '30 minutes' RETURNING run_id`)).rows;
  for(const r of stale)await refreshRun(pool,r.run_id);
  // Recover run summaries if a previous process stopped after recording delivery.
  await pool.query(`UPDATE operational_report_runs r SET status=CASE
    WHEN EXISTS(SELECT 1 FROM operational_report_deliveries d WHERE d.run_id=r.id AND d.status IN ('failed','uncertain')) THEN 'attention'
    WHEN EXISTS(SELECT 1 FROM operational_report_deliveries d WHERE d.run_id=r.id AND d.status IN ('pending','sending')) THEN 'queued'
    ELSE 'complete' END WHERE r.status IN ('queued','attention')`);
  const counts={sent:0,pending:0,failed:0,uncertain:0};
  for(let i=0;i<max;i++){
    const d=(await pool.query(`UPDATE operational_report_deliveries SET status='sending',attempts=attempts+1,attempted_at=NOW()
      WHERE id=(SELECT id FROM operational_report_deliveries WHERE status='pending' AND attempts<5
        AND (attempted_at IS NULL OR attempted_at < NOW()-INTERVAL '15 minutes')
        ORDER BY attempted_at NULLS FIRST,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`)).rows[0];
    if(!d)break;
    const run=(await pool.query('SELECT *,to_char(period_start,\'YYYY-MM-DD\') AS start,to_char(period_end,\'YYYY-MM-DD\') AS finish FROM operational_report_runs WHERE id=$1',[d.run_id])).rows[0];
    const authorized=(await (run.module==='admin_inventory'?adminRecipients(pool,run.team_id):stockEmailRecipients(pool,run.team_id))).some(r=>r.email===d.recipient);
    let status='failed',reference=null;
    if(authorized){
      try{
        const result=await send({...run,recipient:d.recipient,delivery_id:d.id});
        status='sent';reference=result?.messageId||null;
      }catch(e){status=deliveryOutcome(e,d.attempts);}
    }
    // If this update fails after sending, the durable 'sending' claim remains.
    await pool.query(`UPDATE operational_report_deliveries SET status=$2,provider_reference=$3,
      sent_at=CASE WHEN $2='sent' THEN NOW() ELSE NULL END WHERE id=$1 AND status='sending'`,[d.id,status,reference]);
    counts[status]++;await refreshRun(pool,d.run_id);
  }
  return counts;
}

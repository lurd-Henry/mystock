import { randomUUID } from 'node:crypto';
import express from 'express';
import { lagosClock, reportTime, duePeriods, loadOperationalData, buildOperationalSnapshot } from './operational-reports.js';
import { listReconciledStock } from './stock-reconciliation.js';
import { restockItems } from './stock-email.js';
import { readKitchenDays } from './kitchen-ledger.js';

export async function adminRecipients(db,team){
  return (await db.query("SELECT email FROM users WHERE team_id=$1 AND role='admin' AND is_active=TRUE",[team])).rows;
}
export async function adminSnapshot(db,team,period){
  const [supply,purchase,bad_stock,stock]=await Promise.all([
    ...['supply','purchase','bad_stock'].map(async m=>buildOperationalSnapshot(m,await loadOperationalData(db,team,m,period))),
    listReconciledStock(db,team,{materialize:false})
  ]);
  return {supply,purchase,bad_stock,stock:restockItems(stock,team),generated_at:new Date().toISOString()};
}
async function enqueue(db,team,frequency,period){
  const snapshot=await adminSnapshot(db,team,period);
  const recipients=await adminRecipients(db,team);
  const run=(await db.query(`INSERT INTO operational_report_runs(id,team_id,frequency,module,period_start,period_end,snapshot,status)
    VALUES($1,$2,$3,'admin_inventory',$4,$5,$6::jsonb,$7) ON CONFLICT DO NOTHING RETURNING id`,
    [randomUUID(),team,frequency,period.start,period.end,JSON.stringify(snapshot),recipients.length?'queued':'no_recipients'])).rows[0];
  if(run)for(const {email} of recipients)await db.query(`INSERT INTO operational_report_deliveries(id,run_id,recipient)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[randomUUID(),run.id,email]);
  return !!run;
}
export async function queueAdminReports(pool,now=new Date()){
  const teams=(await pool.query('SELECT id FROM teams')).rows;
  let queued=0;
  for(const {id:team} of teams){
    // Materialize current kitchen carry-forward before taking the report snapshot.
    const today=lagosClock(now).date;
    await readKitchenDays(pool,team,today,today);
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      await db.query(`INSERT INTO admin_report_settings(team_id,next_date) VALUES($1,$2::date) ON CONFLICT DO NOTHING`,[team,lagosClock(now).date]);
      const s=(await db.query(`SELECT enabled,to_char(delivery_time,'HH24:MI') AS delivery_time,
        to_char(next_date,'YYYY-MM-DD') AS next_date FROM admin_report_settings WHERE team_id=$1 FOR UPDATE`,[team])).rows[0];
      if(s.enabled){
        const {periods,nextDate}=duePeriods(s.next_date,'daily',now,s.delivery_time);
        for(const period of periods)if(await enqueue(db,team,'daily',period))queued++;
        await db.query('UPDATE admin_report_settings SET next_date=$2::date WHERE team_id=$1',[team,nextDate]);
      }
      await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
  return queued;
}
export function createAdminReportRouter({pool,authenticate,allow}){
  const router=express.Router();
  router.use(authenticate,allow('admin'));
  router.get('/settings',async(req,res)=>{
    const team=req.user.teamId;
    try{
      await pool.query('INSERT INTO admin_report_settings(team_id) VALUES($1) ON CONFLICT DO NOTHING',[team]);
      const settings=(await pool.query(`SELECT enabled,to_char(delivery_time,'HH24:MI') AS delivery_time
        FROM admin_report_settings WHERE team_id=$1`,[team])).rows[0];
      res.json({...settings,recipients:(await adminRecipients(pool,team)).map(r=>r.email)});
    }catch(e){res.status(500).json({message:'Could not load report settings.'});}
  });
  router.patch('/settings',async(req,res)=>{
    let time;
    try{time=reportTime(req.body.delivery_time);if(typeof req.body.enabled!=='boolean')throw new Error();}
    catch{ return res.status(400).json({message:'Choose a valid reporting time and enabled setting.'});}
    try{
      await pool.query(`INSERT INTO admin_report_settings(team_id,enabled,delivery_time,next_date) VALUES($1,$2,$3,(NOW() AT TIME ZONE 'Africa/Lagos')::date)
        ON CONFLICT(team_id) DO UPDATE SET enabled=EXCLUDED.enabled,delivery_time=EXCLUDED.delivery_time,
        next_date=CASE WHEN NOT admin_report_settings.enabled AND EXCLUDED.enabled THEN EXCLUDED.next_date ELSE admin_report_settings.next_date END`,
        [req.user.teamId,req.body.enabled,time]);
      res.json({ok:true});
    }catch{res.status(500).json({message:'Could not save report settings.'});}
  });
  router.post('/test',async(req,res)=>{
    const date=lagosClock().date;
    try{await readKitchenDays(pool,req.user.teamId,date,date);}
    catch{return res.status(500).json({message:'Could not prepare the report.'});}
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      const queued=await enqueue(db,req.user.teamId,'manual',{start:date,end:date});
      await db.query('COMMIT');res.json({queued});
    }catch{await db.query('ROLLBACK');res.status(500).json({message:'Could not queue the report.'});}
    finally{db.release();}
  });
  return router;
}

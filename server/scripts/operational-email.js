import pool from '../config/db.js';
import { gmailService } from '../gmail-service.js';
import { queueOperationalReports, deliverOperationalReports } from '../operational-report-worker.js';
import { operationalEmail } from '../operational-email-template.js';
import { reportTime } from '../operational-reports.js';
import { queueAdminReports } from '../admin-inventory-reports.js';
import { adminInventoryEmail } from '../admin-inventory-email.js';

try{
  const dailyTime=reportTime(process.env.REPORT_TIME_WAT||'22:00');
  const mail=gmailService();
  const queued=await queueOperationalReports(pool,{dailyTime});
  const adminQueued=await queueAdminReports(pool);
  const result=await deliverOperationalReports(pool,run=>{
    const period={start:run.start,end:run.finish};
    const report=run.module==='admin_inventory'?adminInventoryEmail(period,run.snapshot):operationalEmail(run.frequency,run.module,period,run.snapshot);
    return mail.send({to:run.recipient,subject:report.subject,text:report.text,html:report.html,
      messageId:`<operational-${run.delivery_id}@mystock>`});
  });
  console.log('Operational reports:',JSON.stringify({queued,adminQueued,...result}));
  if(result.uncertain||result.failed)process.exitCode=1;
}catch(e){console.error('Operational reporting failed:',e.message);process.exitCode=1;}
finally{await pool.end();}

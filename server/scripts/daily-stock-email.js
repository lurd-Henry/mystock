import pool from '../config/db.js';
import { gmailService } from '../gmail-service.js';
import { queueStockEmails, deliverStockEmails } from '../stock-email.js';
import { restockHtml, restockXlsx } from '../restock-report.js';

const GMAIL_USER=process.env.GMAIL_USER||'hackandtech2021@gmail.com';
const { GMAIL_APP_PASSWORD, APP_URL }=process.env;
try {
  if(!GMAIL_APP_PASSWORD||!APP_URL)
    throw new Error('Set GMAIL_APP_PASSWORD and APP_URL before running daily stock mail.');
  const mailer=gmailService();
  const queued=await queueStockEmails(pool,APP_URL,{force:process.env.SEND_CURRENT_STOCK_REPORT==='true'});
  const delivery=await deliverStockEmails(pool,async message=>{
    const generated=new Date();
    const items=message.report_items;
    const attachment=restockXlsx(items);
    try {
      await mailer.send({from:`MyStock <${GMAIL_USER}>`,to:message.recipient,subject:message.subject,text:message.body,
        html:restockHtml(items),messageId:`<${message.id}@mystock>`,attachments:[{filename:'list-of-items-for-restock-'+generated.toISOString().slice(0,10)+'.xlsx',content:attachment,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]});
    } catch (error) {
      console.error('Gmail delivery failed:', error.code || 'unknown', 'SMTP status:', error.responseCode || 'unavailable');
      throw error;
    }
  });
  if(delivery.failed)throw new Error(`${delivery.failed} email${delivery.failed===1?'':'s'} could not be sent; they remain queued for retry.`);
  console.log(`Daily stock digest run complete; ${queued} supervisor message${queued===1?'':'s'} queued, ${delivery.delivered} delivered.`);
}catch(error){console.error('Daily stock email failed:',error.message);process.exitCode=1;}
finally{await pool.end();}

import pool from '../config/db.js';
import nodemailer from 'nodemailer';
import { queueStockEmails, queueDailyStockEmails, deliverStockEmails, listStockLevels, restockItems } from '../stock-email.js';
import { restockHtml, restockXlsx } from '../restock-report.js';

const GMAIL_USER=process.env.GMAIL_USER||'hackandtech2021@gmail.com';
const { GMAIL_APP_PASSWORD, APP_URL }=process.env;
try {
  if(!GMAIL_APP_PASSWORD||!APP_URL)
    throw new Error('Set GMAIL_APP_PASSWORD and APP_URL before running daily stock mail.');
  const mailer=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user:GMAIL_USER,pass:GMAIL_APP_PASSWORD.replace(/\s/g,'')}});
  await queueStockEmails(pool,APP_URL);
  const queued=await queueDailyStockEmails(pool,APP_URL);
  const levels=await listStockLevels(pool);
  const delivery=await deliverStockEmails(pool,async message=>{
    const generated=new Date();
    const items=restockItems(levels,message.team_id);
    const attachment=restockXlsx(items);
    try {
      await mailer.sendMail({from:`MyStock <${GMAIL_USER}>`,to:message.recipient,subject:message.subject,text:message.body,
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

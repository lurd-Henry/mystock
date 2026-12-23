import pool from '../config/db.js';
import { queueStockEmails, deliverStockEmails, listStockLevels, restockItems } from '../stock-email.js';
import { restockPdf } from '../restock-pdf.js';

const { STOCK_EMAIL_PROVIDER, RESEND_API_KEY, STOCK_EMAIL_FROM, APP_URL }=process.env;
try {
  if(STOCK_EMAIL_PROVIDER!=='resend'||!RESEND_API_KEY||!STOCK_EMAIL_FROM||!APP_URL)
    throw new Error('Set the stock email provider, sender, API key and app URL.');
  await queueStockEmails(pool,APP_URL);
  const levels=await listStockLevels(pool);
  await deliverStockEmails(pool,async message=>{
    const generated=new Date();
    const attachment=restockPdf(restockItems(levels,message.team_id),generated);
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{
        Authorization:'Bearer '+RESEND_API_KEY,
        'Content-Type':'application/json','Idempotency-Key':message.id
      },
      body:JSON.stringify({from:STOCK_EMAIL_FROM,to:[message.recipient],subject:message.subject,text:message.body,
        attachments:[{filename:'list-of-items-for-restock-'+generated.toISOString().slice(0,10)+'.pdf',content:attachment.toString('base64')}]}),
      signal:AbortSignal.timeout(15000)
    });
    if(!response.ok)throw new Error('Email delivery failed.');
  });
}catch(error){console.error(error.message);process.exitCode=1;}
finally{await pool.end();}

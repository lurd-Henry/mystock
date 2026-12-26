import pool from '../config/db.js';
import nodemailer from 'nodemailer';
import {
  queueDailyStockEmails,
  deliverStockEmails,
  listStockLevels,
  restockItems
} from '../stock-email.js';
import { restockPdf } from '../restock-pdf.js';

const {
  GMAIL_USER,
  GMAIL_APP_PASSWORD,
  APP_URL
} = process.env;

try {
  console.log('Testing database connection...');

await pool.query('SELECT 1');

console.log('Database connection successful');
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD || !APP_URL) {
    throw new Error('Missing email configuration');
  }

  const mailer = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD.replace(/\s/g, '')
    }
  });

  const queued = await queueDailyStockEmails(pool, APP_URL);
  const levels = await listStockLevels(pool);

  const delivery = await deliverStockEmails(
    pool,
    async message => {
      const now = new Date();

      await mailer.sendMail({
        from: `MyStock <${GMAIL_USER}>`,
        to: message.recipient,
        subject: message.subject,
        text: message.body,
        messageId: `<${message.id}@mystock>`,
        attachments: [{
          filename: 'stock-restock-report.pdf',
          content: restockPdf(
            restockItems(levels, message.team_id),
            now
          ),
          contentType: 'application/pdf'
        }]
      });
    }
  );

  console.log({
    queued,
    delivered: delivery.delivered,
    failed: delivery.failed
  });

  if (delivery.failed) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error('Stock email failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

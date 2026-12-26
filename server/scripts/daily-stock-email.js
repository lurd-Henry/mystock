import pool from '../config/db.js';
import nodemailer from 'nodemailer';
import { restockPdf } from '../restock-pdf.js';

import {
  queueDailyStockEmails,
  deliverStockEmails,
  listStockLevels,
  restockItems
} from '../stock-email.js';

import {
  buildStockEmail,
  buildStockExcel
} from '../stock-report-format.js';

const {
  GMAIL_USER,
  GMAIL_APP_PASSWORD,
  APP_URL
} = process.env;

try {
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD || !APP_URL) {
    throw new Error('Missing email configuration');
  }

  console.log('Testing database connection...');

  await pool.query('SELECT 1');

  console.log('Database connection successful');

  const mailer = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD.replace(/\s/g, '')
    }
  });

  // Queue the six-hour reports
  const queued = await queueDailyStockEmails(
    pool,
    APP_URL
  );

  // Fetch current inventory
  const levels = await listStockLevels(pool);

  // Deliver each supervisor's report
  const delivery = await deliverStockEmails(
    pool,
    async message => {
      const date = new Date();

      // Only include this restaurant's inventory
      const items = restockItems(
        levels,
        message.team_id
      );

      // Generate HTML email
      const html = buildStockEmail(
        items,
        APP_URL,
        date
      );

      // Generate downloadable Excel attachment
      const excel = await buildStockExcel(
        items,
        date
      );

      const reportDate = date
        .toISOString()
        .slice(0, 10);

      await mailer.sendMail({
        from: `MyStock <${GMAIL_USER}>`,

        to: message.recipient,

        subject: message.subject,

        text: message.body,

        html,

        messageId: `<${message.id}@mystock>`,

        attachments: [
          {
  filename: `MyStock-Report-${reportDate}.pdf`,
  content: restockPdf(items, date),
  contentType: 'application/pdf'
}
          {
            filename: `MyStock-Report-${reportDate}.xlsx`,

            content: excel,

            contentType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          }
        ]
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
  console.error(
    'Stock email failed:',
    error.message
  );

  process.exitCode = 1;

} finally {
  await pool.end();
}

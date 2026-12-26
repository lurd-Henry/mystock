export async function deliverStockEmails(pool, send) {
  const ids = (await pool.query(`
    SELECT id FROM stock_email_outbox
    WHERE status <> 'sent' AND attempts < 5
    ORDER BY created_at
    LIMIT 100
  `)).rows;

  let delivered = 0;
  let failed = 0;

  for (const { id } of ids) {
    const db = await pool.connect();
    let connectionError;

    const onError = error => {
      connectionError = error;
    };

    db.on('error', onError);

    try {
      await db.query('BEGIN');

      const message = (await db.query(`
        SELECT * FROM stock_email_outbox
        WHERE id = $1
          AND status <> 'sent'
          AND attempts < 5
        FOR UPDATE SKIP LOCKED
      `, [id])).rows[0];

      if (!message) {
        await db.query('COMMIT');
        continue;
      }

      let status = 'sent';

      try {
        await send(message);
      } catch (error) {
        console.error('Email delivery failed', {
          code: error.code ?? 'UNKNOWN',
          responseCode: error.responseCode ?? null
        });

        status = 'failed';
      }

      if (connectionError) throw connectionError;

      await db.query(`
        UPDATE stock_email_outbox
        SET status = $2,
            attempts = attempts + 1,
            delivered_at = CASE
              WHEN $2 = 'sent' THEN NOW()
              ELSE NULL
            END
        WHERE id = $1
      `, [id, status]);

      await db.query('COMMIT');

      if (status === 'sent') delivered++;
      else failed++;

    } catch (error) {
      connectionError = error;

      try {
        await db.query('ROLLBACK');
      } catch {
        // The connection may already be closed.
      }

      throw error;

    } finally {
      db.release(connectionError);
      db.removeListener('error', onError);
    }
  }

  return { delivered, failed };
}

import ExcelJS from 'exceljs';

const escapeHtml = value =>
  String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);

const isOut = item => Number(item.quantity) <= 0;

const formatNumber = value =>
  value == null
    ? '—'
    : Number(value).toLocaleString('en-NG', {
        maximumFractionDigits: 3
      });

const formatDate = date =>
  new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);

// PROFESSIONAL HTML EMAIL
export function buildStockEmail(items, appUrl, date = new Date()) {
  const out = items.filter(isOut).length;
  const low = items.length - out;

  const rows = items.map((item, index) => {
    const critical = isOut(item);

    const color = critical ? '#991b1b' : '#92400e';
    const background = critical ? '#fee2e2' : '#fef3c7';

    return `
      <tr style="background:${index % 2 ? '#f8fafc' : '#ffffff'}">
        <td style="padding:14px;border-bottom:1px solid #e2e8f0">
          <span style="
            display:inline-block;
            padding:5px 10px;
            border-radius:12px;
            font-size:11px;
            font-weight:bold;
            color:${color};
            background:${background}
          ">
            ${critical ? 'OUT OF STOCK' : 'LOW STOCK'}
          </span>
        </td>

        <td style="padding:14px;border-bottom:1px solid #e2e8f0">
          <strong>${escapeHtml(item.name)}</strong>
          <br>
          <span style="color:#64748b;font-size:12px">
            ${escapeHtml(item.category || 'Uncategorized')}
          </span>
        </td>

        <td style="padding:14px;border-bottom:1px solid #e2e8f0">
          <strong>${formatNumber(item.quantity)}</strong>
          ${escapeHtml(item.unit || '')}
        </td>

        <td style="padding:14px;border-bottom:1px solid #e2e8f0">
          ${formatNumber(item.threshold)}
          ${escapeHtml(item.unit || '')}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
      <body style="
        margin:0;
        padding:20px;
        background:#f1f5f9;
        font-family:Arial,Helvetica,sans-serif;
        color:#1e293b
      ">

        <table role="presentation" width="100%"
          cellpadding="0" cellspacing="0">
          <tr>
            <td align="center">

              <table role="presentation" width="100%"
                cellpadding="0" cellspacing="0"
                style="
                  max-width:760px;
                  background:#ffffff;
                  border:1px solid #e2e8f0;
                  border-radius:14px;
                  overflow:hidden
                ">

                <tr>
                  <td style="
                    background:#0f172a;
                    color:#ffffff;
                    padding:28px
                  ">
                    <div style="
                      font-size:12px;
                      letter-spacing:3px;
                      color:#5eead4;
                      font-weight:bold
                    ">
                      MYSTOCK
                    </div>

                    <h1 style="
                      font-size:26px;
                      margin:12px 0 6px
                    ">
                      Inventory Stock Report
                    </h1>

                    <div style="
                      font-size:14px;
                      color:#cbd5e1
                    ">
                      ${escapeHtml(formatDate(date))} WAT
                    </div>
                  </td>
                </tr>

                <tr>
                  <td style="padding:24px">

                    <h2 style="font-size:19px;margin:0 0 8px">
                      Stock overview
                    </h2>

                    <p style="
                      font-size:14px;
                      line-height:1.6;
                      color:#64748b
                    ">
                      The following inventory items need
                      your attention.
                    </p>

                    <table role="presentation" width="100%"
                      cellpadding="0" cellspacing="6">
                      <tr>
                        <td width="33%" style="
                          padding:16px;
                          background:#e0f2fe;
                          color:#075985;
                          border-radius:8px
                        ">
                          <div style="font-size:12px">
                            TOTAL ALERTS
                          </div>
                          <strong style="font-size:28px">
                            ${items.length}
                          </strong>
                        </td>

                        <td width="33%" style="
                          padding:16px;
                          background:#fee2e2;
                          color:#991b1b;
                          border-radius:8px
                        ">
                          <div style="font-size:12px">
                            OUT OF STOCK
                          </div>
                          <strong style="font-size:28px">
                            ${out}
                          </strong>
                        </td>

                        <td width="33%" style="
                          padding:16px;
                          background:#fef3c7;
                          color:#92400e;
                          border-radius:8px
                        ">
                          <div style="font-size:12px">
                            LOW STOCK
                          </div>
                          <strong style="font-size:28px">
                            ${low}
                          </strong>
                        </td>
                      </tr>
                    </table>

                    <h2 style="
                      font-size:19px;
                      margin:26px 0 12px
                    ">
                      Items requiring restock
                    </h2>

                    <table width="100%"
                      cellpadding="0" cellspacing="0"
                      style="
                        border-collapse:collapse;
                        font-size:13px;
                        text-align:left
                      ">

                      <thead>
                        <tr style="
                          background:#0f766e;
                          color:#ffffff
                        ">
                          <th style="padding:12px">Status</th>
                          <th style="padding:12px">Item</th>
                          <th style="padding:12px">Available</th>
                          <th style="padding:12px">Threshold</th>
                        </tr>
                      </thead>

                      <tbody>
                        ${rows || `
                          <tr>
                            <td colspan="4" style="padding:16px">
                              No stock alerts in the current report.
                            </td>
                          </tr>
                        `}
                      </tbody>
                    </table>

                    <p style="
                      margin-top:24px;
                      font-size:14px;
                      line-height:1.6;
                      color:#475569
                    ">
                      An Excel report is attached for
                      downloading and reviewing offline.
                    </p>

                    <a href="${escapeHtml(
                      appUrl.replace(/\/$/, '') + '/inventory'
                    )}" style="
                      display:inline-block;
                      background:#0f766e;
                      color:#ffffff;
                      text-decoration:none;
                      padding:12px 20px;
                      border-radius:8px;
                      font-weight:bold
                    ">
                      Open Inventory Dashboard
                    </a>

                  </td>
                </tr>

                <tr>
                  <td style="
                    padding:18px;
                    background:#f8fafc;
                    color:#64748b;
                    font-size:12px;
                    text-align:center
                  ">
                    MyStock Inventory Management
                    <br>
                    Automated stock report · Every 6 hours
                  </td>
                </tr>

              </table>

            </td>
          </tr>
        </table>

      </body>
    </html>
  `;
}

// STYLED EXCEL REPORT
export async function buildStockExcel(items, date = new Date()) {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = 'MyStock';
  workbook.created = date;

  const sheet = workbook.addWorksheet('Stock Report', {
    views: [{ state: 'frozen', ySplit: 4 }]
  });

  sheet.columns = [
    { width: 20 },
    { width: 32 },
    { width: 24 },
    { width: 16 },
    { width: 16 },
    { width: 18 }
  ];

  // Report title
  sheet.mergeCells('A1:F1');

  const title = sheet.getCell('A1');

  title.value = 'MYSTOCK | INVENTORY REPORT';

  title.font = {
    bold: true,
    size: 18,
    color: { argb: 'FFFFFFFF' }
  };

  title.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' }
  };

  title.alignment = {
    vertical: 'middle',
    horizontal: 'center'
  };

  sheet.getRow(1).height = 38;

  // Report date
  sheet.mergeCells('A2:F2');

  sheet.getCell('A2').value =
    `Generated ${formatDate(date)} WAT`;

  sheet.getCell('A2').font = {
    italic: true,
    color: { argb: 'FF64748B' }
  };

  // Summary
  sheet.mergeCells('A3:F3');

  const out = items.filter(isOut).length;
  const low = items.length - out;

  sheet.getCell('A3').value =
    `Total: ${items.length} | Out of stock: ${out} | Low stock: ${low}`;

  sheet.getCell('A3').font = {
    bold: true,
    color: { argb: 'FF0F766E' }
  };

  // Column headings
  const header = sheet.getRow(4);

  header.values = [
    'Status',
    'Item Name',
    'Category',
    'Quantity',
    'Unit',
    'Threshold'
  ];

  header.height = 26;

  header.eachCell(cell => {
    cell.font = {
      bold: true,
      color: { argb: 'FFFFFFFF' }
    };

    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F766E' }
    };

    cell.alignment = {
      vertical: 'middle'
    };
  });

  // Stock rows
  items.forEach((item, index) => {
    const critical = isOut(item);

    const row = sheet.addRow([
      critical ? 'OUT OF STOCK' : 'LOW STOCK',
      String(item.name || ''),
      String(item.category || 'Uncategorized'),
      Number(item.quantity),
      String(item.unit || ''),
      item.threshold == null ? null : Number(item.threshold)
    ]);

    row.height = 22;

    row.eachCell({ includeEmpty: true }, cell => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: index % 2 ? 'FFF1F5F9' : 'FFFFFFFF'
        }
      };

      cell.border = {
        bottom: {
          style: 'thin',
          color: { argb: 'FFE2E8F0' }
        }
      };

      cell.alignment = {
        vertical: 'middle'
      };
    });

    const status = row.getCell(1);

    status.font = {
      bold: true,
      color: {
        argb: critical ? 'FF991B1B' : 'FF92400E'
      }
    };

    status.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: {
        argb: critical ? 'FFFEE2E2' : 'FFFEF3C7'
      }
    };

    row.getCell(4).numFmt = '#,##0.###';
    row.getCell(6).numFmt = '#,##0.###';
  });

  // Enable Excel filters
  sheet.autoFilter = {
    from: 'A4',
    to: `F${Math.max(4, sheet.rowCount)}`
  };

  const buffer = await workbook.xlsx.writeBuffer();

  return Buffer.from(buffer);
}

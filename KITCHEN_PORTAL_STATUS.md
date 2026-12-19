# Kitchen portal implementation status

The kitchen ledger and mobile interface are preparation work. The portal is not yet connected to the application and is not available at /kitchen. Do not deploy the migration on its own expecting a working page.

## Included

- `server/database/migrations/012_kitchen_usage.sql` defines batches, daily balances and edit history.
- `server/kitchen-ledger.js` reads source withdrawals and supervisor deductions, creates daily opening balances lazily and records portion edits. Supplier receipts and Shopify movements are excluded.
- `client/src/KitchenPortal.jsx` and `client/src/kitchen-portal.css` provide the mobile interface, daily editing controls, weekly summaries and breakdowns. The component expects data-loading and saving callbacks.
- `server/kitchen-ledger.test.js` covers date arithmetic, portion validation, weekly totals and simulated rollover.

## Outstanding

The application route, login redirection and protected API integration are not implemented. The interface has not been exercised in a browser or connected to a live PostgreSQL database. Database migration execution, concurrent requests and the existing supervisor and Shopify workflows still require integration verification.

The ledger preserves source references. A source deduction reversed after its kitchen batch has been created currently requires reconciliation. The interface does not yet provide a reconciliation workflow for that case. Unportioned batches retain the original received quantities until portions are recorded, and partial preparation by weight or count is not tracked.

Run the ledger unit tests from the server directory with `node --test kitchen-ledger.test.js`.

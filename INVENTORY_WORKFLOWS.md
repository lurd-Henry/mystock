# Inventory workflows

## Using the new screens

Supervisors can search while creating an item and select an existing match to receive stock against its record. The selection also offers editing. Changing a unit requires a conversion factor so balances, thresholds and prices can be adjusted together.

The sidebar includes Deduct stock, Daily Activity Log and Stock alerts for the applicable roles. A supervisor can record a deduction for a selected chef. The activity log supports date, item, type, staff and text filters. A supervisor can reverse eligible receipts and deductions with a reason. Stock settings supports minimum thresholds, essential items, marking physical unavailability and reconciliation. Marking an item unavailable leaves its recorded quantities intact until reconciliation.

The reporting timezone defaults to Africa/Lagos per team. Alert history records changes in status. Critical status applies to essential items at or below half their configured minimum in an applicable unit. Receiving stock reassesses availability.

## Deployment

Back up the database before applying migrations. Apply existing migrations in order, then `server/database/migrations/010_inventory_activity.sql` in the same Neon database used by the backend. Deploy the backend and frontend from the same revision after the migration completes. No new environment variables are required for the implemented in-app workflows.

Run `node --test inventory-workflows.test.js` from `server` and `npm run build` from `client` for local checks. Verify a receipt, deduction, reconciliation and alert transition against a staging database before using production data.

## Limitations

Device push notifications and an installable PWA are not implemented. Alerts appear in the app. The activity timeline shows up to 500 matching entries per day and alert history shows the latest 100 changes. Older transaction unit snapshots are populated from the current item units during migration, so earlier unit changes cannot be reconstructed automatically. Shopify movements are visible in activity, but the manual reversal action does not reverse Shopify orders.

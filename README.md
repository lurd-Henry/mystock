# MyStock · Restaurant inventory

Role-based restaurant stock tracking built with React, Express, PostgreSQL, Neon, Render, and Shopify order webhooks.

## Daily Supply

The Daily Supply sidebar page records deliveries separately from inventory balances. Staff can browse the calendar and add an item name with a count, weight in kg, or both. Dates and times use West Africa Time.

Apply [migration 011](server/database/migrations/011_daily_supply.sql) in Neon after earlier migrations, then deploy the updated backend and frontend. The page requires no new environment variables.

## Simplified inventory

The inventory screen shows item name, category, weight, count, price, low stock count and low stock weight. The first positive receipt for each measure sets its initial amount. Its low stock limit is one quarter of that amount, and subsequent receipts leave the limit unchanged. Changing the count unit after its stock reaches zero starts a new baseline for that unit. Weight limits are rounded to three decimal places, with a minimum of 0.001 for positive starting weight.

For an existing database, apply migrations 008 and 009 in order after earlier migrations. Migration 008 uses the earliest recorded receipt for each measure, or the current balance if no receipt exists, and recalculates existing limits. Migration 009 copies descriptions and storage locations to `inventory_legacy_details` before removing those two columns from `inventory_items`. System IDs, unit labels, Shopify links, and movement history remain in use. The old seafood location script applies only to databases before migration 009.

Price is optional and can be edited from the inventory screen. When both measures are entered, choose which unit the price applies to. Existing items with prices for both units retain both values.

## Run locally

1. Create a Neon PostgreSQL database and run [`server/database/schema.sql`](server/database/schema.sql) in its SQL editor. For an existing database, apply any pending migrations `001` through `006` in numeric order (skip migrations you already ran).
2. Copy `server/.env.example` to `server/.env`, then set `DATABASE_URL` and a long random `JWT_SECRET`.
3. In one terminal, run `cd server; npm install; npm run dev`.
4. Copy `client/.env.example` to `client/.env` and set `VITE_API_URL=http://localhost:5000`.
5. In another terminal, run `cd client; npm install; npm run dev` and open the Vite URL.
6. Open `/signup` to create a restaurant team; the account owner becomes its first supervisor. Supervisors can create one-time staff invitation links from Team, including invitations for a partner supervisor. Staff complete registration at `/me/register?token=...`. Invitations expire after seven days and can only be used once.

## Roles

- **Inventory supervisor:** add items, record opening amounts and deliveries by weight and/or count, link a Shopify variant, and create staff accounts.
- **Chef:** view stock and record daily kitchen usage by weight and/or count. The server checks both balances under a row lock and rejects usage above available stock. Stationery, cutlery, tissues, and cleaning materials are view-only for chefs.
- **Hostess:** view stock only.

Each restaurant has an isolated team workspace. Staff invitations and inventory access are scoped to the supervisor's team.

Inventory items include an auto-generated special ID, storage location, optional weight and count/pack quantities, separate per-unit values, and calculated total value in Naira. Count units can be pieces, cartons, packs, or crates. Enter a weight amount, a count amount, or both when adding or changing stock. Stock is **Out of Stock** when both balances are zero, **Low on Stock** when either balance reaches its minimum, and **In Stock** otherwise. First receipt into an empty weight or count measure automatically sets its minimum to half of the received amount. Supervisors can review items in a Monday/Thursday restock schedule.

All inventory movements are recorded in `inventory_transactions`. Identical chef deductions for the same item and amounts within ten minutes are rejected and the form closes automatically. The API checks roles independently of the UI.

## Shopify order deduction

The API accepts Shopify `orders/paid` webhooks at `/api/webhooks/shopify/orders-paid`. Add the webhook in Shopify Admin with JSON format, set its signing secret as `SHOPIFY_WEBHOOK_SECRET`, and use the Shopify variant ID when linking an inventory item. A paid order is processed once; each matching line item deducts its quantity from the linked stock item. If the linked item lacks stock, the transaction rolls back and returns an error for Shopify to retry.

This first connection is a direct one-product-to-one-stock-item mapping. Recipe deductions (for example, one menu item consuming several ingredients) need a recipe/ingredient mapping before they can be calculated accurately. Shopify order quantities also need to use the same unit as the linked stock item.

## Deploy

The included [`render.yaml`](render.yaml) defines the Express API and React static site. Set `DATABASE_URL` on the `mystock-api` Web Service to Neon’s full PostgreSQL connection string (use the pooled `-pooler` connection string for Render), and set the Shopify secret only after creating the webhook. Set `CLIENT_URL` to the exact static-site origin and `VITE_API_URL` on the static site to the API origin; Vite reads the API URL at build time, so rebuild the static site after changing it. Apply the schema or migrations to Neon before signup or inventory use.

Keep `.env` files and real secrets out of GitHub. The current public team signup uses the registration endpoint; staff still need one-time supervisor invitations.

## Operations & IT Management

For an existing Neon database, apply `server/database/migrations/007_operations_it_management.sql` once after migrations 001–006. This creates team-scoped asset, maintenance, incident, document metadata, and audit tables without changing inventory tables. New databases can use the current `schema.sql` plus this migration.

The API adds `/api/operations` endpoints for the dashboard, assets, maintenance, incidents, private documents, and administrator audit history. Authentication uses the existing JWT; the API enforces team scope and role checks. Administrators manage assets and maintenance; supervisors can view assets and manage incidents and documents; chefs and hostesses see department-relevant assets and can report incidents. Only administrators can grant administrator accounts. Audit history is read-only through the API.

Documents require a private S3-compatible bucket. Create a bucket with public access disabled, enable encryption and versioning, and create an API credential limited to that bucket. Set `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (for S3-compatible providers), `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` on the Render API service. For AWS, use the bucket's region and leave `S3_ENDPOINT` blank; for providers requiring path-style addressing set `S3_FORCE_PATH_STYLE=true`. Set an appropriate `S3_SERVER_SIDE_ENCRYPTION` value supported by the provider. The application validates file extension, MIME type, file signature and a 10 MB limit. It streams files only through authenticated, team-scoped endpoints; no public object URL is returned. If storage is not configured, the rest of the module works and uploads return HTTP 503.

See [`BACKUP_RECOVERY.md`](BACKUP_RECOVERY.md) for PostgreSQL and document-storage backup and recovery steps.

## Operations deployment

1. Apply migration 007 in Neon and confirm it completes before deploying the API.
2. Add the private object-storage values to the `mystock-api` Render environment. Do not place storage keys in GitHub, frontend variables, or `VITE_*` variables.
3. Deploy the API and static site from the repository. No frontend dependency was added for this module.
4. Sign in with an administrator account to register assets and schedule service. Existing restaurant owners with only the `inventory_supervisor` role retain inventory access and can report/manage incident records and documents; an administrator role must be granted by an existing administrator or provisioned by an authorized database operator.
5. Verify `/api/health`, the Operations dashboard, and private document upload/view/download using a non-sensitive test file.

The current document limit is 10 MB per file. Reminders are shown on the dashboard when staff load the app; no email/SMS reminder worker is configured. Asset and maintenance creation/editing is administrator-only. Fine-grained per-action permission policies and automatic periodic notification delivery remain future work.

For a team that predates this module and has no administrator account, an authorized database operator can promote a specific account once, then the administrator can manage future role changes in Operations → Staff permissions:

```sql
UPDATE users
SET role = 'admin', updated_at = NOW()
WHERE lower(email) = lower('administrator@example.com')
RETURNING id, full_name, email, role, team_id;
```

Confirm that exactly the intended account is returned. The API prevents self-role changes and prevents removing the last active administrator.

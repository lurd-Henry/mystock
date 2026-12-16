# MyStock · Restaurant inventory

Role-based restaurant stock tracking built with React, Express, PostgreSQL, Neon, Render, and Shopify order webhooks.

## Run locally

1. Create a Neon PostgreSQL database and run [`server/database/schema.sql`](server/database/schema.sql) in its SQL editor. For an existing database on the old schema, apply migrations `001_shopify_order_dedupe.sql`, `002_staff_registration_invites.sql`, then `003_restaurant_teams.sql` (skip migrations you already ran).
2. Copy `server/.env.example` to `server/.env`, then set `DATABASE_URL` and a long random `JWT_SECRET`.
3. In one terminal, run `cd server; npm install; npm run dev`.
4. Copy `client/.env.example` to `client/.env` and set `VITE_API_URL=http://localhost:5000`.
5. In another terminal, run `cd client; npm install; npm run dev` and open the Vite URL.
6. Open `/signup` to create a restaurant team; the account owner becomes its first supervisor. Supervisors can create one-time staff invitation links from Team, including invitations for a partner supervisor. Staff complete registration at `/me/register?token=...`. Invitations expire after seven days and can only be used once.

## Roles

- **Inventory supervisor:** add items, set opening and minimum quantities, receive deliveries, link a Shopify variant, and create staff accounts.
- **Chef:** view stock and record the amount used. The server checks stock under a row lock and rejects usage above the available balance.
- **Hostess:** view stock only.

Each restaurant has an isolated team workspace. Staff invitations and inventory access are scoped to the supervisor's team.

All inventory movements are recorded in `inventory_transactions`. The API checks roles independently of the UI.

## Shopify order deduction

The API accepts Shopify `orders/paid` webhooks at `/api/webhooks/shopify/orders-paid`. Add the webhook in Shopify Admin with JSON format, set its signing secret as `SHOPIFY_WEBHOOK_SECRET`, and use the Shopify variant ID when linking an inventory item. A paid order is processed once; each matching line item deducts its quantity from the linked stock item. If the linked item lacks stock, the transaction rolls back and returns an error for Shopify to retry.

This first connection is a direct one-product-to-one-stock-item mapping. Recipe deductions (for example, one menu item consuming several ingredients) need a recipe/ingredient mapping before they can be calculated accurately. Shopify order quantities also need to use the same unit as the linked stock item.

## Deploy

The included [`render.yaml`](render.yaml) defines the Express API and React static site. Create the Render Blueprint from this repository, then set `DATABASE_URL` to the Neon connection string and `SHOPIFY_WEBHOOK_SECRET` after creating the Shopify webhook. If you change either Render service name/domain, update `CLIENT_URL` and the web service's `VITE_API_URL` to match; Vite reads its API URL at build time, so redeploy the static site after changing it. Apply the schema or migrations to Neon before signup.

Keep `.env` files and real secrets out of GitHub. The current public team signup uses the registration endpoint; staff still need one-time supervisor invitations.

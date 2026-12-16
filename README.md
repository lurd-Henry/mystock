# MyStock · Restaurant inventory

Role-based restaurant stock tracking built with React, Express, PostgreSQL, Neon, Render, and Shopify order webhooks.

## Run locally

1. Create a Neon PostgreSQL database and run [`server/database/schema.sql`](server/database/schema.sql) in its SQL editor. If you already ran the old schema, run [`server/database/migrations/001_shopify_order_dedupe.sql`](server/database/migrations/001_shopify_order_dedupe.sql) instead.
2. Copy `server/.env.example` to `server/.env`, then set `DATABASE_URL`, a long random `JWT_SECRET`, and a private `BOOTSTRAP_SECRET`.
3. In one terminal, run `cd server; npm install; npm run dev`.
4. Copy `client/.env.example` to `client/.env` and set `VITE_API_URL=http://localhost:5000`.
5. In another terminal, run `cd client; npm install; npm run dev` and open the Vite URL.
6. Open `/register` once to create the first supervisor. The page redirects to login after setup, and the API refuses further public registrations. A supervisor can create chef, hostess, and other supervisor accounts from the Team action.

## Roles

- **Inventory supervisor:** add items, set opening and minimum quantities, receive deliveries, link a Shopify variant, and create staff accounts.
- **Chef:** view stock and record the amount used. The server checks stock under a row lock and rejects usage above the available balance.
- **Hostess:** view stock only.

All inventory movements are recorded in `inventory_transactions`. The API checks roles independently of the UI.

## Shopify order deduction

The API accepts Shopify `orders/paid` webhooks at `/api/webhooks/shopify/orders-paid`. Add the webhook in Shopify Admin with JSON format, set its signing secret as `SHOPIFY_WEBHOOK_SECRET`, and use the Shopify variant ID when linking an inventory item. A paid order is processed once; each matching line item deducts its quantity from the linked stock item. If the linked item lacks stock, the transaction rolls back and returns an error for Shopify to retry.

This first connection is a direct one-product-to-one-stock-item mapping. Recipe deductions (for example, one menu item consuming several ingredients) need a recipe/ingredient mapping before they can be calculated accurately. Shopify order quantities also need to use the same unit as the linked stock item.

## Deploy

The included [`render.yaml`](render.yaml) defines the Express API and React static site. Create the Render Blueprint from this repository, then set `DATABASE_URL` to the Neon connection string, `BOOTSTRAP_SECRET` to a long random value, and `SHOPIFY_WEBHOOK_SECRET` after creating the Shopify webhook. If you change either Render service name/domain, update `CLIENT_URL` and the web service's `VITE_API_URL` to match; Vite reads its API URL at build time, so redeploy the static site after changing it. Apply the schema or migration to Neon before the first login.

Keep `.env` files and real secrets out of GitHub. Rotate the initial setup secret after creating the first supervisor.

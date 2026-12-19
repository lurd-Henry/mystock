# FitMeals registers and import

## Prepared data

The import contains 95 ingredient rows, 70 equipment and crockery rows, and 100 inventory SKUs. Ingredient rows with the same name are preserved separately because their source units can differ.

The ingredient catalogue is independent of inventory balances. Kitchen ingredient usage is recorded against the catalogue without creating inventory deductions. Equipment and crockery are stored in a separate register.

The inventory CSV mixes quantities and units. For example, one row has an on-hand value of 1,205 and a unit field of 1.205kg. The import preserves the original row in `inventory_import_details`. New inventory records start with zero balances and prices until the units and costs are confirmed. Existing balances and prices are preserved. Matching SKU and name records receive a storage location only if they lack one. Rows matching an existing name under a different SKU are skipped for review.

## Applying the data

1. Back up the database and apply pending migrations through 012 in order.
2. Apply `server/database/migrations/013_fitmeals_registers.sql`.
3. In Neon, use `SELECT id, name FROM teams ORDER BY name;` to find the restaurant team.
4. Open `server/database/fitmeals_import.sql` and replace the all-zero UUID with that team ID. Run the entire file in the SQL editor.
5. Review the imported rows and confirm the original units and prices before recording opening stock through the normal inventory workflow.

The import is repeatable for matching source keys and SKUs. It does not overwrite existing stock movements. The SQL has not been run against a live database.

## Application status

Storage location is included in the inventory form, editing screen and table. The register data functions and view components are prepared in `server/fitmeals-registers.js` and `client/src/FitMealsRegisters.jsx`. The new register pages and kitchen usage form are not connected to live application routes. Their API integration and role-specific navigation remain outstanding.

The import can be regenerated with `node server/scripts/prepare-fitmeals-import.mjs ingredients.csv supplies.csv inventory.csv output.sql`.

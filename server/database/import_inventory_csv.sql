-- Inventory import from Untitled spreadsheet - Sheet1.csv
-- Review the team supervisor email below before running this script in Neon SQL Editor.
-- Source has 135 rows; repeated Marker and Paper Tape rows are preserved with their original categories.
-- Requires the current schema, or existing-database migrations 003 and 004.
-- Source Amount, Stock At Hand, Unit(kg), Total Price are blank/unspecified: imported quantity, par and unit value are 0;
-- unit defaults to 'kg', storage location and description remain NULL. Edit these values afterward in MyStock.

BEGIN;

DO $import$
DECLARE
    v_supervisor_email TEXT := 'REPLACE_WITH_SUPERVISOR_EMAIL';
    v_team_id UUID;
    v_supervisor_id UUID;
    v_inserted INTEGER;
BEGIN
    SELECT team_id, id INTO v_team_id, v_supervisor_id
    FROM users
    WHERE email = lower(v_supervisor_email)
      AND role = 'inventory_supervisor'
      AND is_active = TRUE
    LIMIT 1;

    IF v_team_id IS NULL OR v_supervisor_id IS NULL THEN
        RAISE EXCEPTION 'No active supervisor found for email %. Replace REPLACE_WITH_SUPERVISOR_EMAIL and retry.', v_supervisor_email;
    END IF;

    WITH source_rows(source_no, item_name, category) AS (
        VALUES
        (1, 'Spoon', 'Cutleries'),
        (2, 'Cup', 'Cutleries'),
        (3, 'Knife', 'Cutleries'),
        (4, 'Plate', 'Cutleries'),
        (5, 'Fork', 'Cutleries'),
        (6, 'Skewer', 'Cutleries'),
        (7, 'Dental Floss', 'Cutleries'),
        (8, 'Salvet', 'Tissues'),
        (9, 'Kitchen Roll', 'Tissues'),
        (10, 'Iron Sponge', 'Cleaning/Sanitation'),
        (11, 'Hair net', 'Cleaning/Sanitation'),
        (12, 'Liquid Soap', 'Cleaning/Sanitation'),
        (13, 'Green Sponge', 'Cleaning/Sanitation'),
        (14, 'Gloves', 'Cleaning/Sanitation'),
        (15, 'Portioning Nylon', 'Packaging Materials'),
        (16, 'Paper Tape', 'Packaging Materials'),
        (17, 'Marker', 'Packaging Materials'),
        (18, 'Sweet Corn', 'Veggies/Farm Produce'),
        (19, 'Okra', 'Veggies/Farm Produce'),
        (20, 'Uziza', 'Veggies/Farm Produce'),
        (21, 'Basil Leaf', 'Veggies/Farm Produce'),
        (22, 'Lime', 'Veggies/Farm Produce'),
        (23, 'Fresh Onion', 'Veggies/Farm Produce'),
        (24, 'Spring Onion', 'Veggies/Farm Produce'),
        (25, 'Efo Shoko', 'Veggies/Farm Produce'),
        (26, 'Yam', 'Veggies/Farm Produce'),
        (27, 'Beans (Sweet/butter beans)', 'Veggies/Farm Produce'),
        (28, 'Cherry Tomatoes', 'Veggies/Farm Produce'),
        (29, 'Fresh Tomatoes', 'Veggies/Farm Produce'),
        (30, 'Basmastic Rice', 'Veggies/Farm Produce'),
        (31, 'Yellow Bell Pepper', 'Veggies/Farm Produce'),
        (32, 'Red Bell Pepper', 'Veggies/Farm Produce'),
        (33, 'Fresh Pepper', 'Veggies/Farm Produce'),
        (34, 'Rice', 'Veggies/Farm Produce'),
        (35, 'Bay Leaf', 'Veggies/Farm Produce'),
        (36, 'Elubo (Amala Flour)', 'Veggies/Farm Produce'),
        (37, 'Radish Sprout', 'Veggies/Farm Produce'),
        (38, 'Red beet Sprout', 'Veggies/Farm Produce'),
        (39, 'Irish Potatoes', 'Veggies/Farm Produce'),
        (40, 'Celantro', 'Veggies/Farm Produce'),
        (41, 'Fresh Mushroom', 'Veggies/Farm Produce'),
        (42, 'Sweet Potatoes', 'Veggies/Farm Produce'),
        (43, 'Cucumber', 'Veggies/Farm Produce'),
        (44, 'Brocolli', 'Veggies/Farm Produce'),
        (45, 'Ginger', 'Veggies/Farm Produce'),
        (46, 'Garlic', 'Veggies/Farm Produce'),
        (47, 'Avocado', 'Veggies/Farm Produce'),
        (48, 'Green Pepper', 'Veggies/Farm Produce'),
        (49, 'Green Bell Pepper', 'Veggies/Farm Produce'),
        (50, 'Coriander', 'Veggies/Farm Produce'),
        (51, 'Fresh Thyme', 'Veggies/Farm Produce'),
        (52, 'Carrot', 'Veggies/Farm Produce'),
        (53, 'Red Tatashi', 'Veggies/Farm Produce'),
        (54, 'Beet root', 'Veggies/Farm Produce'),
        (55, 'Plaintain', 'Veggies/Farm Produce'),
        (56, 'Imported Lemon', 'Veggies/Farm Produce'),
        (57, 'Orange', 'Veggies/Farm Produce'),
        (58, 'Shombo', 'Veggies/Farm Produce'),
        (59, 'Gabbage', 'Veggies/Farm Produce'),
        (60, 'Celery', 'Veggies/Farm Produce'),
        (61, 'Bok Choy', 'Veggies/Farm Produce'),
        (62, 'Lettus', 'Veggies/Farm Produce'),
        (63, 'Parsley Leaf', 'Veggies/Farm Produce'),
        (64, 'Green Leaf', 'Veggies/Farm Produce'),
        (65, 'White Pepper', 'Veggies/Farm Produce'),
        (66, 'Red Raddish', 'Veggies/Farm Produce'),
        (67, 'Bazillie Leaf', 'Veggies/Farm Produce'),
        (68, 'Oregano Leaf', 'Veggies/Farm Produce'),
        (69, 'Mint Leaf', 'Veggies/Farm Produce'),
        (70, 'Nurs Cooking Cream', 'Pastry'),
        (71, 'Bread', 'Pastry'),
        (72, 'Apple Vinegar', 'Pastry'),
        (73, 'Yellow Mustard', 'Pastry'),
        (74, 'Tomatoes Ketchup', 'Pastry'),
        (75, 'Emborg Butter', 'Pastry'),
        (76, 'Cheddar', 'Pastry'),
        (77, 'Mozarella', 'Pastry'),
        (78, 'Leing Sugar', 'Pastry'),
        (79, 'White Sugar', 'Pastry'),
        (80, 'Yeast', 'Pastry'),
        (81, 'Flour', 'Pastry'),
        (82, 'Egg', 'Pastry'),
        (83, 'Vinegar', 'Pastry'),
        (84, 'Iru(Locust Beans)', 'Grains'),
        (85, 'Orgaic Guinea', 'Grains'),
        (86, 'Chich Peas', 'Grains'),
        (87, 'Black Pepper Seed', 'Grains'),
        (88, 'Sesame Seed', 'Grains'),
        (89, 'Vegetable Oil', 'Oil'),
        (90, 'Palm Oil', 'Oil'),
        (91, 'Olive Oil', 'Oil'),
        (92, 'Sesame Oil', 'Oil'),
        (93, 'Grapes', 'Berry'),
        (94, 'Blueberry', 'Berry'),
        (95, 'Strawberry', 'Berry'),
        (96, 'Red Currants', 'Berry'),
        (97, 'Crayfish', 'Seasoning/Spice/Sauce'),
        (98, 'Knorr Maggi', 'Seasoning/Spice/Sauce'),
        (99, 'Oyster Sauce', 'Seasoning/Spice/Sauce'),
        (100, 'Knorr (all in one)', 'Seasoning/Spice/Sauce'),
        (101, 'Fish Sauce', 'Seasoning/Spice/Sauce'),
        (102, 'Dark Soy Sauce', 'Seasoning/Spice/Sauce'),
        (103, 'Parmesan Cheese', 'Seasoning/Spice/Sauce'),
        (104, 'Cajun Spice', 'Seasoning/Spice/Sauce'),
        (105, 'Comino molido spice', 'Seasoning/Spice/Sauce'),
        (106, 'Halian Spice', 'Seasoning/Spice/Sauce'),
        (107, 'Tatelyle Spice', 'Seasoning/Spice/Sauce'),
        (108, 'Curry Powder', 'Seasoning/Spice/Sauce'),
        (109, 'Maggi', 'Seasoning/Spice/Sauce'),
        (110, 'Cinnamon', 'Seasoning/Spice/Sauce'),
        (111, 'Papriko', 'Seasoning/Spice/Sauce'),
        (112, 'Pepper Soup Spice', 'Seasoning/Spice/Sauce'),
        (113, 'Thyme', 'Seasoning/Spice/Sauce'),
        (114, 'Crab', 'Seafood'),
        (115, 'Shrimps', 'Seafood'),
        (116, 'Calamaii', 'Seafood'),
        (117, 'Prawns', 'Seafood'),
        (118, 'Baracoda Fish', 'Seafood'),
        (119, 'Sniper Fish', 'Seafood'),
        (120, 'Titus Fish', 'Seafood'),
        (121, 'Stock Fish', 'Seafood'),
        (122, 'Dry Cat Fish', 'Seafood'),
        (123, 'Chicken Sausage', 'Protein'),
        (124, 'Bacon', 'Protein'),
        (125, 'Shaki', 'Protein'),
        (126, 'Cow Leg', 'Protein'),
        (127, 'Cow Head', 'Protein'),
        (128, 'Topside Beef', 'Protein'),
        (129, 'Turkey Breast', 'Protein'),
        (130, 'Beef Top Sirloin', 'Protein'),
        (131, 'Dispenser', 'Water'),
        (132, 'Nestle Bottle Water', 'Water'),
        (133, 'Marker', 'Stationary'),
        (134, 'Book', 'Stationary'),
        (135, 'Paper Tape', 'Stationary')
    )
    INSERT INTO inventory_items (
        team_id, special_id, item_name, category, storage_location,
        unit, quantity, minimum_stock, unit_value, created_by
    )
    SELECT
        v_team_id,
        'CSV-' || lpad(source_no::TEXT, 4, '0'),
        item_name,
        category,
        NULL,
        'kg',
        0,
        0,
        0,
        v_supervisor_id
    FROM source_rows
    ON CONFLICT (team_id, special_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RAISE NOTICE 'Inserted % inventory items.', v_inserted;
END
$import$;

COMMIT;

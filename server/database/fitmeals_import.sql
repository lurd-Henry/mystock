-- FitMeals import. Replace the all-zero UUID with your restaurant team ID.
-- Apply migrations through 034 first. Live quantities and prices are not inferred.
BEGIN;
CREATE TEMP TABLE fitmeals_import_team(id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO fitmeals_import_team SELECT id FROM teams WHERE id='00000000-0000-0000-0000-000000000000';
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM fitmeals_import_team) THEN
    RAISE EXCEPTION 'Replace the all-zero UUID with an existing team ID.';
  END IF;
END $$;
CREATE TEMP TABLE fitmeals_ingredient_source ON COMMIT DROP AS
SELECT v.*,mystock_resolve_stock_identity(v.team_id,v.name) AS identity_id
FROM fitmeals_import_team team CROSS JOIN LATERAL (VALUES
(team.id,'fitmeals-ingredients:2','Chicken Breast (Boneless)','10kg','53000','1','53000'),
(team.id,'fitmeals-ingredients:3','Chicken Lap','21 pcs','43000','1','43000'),
(team.id,'fitmeals-ingredients:4','Steak Top  Beef','1kg','9000','1','9000'),
(team.id,'fitmeals-ingredients:5','Salmon','1pack (3.17kg)','123786','1','123786'),
(team.id,'fitmeals-ingredients:6','Shrimps','1kg','11850','1','11850'),
(team.id,'fitmeals-ingredients:7','Chicken Sausage','1 pack','6500','5','32500'),
(team.id,'fitmeals-ingredients:8','Turkey Ham','1 pack','6800','5','34000'),
(team.id,'fitmeals-ingredients:9','Turkey Bacon','1 pack','6800','5','34000'),
(team.id,'fitmeals-ingredients:10','Chicken Wings','10kg','50000','1','50000'),
(team.id,'fitmeals-ingredients:11','Goat Meat','1kg','14000','1','14000'),
(team.id,'fitmeals-ingredients:12','Prawns','1kg','25000','3','75000'),
(team.id,'fitmeals-ingredients:13','Calamari','1kg','10600','1','10600'),
(team.id,'fitmeals-ingredients:14','Tilapia Fish','1kg','7000','2','14000'),
(team.id,'fitmeals-ingredients:15','dry Catfish','350g','5700','1','5700'),
(team.id,'fitmeals-ingredients:16','Stock Fish flesh','350g','7500','1','7500'),
(team.id,'fitmeals-ingredients:17','Crayfish','1kg','6000','1','6000'),
(team.id,'fitmeals-ingredients:18','Mackerel','1kg','9000','5','45000'),
(team.id,'fitmeals-ingredients:19','Cheddar','1kg','20000','1','20000'),
(team.id,'fitmeals-ingredients:20','Parmesan Cheese','1kg','34000','1','34000'),
(team.id,'fitmeals-ingredients:21','holladia Liquid Milk 50gx24','24 pcs','10500','1','10500'),
(team.id,'fitmeals-ingredients:22','Eggs','30','7000','1','7000'),
(team.id,'fitmeals-ingredients:23','Portioned Butter','1 pcs','450','1','450'),
(team.id,'fitmeals-ingredients:24','Cooking Butter','1 pack','5600','1','5600'),
(team.id,'fitmeals-ingredients:25','Panini Bread','5pcs','6000','1','6000'),
(team.id,'fitmeals-ingredients:26','English cucumber','500g','2000','1','2000'),
(team.id,'fitmeals-ingredients:27','Broccoli','500g','5000','1','5000'),
(team.id,'fitmeals-ingredients:28','Sweet Potatoes','500g','1300','1','1300'),
(team.id,'fitmeals-ingredients:29','Avocados','1 pcs','1500','5','7500'),
(team.id,'fitmeals-ingredients:30','Yellow Bell Pepper','1kg','9000','1','9000'),
(team.id,'fitmeals-ingredients:31','Red Bell Pepper','1kg','9000','1','9000'),
(team.id,'fitmeals-ingredients:32','Green Bell Pepper','1kg','6000','1','6000'),
(team.id,'fitmeals-ingredients:33','Tomatoes','3kg','3000','5','15000'),
(team.id,'fitmeals-ingredients:34','Cherry Tomatoes','1 pack','5000','2','10000'),
(team.id,'fitmeals-ingredients:35','Carrots','1kg','2500','2','5000'),
(team.id,'fitmeals-ingredients:36','Bok Choy','500g','2500','1','2500'),
(team.id,'fitmeals-ingredients:37','Iceberg Lettuce','500g','13000','1','13000'),
(team.id,'fitmeals-ingredients:38','Red Grapes','1 pack','6500','1','6500'),
(team.id,'fitmeals-ingredients:39','Fresh Parsley','200g','5000','0.5','2500'),
(team.id,'fitmeals-ingredients:40','Fresh Cilantro','100g','4000','0.5','2000'),
(team.id,'fitmeals-ingredients:41','Fresh Basil','200g','2500','0.5','1250'),
(team.id,'fitmeals-ingredients:42','Fresh Ginger','500g','9000','1','9000'),
(team.id,'fitmeals-ingredients:43','Fresh Garlic','1kg','4000','1','4000'),
(team.id,'fitmeals-ingredients:44','Fresh Pepper','1kg','4000','1','4000'),
(team.id,'fitmeals-ingredients:45','Fresh Thyme','100g','2500','1','2500'),
(team.id,'fitmeals-ingredients:46','Oranges','5','250','10','2500'),
(team.id,'fitmeals-ingredients:47','Fresh Mint','100g','600','1','600'),
(team.id,'fitmeals-ingredients:48','Micro Greens','1 pack','14500','2','29000'),
(team.id,'fitmeals-ingredients:49','Onions','1kg','2000','2','4000'),
(team.id,'fitmeals-ingredients:50','Fresh Mushroom','250g','6450','1','6450'),
(team.id,'fitmeals-ingredients:51','Celery','100g','2500','1','2500'),
(team.id,'fitmeals-ingredients:52','fresh Sweet Corn','500g','3000','2','6000'),
(team.id,'fitmeals-ingredients:53','Green Leaf Efor','1 bunch','1500','2','3000'),
(team.id,'fitmeals-ingredients:54','Tatashe Pepper','500g','3000','1','3000'),
(team.id,'fitmeals-ingredients:55','Shobo Pepper','500g','4000','1','4000'),
(team.id,'fitmeals-ingredients:56','Okro','500g','1500','1','1500'),
(team.id,'fitmeals-ingredients:57','Plantain','1/2 bunch','8500','1','8500'),
(team.id,'fitmeals-ingredients:58','Yam','1','3800','2','7600'),
(team.id,'fitmeals-ingredients:59','Strawberry','1 pack','5000','1','5000'),
(team.id,'fitmeals-ingredients:60','Blueberry','1 pack','5500','1','5500'),
(team.id,'fitmeals-ingredients:61','Chicken Seasoning','1kg','3000','2','6000'),
(team.id,'fitmeals-ingredients:62','Black Peppercorns','100g','4500','1','4500'),
(team.id,'fitmeals-ingredients:63','White Pepper','100g','2500','2','5000'),
(team.id,'fitmeals-ingredients:64','Dried Thyme','small sachet','2500','1','2500'),
(team.id,'fitmeals-ingredients:65','Cumin','1','3000','1','3000'),
(team.id,'fitmeals-ingredients:66','Italian Spice','1','3000','1','3000'),
(team.id,'fitmeals-ingredients:67','Cajun Seasoning','1','2600','1','2600'),
(team.id,'fitmeals-ingredients:68','Paprika','1','3000','1','3000'),
(team.id,'fitmeals-ingredients:69','Salt','1kg','600','1','600'),
(team.id,'fitmeals-ingredients:70','Cinnamon','1','3000','1','3000'),
(team.id,'fitmeals-ingredients:71','Beef Seasoning','1pack','2500','2','5000'),
(team.id,'fitmeals-ingredients:72','Crayfish Seasoning','1pack','4200','2','8400'),
(team.id,'fitmeals-ingredients:73','Bay Leaf','1pack','2000','1','2000'),
(team.id,'fitmeals-ingredients:74','Locust Beans (Iru)','1','2500','1','2500'),
(team.id,'fitmeals-ingredients:75','Curry Powder','1 pack','2700','1','2700'),
(team.id,'fitmeals-ingredients:76','Extra Virgin Olive Oil','1 litre','29000','1','29000'),
(team.id,'fitmeals-ingredients:77','Red currants','125g','11200','1','11200'),
(team.id,'fitmeals-ingredients:78','Ketchup','1 litre','29000','1','29000'),
(team.id,'fitmeals-ingredients:79','Sesame oil','150ml','1650','1','1650'),
(team.id,'fitmeals-ingredients:80','Quinoa','2kg','35100','1','35100'),
(team.id,'fitmeals-ingredients:81','Oyster sauce','150ml','1100','1','1100'),
(team.id,'fitmeals-ingredients:82','Soy sauce','150ml','1100','1','1100'),
(team.id,'fitmeals-ingredients:83','icing sugar','500g','1700','1','1700'),
(team.id,'fitmeals-ingredients:84','peppersoup spice','440g','4500','1','4500'),
(team.id,'fitmeals-ingredients:85','yam','1 pcs','5000','1','5000'),
(team.id,'fitmeals-ingredients:86','Bread','','','1',''),
(team.id,'fitmeals-ingredients:90','Beetroot','500g','4000','1','4000'),
(team.id,'fitmeals-ingredients:91','Sliced bread','1 loaf','2500','1','2500'),
(team.id,'fitmeals-ingredients:93','Brown Sugar','1kg','6500','1','6500'),
(team.id,'fitmeals-ingredients:94','Chickpeas','500g','4500','1','4500'),
(team.id,'fitmeals-ingredients:95','White Sesame Seeds','1pack','2500','1','2500'),
(team.id,'fitmeals-ingredients:96','Dried Fruits','1 pack','','','5000'),
(team.id,'fitmeals-ingredients:97','Butter Beans','1 paint','2500','1','2500'),
(team.id,'fitmeals-ingredients:98','Flour','1kg','1800','1','1800'),
(team.id,'fitmeals-ingredients:99','Corn Starch','1 pack','1600','1','1600'),
(team.id,'fitmeals-ingredients:100','Basmati Rice','5kg','18500','1','18500')
) AS v(team_id,source_key,name,source_unit,source_amount,source_quantity,source_cost);
INSERT INTO ingredient_catalog(team_id,source_key,name,source_unit,source_amount,source_quantity,source_cost)
SELECT DISTINCT ON (s.team_id,s.identity_id) s.team_id,s.source_key,s.name,s.source_unit,s.source_amount,s.source_quantity,s.source_cost
FROM fitmeals_ingredient_source s
WHERE NOT EXISTS (SELECT 1 FROM ingredient_catalog i WHERE i.team_id=s.team_id
  AND (i.stock_identity_id=s.identity_id AND i.archived_at IS NULL OR i.source_key=s.source_key))
ORDER BY s.team_id,s.identity_id,s.source_key
ON CONFLICT(team_id,source_key) DO NOTHING;
INSERT INTO stock_import_identity_links(team_id,source_name,source_key,destination,record_id,source_values)
SELECT s.team_id,'FitMeals ingredients',s.source_key,'kitchen_ingredients',x.id,to_jsonb(s)
FROM fitmeals_ingredient_source s LEFT JOIN LATERAL (
  SELECT CASE WHEN count(*)=1 THEN min(i.id::text)::uuid END AS id FROM ingredient_catalog i
  WHERE i.team_id=s.team_id AND i.stock_identity_id=s.identity_id AND i.archived_at IS NULL
) x ON TRUE
ON CONFLICT DO NOTHING;
INSERT INTO kitchen_supply_register(team_id,source_key,name,brand,description,quantity_description,item_condition)
SELECT v.* FROM fitmeals_import_team team CROSS JOIN LATERAL (VALUES
(team.id,'fitmeals-supplies:2','MICROWAVE','POLYSTAR','15 LITRS','1','OLD'),
(team.id,'fitmeals-supplies:3','ELECTRIC GRIDLE','CINEMAX','DOUBLE','1','OLD'),
(team.id,'fitmeals-supplies:4','BLENDERS','BIOLOMIX','2200W','1','NEW'),
(team.id,'fitmeals-supplies:5','FOOD PROCESSOR','YONGQING','AT-030 1500W','1','NEW'),
(team.id,'fitmeals-supplies:6','MINI GRILL OVEN','BUCHIMIX','BA-600','1','NEW'),
(team.id,'fitmeals-supplies:7','ELECTRIC STOVE','GS','TABLE TOP 5 BURNER','1',''),
(team.id,'fitmeals-supplies:8','ELECTRIC OVEN','SCANFROST','4 TRAYS','1',''),
(team.id,'fitmeals-supplies:9','REFRIGIRATOR','HISENSE','GRAY','1','NEW'),
(team.id,'fitmeals-supplies:10','FLY ZAPPER','PROFESSIONAL','2 FLORISENCE','1','OLD'),
(team.id,'fitmeals-supplies:11','ELECTRIC RICE COOKER','LIANGJIANG','','1','NEW'),
(team.id,'fitmeals-supplies:12','STAND MIXER','BIOLOMIX','6 LTTRS','1','NEW'),
(team.id,'fitmeals-supplies:13','WOK','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:14','FRYING PANS','','STAINLESS STEEL','4','NEW'),
(team.id,'fitmeals-supplies:15','POTS','','STAINLESS STEEL','4','NEW'),
(team.id,'fitmeals-supplies:16','STRAINER POT','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:17','GRAITER','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:18','ELECTRIC KETTLE','LIANGJIANG','STAINLESS STEEL 1500W','1','NEW'),
(team.id,'fitmeals-supplies:19','SALAD SPINNER','','PLASTI C','1','NEW'),
(team.id,'fitmeals-supplies:20','CHOP BOARDS','','STAINLESS STEEL','SET OF 3','NEW'),
(team.id,'fitmeals-supplies:21','HAND POT HOLDER','','GREEN SILICON','1 PAIR','NEW'),
(team.id,'fitmeals-supplies:22','PLATE RACK','','BLACK METALIC','1 SET','NEW'),
(team.id,'fitmeals-supplies:23','HAND SCRAPER','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:24','CAKE PAN','','HEART SHAPE ALUMINUM','2','NEW'),
(team.id,'fitmeals-supplies:25','PLASTIC MOULD','','HEART SHAPE','SET PF 5','NEW'),
(team.id,'fitmeals-supplies:26','MEASUREMENT JUG','','500ML GLASS','1','NEW'),
(team.id,'fitmeals-supplies:27','WOODEN SPATULA','','SET','4PCS','NEW'),
(team.id,'fitmeals-supplies:28','DIGITAL SCALE','PROFESSIONAL','TABLE TOP 2KG','1','NEW'),
(team.id,'fitmeals-supplies:29','TONG','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:30','KITCHEN NAPKINS','','','14 PCS','NEW'),
(team.id,'fitmeals-supplies:31','MEASUREMENT CUPS','','STAINLESS STEEL BLACK','SET OF 4','NEW'),
(team.id,'fitmeals-supplies:32','MEASUREMENT SPOONS','','STAINLESS STEEL BLACK','SET OF 4','NEW'),
(team.id,'fitmeals-supplies:33','POTATO PILLER','','PLASTIC','1','NEW'),
(team.id,'fitmeals-supplies:34','HAND SIEVE','','PLASTIC CLOTH','1','NEW'),
(team.id,'fitmeals-supplies:35','GARLIC PRESS','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:36','DIAL SLICER','MANDOLINE','STAINLESS STEEL BLACK','1','NEW'),
(team.id,'fitmeals-supplies:37','VEGETABLE CUTTER','','PLASTIC','1','OLD'),
(team.id,'fitmeals-supplies:38','WIRE SEIVE','','STAINLESS STEEL','3','NEW'),
(team.id,'fitmeals-supplies:39','KNIVES SET','','PLASTIC HANDLES','1 CLEAVER, 2 CHEF KNIVES, 2 FISH KNIVES, 1 BONING KNIFE, 1 BREAD KNIFE, SHAPENER, 1 KITCHEN SISCORS, PAIRING KNIVES 2,  1 PASTA FORK',''),
(team.id,'fitmeals-supplies:40','BOWLS','','MEDIUM STAINLESS STEEL','SET OF 4','NEW'),
(team.id,'fitmeals-supplies:41','COLANDER','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:42','EGG SLICER','','PLASTIC','1','NEW'),
(team.id,'fitmeals-supplies:43','FUNNELS','','STAINLESS STEEL','SET OF 3','NEW'),
(team.id,'fitmeals-supplies:44','HAND WHISK','','STAINLESS STEEL','SET OF 3','NEW'),
(team.id,'fitmeals-supplies:45','FOOD THERMOMETER','','PLASTIC','3 PCS','NEW'),
(team.id,'fitmeals-supplies:46','CURVE POTATO MASH','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:47','TIN OPENER','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:48','ROLLING PIN','','WOODEN AND SILICON','2 PCS','NEW'),
(team.id,'fitmeals-supplies:49','CHOPPING BOARDS','','WOODEN','2 PCS','NEW'),
(team.id,'fitmeals-supplies:50','STORAGE BOWLS','','SMALL PLACTIC RECTANGULAR SET','3PCS AND 4PCS','NEW'),
(team.id,'fitmeals-supplies:51','EGG SEPERATOR','','PLASTIC','1','NEW'),
(team.id,'fitmeals-supplies:52','LIME SQUEEZE','','PLASTIC','1','NEW'),
(team.id,'fitmeals-supplies:53','STEAK HAMMER','','STAINLESS STEEL','1','NEW'),
(team.id,'fitmeals-supplies:54','SILICON BAKING SHEET','','ROUND 30 INCHES','1','NEW'),
(team.id,'fitmeals-supplies:55','CHEESE CLOTH','','WHITE','1','NEW'),
(team.id,'fitmeals-supplies:56','BAKING PAPPER','','20 MTRS','1','NEW'),
(team.id,'fitmeals-supplies:57','SQUEEZE BOTTLES','','MEDIUM WHITE','3','NEW'),
(team.id,'fitmeals-supplies:60','CUTLERY SET','ORCA','24 PIECES SET','2 PACKS','1 OPENED'),
(team.id,'fitmeals-supplies:61','TEA AND COFEE POTS','','WHITE','5','NEW'),
(team.id,'fitmeals-supplies:62','PASTA BOWL','','BLACK','10','NEW'),
(team.id,'fitmeals-supplies:63','PASTA BOWL','','WHITE','10','NEW'),
(team.id,'fitmeals-supplies:64','CASSEROLE DISH','','BLACK','10','NEW'),
(team.id,'fitmeals-supplies:65','CREAM SAUCERS','','WHITE','5','NEW'),
(team.id,'fitmeals-supplies:66','TEA CUPS AND SAUCER','','WHITE','5','NEW'),
(team.id,'fitmeals-supplies:67','SERVIETTE HOLDERS','','WHITE','6','NEW'),
(team.id,'fitmeals-supplies:68','SAUCE BOWL','','WHITE','10','NEW'),
(team.id,'fitmeals-supplies:69','WATER GLASS','LAV','','9','NEW'),
(team.id,'fitmeals-supplies:70','RECTANGULAR PLATES','','BLACK','10','NEW'),
(team.id,'fitmeals-supplies:71','RECTANGULAR PLATES','','WHITE','10','NEW'),
(team.id,'fitmeals-supplies:72','SQUARE PLATES','','BLACK','10','NEW'),
(team.id,'fitmeals-supplies:73','SQUARE PLATES','','WHITE','10','NEW')
) AS v(team_id,source_key,name,brand,description,quantity_description,item_condition)
ON CONFLICT(team_id,source_key) DO NOTHING;
CREATE TEMP TABLE fitmeals_inventory_source(
  sku text,name text,category text,location text,unit text,raw jsonb
) ON COMMIT DROP;
INSERT INTO fitmeals_inventory_source VALUES
('ING-101','Chicken Breast (Boneless)','Proteins','Walk-in Cooler','1.205kg','{"SKU":"ING-101","Ingredient Name":"Chicken Breast (Boneless)","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"1.205kg","Par Level":"5kg","On-Hand Stock":"1,205","Total Value":"₦63,865,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦53,000.00","Reorder Qty Needed":"1","Unit Quantity":"10kg"}'::jsonb),
('ING-102','Chicken Lap','Proteins','Walk-in Cooler','kg','{"SKU":"ING-102","Ingredient Name":"Chicken Lap","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"10","On-Hand Stock":"855","Total Value":"₦36,765,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦43,000.00","Reorder Qty Needed":"1","Unit Quantity":"10kg"}'::jsonb),
('ING-103','Steak Top Beef','Proteins','Walk-in Cooler','kg','{"SKU":"ING-103","Ingredient Name":"Steak Top Beef","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦9,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-104','Salmon','Proteins','Walk-in Cooler','kg','{"SKU":"ING-104","Ingredient Name":"Salmon","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"3.17kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦123,786.00","Reorder Qty Needed":"1","Unit Quantity":"1pack (3.17kg)"}'::jsonb),
('ING-128','Shrimps','Proteins','Walk-in Cooler','kg','{"SKU":"ING-128","Ingredient Name":"Shrimps","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,000","Total Value":"₦11,850,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦11,850.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-129','Chicken Sausage','Proteins','Walk-in Cooler','kg','{"SKU":"ING-129","Ingredient Name":"Chicken Sausage","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"10","On-Hand Stock":"770","Total Value":"₦5,005,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,500.00","Reorder Qty Needed":"5","Unit Quantity":"1 pack"}'::jsonb),
('ING-130','Turkey Ham','Proteins','Walk-in Cooler','kg','{"SKU":"ING-130","Ingredient Name":"Turkey Ham","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"10","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦6,800.00","Reorder Qty Needed":"5","Unit Quantity":"1 pack"}'::jsonb),
('ING-134','Turkey Bacon','Proteins','Walk-in Cooler','kg','{"SKU":"ING-134","Ingredient Name":"Turkey Bacon","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"10","On-Hand Stock":"170","Total Value":"₦1,156,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,800.00","Reorder Qty Needed":"5","Unit Quantity":"1 pack"}'::jsonb),
('ING-144','Chicken Wings','Proteins','Walk-in Cooler','kg','{"SKU":"ING-144","Ingredient Name":"Chicken Wings","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"60","On-Hand Stock":"1,450","Total Value":"₦72,500,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦50,000.00","Reorder Qty Needed":"1","Unit Quantity":"10kg"}'::jsonb),
('ING-162','Goat Meat','Proteins','Walk-in Cooler','kg','{"SKU":"ING-162","Ingredient Name":"Goat Meat","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦14,000.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-179','Prawns','Proteins','Walk-in Cooler','kg','{"SKU":"ING-179","Ingredient Name":"Prawns","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"2kg","On-Hand Stock":"1,000","Total Value":"₦21,000,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦21,000.00","Reorder Qty Needed":"3","Unit Quantity":"1kg"}'::jsonb),
('ING-180','Calamari','Proteins','Walk-in Cooler','kg','{"SKU":"ING-180","Ingredient Name":"Calamari","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"420","Total Value":"₦9,601,200.00","Stock Status":"In Stock","Unit Cost (₦)":"₦22,860.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-181','Tilapia Fish','Proteins','Walk-in Cooler','kg','{"SKU":"ING-181","Ingredient Name":"Tilapia Fish","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"4","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦7,000.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-182','Croaker Fish','Proteins','Walk-in Cooler','kg','{"SKU":"ING-182","Ingredient Name":"Croaker Fish","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"5","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦4,800.00","Reorder Qty Needed":"10","Unit Quantity":"1kg"}'::jsonb),
('ING-183','Stock Fish','Proteins','Dry Storage','kg','{"SKU":"ING-183","Ingredient Name":"Stock Fish","Category":"Proteins","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1","On-Hand Stock":"350","Total Value":"₦2,625,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦7,500.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-184','Crayfish','Proteins','Dry Storage','kg','{"SKU":"ING-184","Ingredient Name":"Crayfish","Category":"Proteins","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"875","Total Value":"₦5,250,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-105','Mackerel Fsh','Proteins','Walk-in Cooler','kg','{"SKU":"ING-105","Ingredient Name":"Mackerel Fsh","Category":"Proteins","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"2kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦9,000.00","Reorder Qty Needed":"5","Unit Quantity":"1kg"}'::jsonb),
('ING-106','Greek Yogurt (0% Fat)','Dairy & Eggs','Walk-in Cooler','kg','{"SKU":"ING-106","Ingredient Name":"Greek Yogurt (0% Fat)","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦4,500.00","Reorder Qty Needed":"","Unit Quantity":"500g"}'::jsonb),
('ING-126','Cheddar','Dairy & Eggs','Walk-in Cooler','kg','{"SKU":"ING-126","Ingredient Name":"Cheddar","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"500g","On-Hand Stock":"285","Total Value":"₦5,700,000.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦20,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-138','Parmesan Cheese','Dairy & Eggs','Walk-in Cooler','kg','{"SKU":"ING-138","Ingredient Name":"Parmesan Cheese","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"95","Total Value":"₦3,230,000.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦34,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-161','Liquid Milk','Dairy & Eggs','Walk-in Cooler','1','{"SKU":"ING-161","Ingredient Name":"Liquid Milk","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"1","Par Level":"10","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦200.00","Reorder Qty Needed":"24","Unit Quantity":"1"}'::jsonb),
('ING-167','Eggs','Dairy & Eggs','Walk-in Cooler','Crate (30ct)','{"SKU":"ING-167","Ingredient Name":"Eggs","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"Crate (30ct)","Par Level":"30","On-Hand Stock":"2,000","Total Value":"₦15,000,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦7,500.00","Reorder Qty Needed":"1","Unit Quantity":"30"}'::jsonb),
('ING-169','Portioned Butter','Dairy & Eggs','Walk-in Cooler','kg','{"SKU":"ING-169","Ingredient Name":"Portioned Butter","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"5","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦6,500.00","Reorder Qty Needed":"1","Unit Quantity":"1"}'::jsonb),
('ING-194','Cooking Butter','Dairy & Eggs','Walk-in Cooler','kg','{"SKU":"ING-194","Ingredient Name":"Cooking Butter","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"2","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦5,600.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-116','Panini Bread','Bakery','Dry Storage','Pack','{"SKU":"ING-116","Ingredient Name":"Panini Bread","Category":"Bakery","Storage Location":"Dry Storage","Unit of Measure":"Pack","Par Level":"3","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦1,200.00","Reorder Qty Needed":"5","Unit Quantity":""}'::jsonb),
('ING-107','Baby Spinach (Organic)','Produce','Walk-in Cooler','kg','{"SKU":"ING-107","Ingredient Name":"Baby Spinach (Organic)","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦1,500.00","Reorder Qty Needed":"","Unit Quantity":"100g"}'::jsonb),
('ING-108','Broccoli Florets','Produce','Walk-in Cooler','kg','{"SKU":"ING-108","Ingredient Name":"Broccoli Florets","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"500g","On-Hand Stock":"675","Total Value":"₦3,375,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦5,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-109','Sweet Potatoes','Produce','Dry Storage','kg','{"SKU":"ING-109","Ingredient Name":"Sweet Potatoes","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"2,800","Total Value":"₦3,640,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦1,300.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-110','Avocados','Produce','Dry Storage','Pack','{"SKU":"ING-110","Ingredient Name":"Avocados","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"Pack","Par Level":"2","On-Hand Stock":"475","Total Value":"₦712,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦1,500.00","Reorder Qty Needed":"5","Unit Quantity":"1"}'::jsonb),
('ING-117','Yellow Bell Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-117","Ingredient Name":"Yellow Bell Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,040","Total Value":"₦9,360,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦9,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-118','Red Bell Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-118","Ingredient Name":"Red Bell Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,020","Total Value":"₦9,180,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦9,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-119','Green Bell Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-119","Ingredient Name":"Green Bell Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,075","Total Value":"₦6,450,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-120','Tomatoes','Produce','Walk-in Cooler','kg','{"SKU":"ING-120","Ingredient Name":"Tomatoes","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"2kg","On-Hand Stock":"3,430","Total Value":"₦10,290,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"5","Unit Quantity":"1kg"}'::jsonb),
('ING-121','Cherry Tomatoes','Produce','Walk-in Cooler','kg','{"SKU":"ING-121","Ingredient Name":"Cherry Tomatoes","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"260","Total Value":"₦1,300,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦5,000.00","Reorder Qty Needed":"2","Unit Quantity":"200g"}'::jsonb),
('ING-122','Carrots','Produce','Walk-in Cooler','kg','{"SKU":"ING-122","Ingredient Name":"Carrots","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,025","Total Value":"₦2,562,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-123','Bok Choy','Produce','Walk-in Cooler','kg','{"SKU":"ING-123","Ingredient Name":"Bok Choy","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"590","Total Value":"₦0.00","Stock Status":"In Stock","Unit Cost (₦)":"₦0.00","Reorder Qty Needed":"","Unit Quantity":"100g"}'::jsonb),
('ING-132','Iceberg Lettuce','Produce','Walk-in Cooler','kg','{"SKU":"ING-132","Ingredient Name":"Iceberg Lettuce","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"500","Total Value":"₦6,500,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦13,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-133','Red Grapes','Produce','Walk-in Cooler','kg','{"SKU":"ING-133","Ingredient Name":"Red Grapes","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"500","Total Value":"₦3,250,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,500.00","Reorder Qty Needed":"1","Unit Quantity":"pack"}'::jsonb),
('ING-141','Fresh Parsley','Produce','Walk-in Cooler','kg','{"SKU":"ING-141","Ingredient Name":"Fresh Parsley","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"300","Total Value":"₦1,500,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦5,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-142','Fresh Cilantro','Produce','Walk-in Cooler','kg','{"SKU":"ING-142","Ingredient Name":"Fresh Cilantro","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"105","Total Value":"₦420,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,000.00","Reorder Qty Needed":"1","Unit Quantity":"500g"}'::jsonb),
('ING-143','Fresh Basil','Produce','Walk-in Cooler','kg','{"SKU":"ING-143","Ingredient Name":"Fresh Basil","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"130","Total Value":"₦325,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":"500g"}'::jsonb),
('ING-145','Fresh Ginger','Produce','Walk-in Cooler','kg','{"SKU":"ING-145","Ingredient Name":"Fresh Ginger","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"900","Total Value":"₦8,100,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦9,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-146','Fresh Garlic','Produce','Dry Storage','kg','{"SKU":"ING-146","Ingredient Name":"Fresh Garlic","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"855","Total Value":"₦3,420,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-147','Fresh Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-147","Ingredient Name":"Fresh Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,215","Total Value":"₦4,860,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-148','Fresh Thyme','Produce','Walk-in Cooler','kg','{"SKU":"ING-148","Ingredient Name":"Fresh Thyme","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"65","Total Value":"₦162,500.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":"100g"}'::jsonb),
('ING-151','Oranges','Produce','Walk-in Cooler','Pack','{"SKU":"ING-151","Ingredient Name":"Oranges","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"Pack","Par Level":"5","On-Hand Stock":"1,000","Total Value":"₦250,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦250.00","Reorder Qty Needed":"10","Unit Quantity":"1"}'::jsonb),
('ING-152','Fresh Mint','Produce','Walk-in Cooler','kg','{"SKU":"ING-152","Ingredient Name":"Fresh Mint","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦600.00","Reorder Qty Needed":"1","Unit Quantity":"100g"}'::jsonb),
('ING-153','Micro Greens','Produce','Walk-in Cooler','kg','{"SKU":"ING-153","Ingredient Name":"Micro Greens","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦14,500.00","Reorder Qty Needed":"2","Unit Quantity":"pack"}'::jsonb),
('ING-163','Onions','Produce','Dry Storage','kg','{"SKU":"ING-163","Ingredient Name":"Onions","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,220","Total Value":"₦2,440,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,000.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-166','Fresh Mushroom','Produce','Walk-in Cooler','kg','{"SKU":"ING-166","Ingredient Name":"Fresh Mushroom","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"520","Total Value":"₦0.00","Stock Status":"In Stock","Unit Cost (₦)":"₦0.00","Reorder Qty Needed":"","Unit Quantity":"100g"}'::jsonb),
('ING-172','Celery','Produce','Walk-in Cooler','kg','{"SKU":"ING-172","Ingredient Name":"Celery","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"300","Total Value":"₦750,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":"100g"}'::jsonb),
('ING-173','Sweet Corn','Produce','Walk-in Cooler','kg','{"SKU":"ING-173","Ingredient Name":"Sweet Corn","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"500g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"2","Unit Quantity":"500g"}'::jsonb),
('ING-175','Green Leaf Efor','Produce','Walk-in Cooler','kg','{"SKU":"ING-175","Ingredient Name":"Green Leaf Efor","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"1,100","Total Value":"₦1,650,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦1,500.00","Reorder Qty Needed":"2","Unit Quantity":"bunch"}'::jsonb),
('ING-176','Tatashe Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-176","Ingredient Name":"Tatashe Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"800","Total Value":"₦2,400,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-177','Shobo Pepper','Produce','Walk-in Cooler','kg','{"SKU":"ING-177","Ingredient Name":"Shobo Pepper","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"585","Total Value":"₦2,340,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,000.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-178','Okro','Produce','Walk-in Cooler','kg','{"SKU":"ING-178","Ingredient Name":"Okro","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,215","Total Value":"₦1,822,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦1,500.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-187','Plantain','Produce','Dry Storage','Pack','{"SKU":"ING-187","Ingredient Name":"Plantain","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"Pack","Par Level":"1","On-Hand Stock":"7,800","Total Value":"₦66,300,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦8,500.00","Reorder Qty Needed":"1","Unit Quantity":"1 bunch"}'::jsonb),
('ING-188','Yam','Produce','Dry Storage','kg','{"SKU":"ING-188","Ingredient Name":"Yam","Category":"Produce","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1","On-Hand Stock":"4,985","Total Value":"₦18,943,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,800.00","Reorder Qty Needed":"2","Unit Quantity":"1"}'::jsonb),
('ING-195','Strawberry','Produce','Walk-in Cooler','kg','{"SKU":"ING-195","Ingredient Name":"Strawberry","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"245","Total Value":"₦1,225,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦5,000.00","Reorder Qty Needed":"1","Unit Quantity":"pack"}'::jsonb),
('ING-196','Blueberry','Produce','Walk-in Cooler','kg','{"SKU":"ING-196","Ingredient Name":"Blueberry","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"135","Total Value":"₦742,500.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦5,500.00","Reorder Qty Needed":"1","Unit Quantity":"pack"}'::jsonb),
('ING-124','Chicken Seasoning','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-124","Ingredient Name":"Chicken Seasoning","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"2","Unit Quantity":"1kg"}'::jsonb),
('ING-127','Black Peppercorns','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-127","Ingredient Name":"Black Peppercorns","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦4,500.00","Reorder Qty Needed":"1","Unit Quantity":"100g"}'::jsonb),
('ING-139','White Pepper','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-139","Ingredient Name":"White Pepper","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"125","Total Value":"₦312,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"2","Unit Quantity":"100g"}'::jsonb),
('ING-149','Dried Thyme','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-149","Ingredient Name":"Dried Thyme","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":"50g"}'::jsonb),
('ING-155','Cumin','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-155","Ingredient Name":"Cumin","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-156','Italian Spice','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-156","Ingredient Name":"Italian Spice","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"70","Total Value":"₦210,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-157','Cajun Seasoning','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-157","Ingredient Name":"Cajun Seasoning","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"225","Total Value":"₦585,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,600.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-158','Paprika','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-158","Ingredient Name":"Paprika","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"125","Total Value":"₦375,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-159','Salt','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-159","Ingredient Name":"Salt","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦600.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-160','Cinnamon','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-160","Ingredient Name":"Cinnamon","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"25","Total Value":"₦75,000.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-164','Beef Seasoning','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-164","Ingredient Name":"Beef Seasoning","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"2","Unit Quantity":""}'::jsonb),
('ING-165','Crayfish Seasoning','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-165","Ingredient Name":"Crayfish Seasoning","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦4,200.00","Reorder Qty Needed":"2","Unit Quantity":""}'::jsonb),
('ING-174','Bay Leaf','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-174","Ingredient Name":"Bay Leaf","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"140","Total Value":"₦280,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,000.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-186','Locust Beans (Iru)','Spices & Seasonings','Walk-in Cooler','kg','{"SKU":"ING-186","Ingredient Name":"Locust Beans (Iru)","Category":"Spices & Seasonings","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"175","Total Value":"₦437,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-193','Curry Powder','Spices & Seasonings','Dry Storage','kg','{"SKU":"ING-193","Ingredient Name":"Curry Powder","Category":"Spices & Seasonings","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"530","Total Value":"₦1,431,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,700.00","Reorder Qty Needed":"1","Unit Quantity":"85g"}'::jsonb),
('ING-113','Extra Virgin Olive Oil','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-113","Ingredient Name":"Extra Virgin Olive Oil","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"1 litre","On-Hand Stock":"1,900","Total Value":"₦55,100,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦29,000.00","Reorder Qty Needed":"1","Unit Quantity":"1 litre"}'::jsonb),
('ING-115','Raw Almonds','Pantry & Oils','Dry Storage','kg','{"SKU":"ING-115","Ingredient Name":"Raw Almonds","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"0","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"","Unit Quantity":"250g"}'::jsonb),
('ING-125','Honey','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-125","Ingredient Name":"Honey","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"200ml","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,500.00","Reorder Qty Needed":"2","Unit Quantity":""}'::jsonb),
('ING-131','Lemon Juice','Pantry & Oils','Walk-in Cooler','Liter','{"SKU":"ING-131","Ingredient Name":"Lemon Juice","Category":"Pantry & Oils","Storage Location":"Walk-in Cooler","Unit of Measure":"Liter","Par Level":"1 litre","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦9,500.00","Reorder Qty Needed":"","Unit Quantity":"1 litre"}'::jsonb),
('ING-136','Yellow Mustard','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-136","Ingredient Name":"Yellow Mustard","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"100g","On-Hand Stock":"600","Total Value":"₦3,300,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦5,500.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-150','Dark Soy Sauce','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-150","Ingredient Name":"Dark Soy Sauce","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"200ml","On-Hand Stock":"315","Total Value":"₦819,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,600.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-185','Palm Oil','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-185","Ingredient Name":"Palm Oil","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"1 litre","On-Hand Stock":"3,660","Total Value":"₦60,390,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦16,500.00","Reorder Qty Needed":"","Unit Quantity":"5ltr"}'::jsonb),
('ING-189','Sesame Oil','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-189","Ingredient Name":"Sesame Oil","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"100ml","On-Hand Stock":"300","Total Value":"₦780,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,600.00","Reorder Qty Needed":"2","Unit Quantity":""}'::jsonb),
('ING-190','Oyster Sauce','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-190","Ingredient Name":"Oyster Sauce","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"500ml","On-Hand Stock":"345","Total Value":"₦966,000.00","Stock Status":"Low Stock","Unit Cost (₦)":"₦2,800.00","Reorder Qty Needed":"2","Unit Quantity":""}'::jsonb),
('ING-191','Tomato Paste','Pantry & Oils','Dry Storage','kg','{"SKU":"ING-191","Ingredient Name":"Tomato Paste","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦1,600.00","Reorder Qty Needed":"12","Unit Quantity":"400g"}'::jsonb),
('ING-192','Vegetable Oil','Pantry & Oils','Dry Storage','Liter','{"SKU":"ING-192","Ingredient Name":"Vegetable Oil","Category":"Pantry & Oils","Storage Location":"Dry Storage","Unit of Measure":"Liter","Par Level":"1 litre","On-Hand Stock":"2,905","Total Value":"₦348,600,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦120,000.00","Reorder Qty Needed":"1","Unit Quantity":"25ltr"}'::jsonb),
('ING-111','Organic Quinoa','Grains & Dry Goods','Dry Storage','g','{"SKU":"ING-111","Ingredient Name":"Organic Quinoa","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"g","Par Level":"300g","On-Hand Stock":"2,070","Total Value":"₦37,260,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦18,000.00","Reorder Qty Needed":"1","Unit Quantity":"300g"}'::jsonb),
('ING-135','Brown Sugar','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-135","Ingredient Name":"Brown Sugar","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦6,500.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-137','Chickpeas','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-137","Ingredient Name":"Chickpeas","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"500g","On-Hand Stock":"510","Total Value":"₦2,295,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,500.00","Reorder Qty Needed":"1","Unit Quantity":"500g"}'::jsonb),
('ING-140','White Sesame Seeds','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-140","Ingredient Name":"White Sesame Seeds","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"50g","On-Hand Stock":"255","Total Value":"₦637,500.00","Stock Status":"In Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":""}'::jsonb),
('ING-154','Dried Fruits','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-154","Ingredient Name":"Dried Fruits","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦0.00","Reorder Qty Needed":"","Unit Quantity":"100g"}'::jsonb),
('ING-168','Butter Beans','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-168","Ingredient Name":"Butter Beans","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"200g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦2,500.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-170','Flour','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-170","Ingredient Name":"Flour","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"500g","On-Hand Stock":"1,140","Total Value":"₦2,052,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦1,800.00","Reorder Qty Needed":"1","Unit Quantity":"1kg"}'::jsonb),
('ING-171','Corn Starch','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-171","Ingredient Name":"Corn Starch","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"100g","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦1,600.00","Reorder Qty Needed":"1","Unit Quantity":"1 pack"}'::jsonb),
('ING-197','Basmati Rice','Grains & Dry Goods','Dry Storage','kg','{"SKU":"ING-197","Ingredient Name":"Basmati Rice","Category":"Grains & Dry Goods","Storage Location":"Dry Storage","Unit of Measure":"kg","Par Level":"5kg","On-Hand Stock":"5,050","Total Value":"₦93,425,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦18,500.00","Reorder Qty Needed":"1","Unit Quantity":"5kg"}'::jsonb),
('ING-198','Radish','Produce','Walk-in Cooler','pack','{"SKU":"ING-198","Ingredient Name":"Radish","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"pack","Par Level":"200","On-Hand Stock":"230","Total Value":"₦690,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":"1"}'::jsonb),
('ING-199','Fresh Dill','Produce','Walk-in Cooler','Pack','{"SKU":"ING-199","Ingredient Name":"Fresh Dill","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"Pack","Par Level":"200","On-Hand Stock":"0","Total Value":"₦0.00","Stock Status":"Out of Stock","Unit Cost (₦)":"₦3,000.00","Reorder Qty Needed":"1","Unit Quantity":"1"}'::jsonb),
('ING-200','Beetroot','Produce','Walk-in Cooler','kg','{"SKU":"ING-200","Ingredient Name":"Beetroot","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1","On-Hand Stock":"1,050","Total Value":"₦4,200,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦4,000.00","Reorder Qty Needed":"0","Unit Quantity":"1kg"}'::jsonb),
('ING-201','Cooking Cream','Dairy & Eggs','Walk-in Cooler','Liter','{"SKU":"ING-201","Ingredient Name":"Cooking Cream","Category":"Dairy & Eggs","Storage Location":"Walk-in Cooler","Unit of Measure":"Liter","Par Level":"1ltr","On-Hand Stock":"1,060","Total Value":"₦9,010,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦8,500.00","Reorder Qty Needed":"0","Unit Quantity":"1"}'::jsonb),
('ING-202','Fresh Lemon','Produce','Walk-in Cooler','kg','{"SKU":"ING-202","Ingredient Name":"Fresh Lemon","Category":"Produce","Storage Location":"Walk-in Cooler","Unit of Measure":"kg","Par Level":"1kg","On-Hand Stock":"1,985","Total Value":"₦11,910,000.00","Stock Status":"In Stock","Unit Cost (₦)":"₦6,000.00","Reorder Qty Needed":"0","Unit Quantity":"1kg"}'::jsonb);
ALTER TABLE fitmeals_inventory_source ADD COLUMN identity_id UUID;
UPDATE fitmeals_inventory_source s SET identity_id=mystock_resolve_stock_identity(team.id,s.name)
FROM fitmeals_import_team team;
WITH added AS (
  INSERT INTO inventory_items(team_id,special_id,item_name,category,storage_location,unit,count_unit)
  SELECT DISTINCT ON (s.identity_id) team.id,s.sku,s.name,NULLIF(s.category,''),NULLIF(s.location,''),
    CASE lower(s.unit) WHEN 'kg' THEN 'kg' WHEN 'g' THEN 'g' WHEN 'liter' THEN 'litre' ELSE NULL END,
    CASE lower(s.unit) WHEN 'pack' THEN 'pack' ELSE 'pieces' END
  FROM fitmeals_inventory_source s CROSS JOIN fitmeals_import_team team
  WHERE NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.team_id=team.id
    AND (i.special_id=s.sku OR i.stock_identity_id=s.identity_id AND i.archived_at IS NULL))
  ORDER BY s.identity_id,s.sku
  ON CONFLICT(team_id,special_id) DO NOTHING
  RETURNING id,team_id
)
INSERT INTO inventory_activity_events(team_id,item_id,event_type,notes)
SELECT team_id,id,'item_added','FitMeals inventory import' FROM added;
INSERT INTO stock_import_identity_links(team_id,source_name,source_key,destination,record_id,source_values)
SELECT team.id,'FitMeals inventory',s.sku,'main_inventory',x.id,to_jsonb(s)
FROM fitmeals_inventory_source s CROSS JOIN fitmeals_import_team team
LEFT JOIN LATERAL (SELECT CASE WHEN count(*)=1 THEN min(i.id::text)::uuid END AS id
  FROM inventory_items i WHERE i.team_id=team.id AND i.stock_identity_id=s.identity_id AND i.archived_at IS NULL
  AND coalesce(i.storage_location,'')=coalesce(s.location,'')) x ON TRUE
ON CONFLICT DO NOTHING;
-- Preserve existing balances, prices and locations. Attach source data only to matching SKUs and names.
UPDATE inventory_items i SET storage_location=NULLIF(s.location,'')
FROM fitmeals_inventory_source s,fitmeals_import_team team
WHERE i.team_id=team.id AND i.special_id=s.sku AND lower(trim(i.item_name))=lower(trim(s.name))
  AND i.storage_location IS NULL;
INSERT INTO inventory_import_details(item_id,source_name,source_values)
SELECT i.id,'FITMEALS INVENTORY - Inventory Stock.csv',s.raw
FROM inventory_items i JOIN fitmeals_import_team team ON team.id=i.team_id
JOIN fitmeals_inventory_source s ON s.sku=i.special_id AND lower(trim(s.name))=lower(trim(i.item_name))
ON CONFLICT(item_id) DO NOTHING;
COMMIT;

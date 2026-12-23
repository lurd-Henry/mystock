-- Replace active kitchen supplies for ONE restaurant.
-- Replace the zero UUID below with your restaurant's teams.id before running.
BEGIN;
CREATE TEMP TABLE replacement_team(id uuid NOT NULL) ON COMMIT DROP;
INSERT INTO replacement_team VALUES ('00000000-0000-0000-0000-000000000000');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM teams WHERE id=(SELECT id FROM replacement_team)) THEN
    RAISE EXCEPTION 'Set replacement_team to an existing teams.id first';
  END IF;
END $$;
CREATE TEMP TABLE replacement_supplies (
  source_key text, name text, brand text, description text, quantity_description text
) ON COMMIT DROP;
INSERT INTO replacement_supplies VALUES
  ('fitmeals-replacement:001','MICROWAVE','POLYSTAR','15 LITRS','1'),
  ('fitmeals-replacement:002','ELECTRIC GRIDLE','CINEMAX','DOUBLE','1'),
  ('fitmeals-replacement:003','BLENDERS','BIOLOMIX','2200W','1'),
  ('fitmeals-replacement:004','FOOD PROCESSOR','YONGQING','AT-030 1500W','1'),
  ('fitmeals-replacement:005','MINI GRILL OVEN','BUCHIMIX','BA-600','1'),
  ('fitmeals-replacement:006','ELECTRIC STOVE','GS','TABLE TOP 5 BURNER','1'),
  ('fitmeals-replacement:007','ELECTRIC OVEN','SCANFROST','4 TRAYS','1'),
  ('fitmeals-replacement:008','REFRIGIRATOR','HISENSE','GRAY','1'),
  ('fitmeals-replacement:009','FLY ZAPPER','PROFESSIONAL','2 FLORISENCE','1'),
  ('fitmeals-replacement:010','ELECTRIC RICE COOKER','LIANGJIANG',NULL,'1'),
  ('fitmeals-replacement:011','STAND MIXER','BIOLOMIX','6 LTTRS','1'),
  ('fitmeals-replacement:012','WOK',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:013','FRYING PANS',NULL,'STAINLESS STEEL','4'),
  ('fitmeals-replacement:014','POTS',NULL,'STAINLESS STEEL','4'),
  ('fitmeals-replacement:015','STRAINER POT',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:016','GRAITER',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:017','ELECTRIC KETTLE','LIANGJIANG','STAINLESS STEEL 1500W','1'),
  ('fitmeals-replacement:018','SALAD SPINNER',NULL,'PLASTI C','1'),
  ('fitmeals-replacement:019','CHOP BOARDS',NULL,'STAINLESS STEEL','SET OF 3'),
  ('fitmeals-replacement:020','HAND POT HOLDER',NULL,'GREEN SILICON','1 PAIR'),
  ('fitmeals-replacement:021','PLATE RACK',NULL,'BLACK METALIC','1 SET'),
  ('fitmeals-replacement:022','HAND SCRAPER',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:023','CAKE PAN',NULL,'HEART SHAPE ALUMINUM','2'),
  ('fitmeals-replacement:024','PLASTIC MOULD',NULL,'HEART SHAPE','SET PF 5'),
  ('fitmeals-replacement:025','MEASUREMENT JUG',NULL,'500ML GLASS','1'),
  ('fitmeals-replacement:026','WOODEN SPATULA',NULL,'SET','4PCS'),
  ('fitmeals-replacement:027','DIGITAL SCALE','PROFESSIONAL','TABLE TOP 2KG','1'),
  ('fitmeals-replacement:028','TONG',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:029','KITCHEN NAPKINS',NULL,NULL,'14 PCS'),
  ('fitmeals-replacement:030','MEASUREMENT CUPS',NULL,'STAINLESS STEEL BLACK','SET OF 4'),
  ('fitmeals-replacement:031','MEASUREMENT SPOONS',NULL,'STAINLESS STEEL BLACK','SET OF 4'),
  ('fitmeals-replacement:032','POTATO PILLER',NULL,'PLASTIC','1'),
  ('fitmeals-replacement:033','HAND SIEVE',NULL,'PLASTIC CLOTH','1'),
  ('fitmeals-replacement:034','GARLIC PRESS',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:035','DIAL SLICER','MANDOLINE','STAINLESS STEEL BLACK','1'),
  ('fitmeals-replacement:036','VEGETABLE CUTTER',NULL,'PLASTIC','1'),
  ('fitmeals-replacement:037','WIRE SEIVE',NULL,'STAINLESS STEEL','3'),
  ('fitmeals-replacement:038','KNIVES SET',NULL,'PLASTIC HANDLES','1 CLEAVER, 2 CHEF KNIVES, 2 FISH KNIVES, 1 BONING KNIFE, 1 BREAD KNIFE, SHAPENER, 1 KITCHEN SISCORS, PAIRING KNIVES 2,  1 PASTA FORK'),
  ('fitmeals-replacement:039','BOWLS',NULL,'MEDIUM STAINLESS STEEL','SET OF 4'),
  ('fitmeals-replacement:040','COLANDER',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:041','EGG SLICER',NULL,'PLASTIC','1'),
  ('fitmeals-replacement:042','FUNNELS',NULL,'STAINLESS STEEL','SET OF 3'),
  ('fitmeals-replacement:043','HAND WHISK',NULL,'STAINLESS STEEL','SET OF 3'),
  ('fitmeals-replacement:044','FOOD THERMOMETER',NULL,'PLASTIC','3 PCS'),
  ('fitmeals-replacement:045','CURVE POTATO MASH',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:046','TIN OPENER',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:047','ROLLING PIN',NULL,'WOODEN AND SILICON','2 PCS'),
  ('fitmeals-replacement:048','CHOPPING BOARDS',NULL,'WOODEN','2 PCS'),
  ('fitmeals-replacement:049','STORAGE BOWLS',NULL,'SMALL PLACTIC RECTANGULAR SET','3PCS AND 4PCS'),
  ('fitmeals-replacement:050','EGG SEPERATOR',NULL,'PLASTIC','1'),
  ('fitmeals-replacement:051','LIME SQUEEZE',NULL,'PLASTIC','1'),
  ('fitmeals-replacement:052','STEAK HAMMER',NULL,'STAINLESS STEEL','1'),
  ('fitmeals-replacement:053','SILICON BAKING SHEET',NULL,'ROUND 30 INCHES','1'),
  ('fitmeals-replacement:054','CHEESE CLOTH',NULL,'WHITE','1'),
  ('fitmeals-replacement:055','BAKING PAPPER',NULL,'20 MTRS','1'),
  ('fitmeals-replacement:056','SQUEEZE BOTTLES',NULL,'MEDIUM WHITE','3'),
  ('fitmeals-replacement:057','CUTLERY SET','ORCA','24 PIECES SET','2 PACKS'),
  ('fitmeals-replacement:058','TEA AND COFEE POTS',NULL,'WHITE','5'),
  ('fitmeals-replacement:059','PASTA BOWL',NULL,'BLACK','10'),
  ('fitmeals-replacement:060','PASTA BOWL',NULL,'WHITE','10'),
  ('fitmeals-replacement:061','CASSEROLE DISH',NULL,'BLACK','10'),
  ('fitmeals-replacement:062','CREAM SAUCERS',NULL,'WHITE','5'),
  ('fitmeals-replacement:063','TEA CUPS AND SAUCER',NULL,'WHITE','5'),
  ('fitmeals-replacement:064','SERVIETTE HOLDERS',NULL,'WHITE','6'),
  ('fitmeals-replacement:065','SAUCE BOWL',NULL,'WHITE','10'),
  ('fitmeals-replacement:066','WATER GLASS','LAV',NULL,'9'),
  ('fitmeals-replacement:067','RECTANGULAR PLATES',NULL,'BLACK','10'),
  ('fitmeals-replacement:068','RECTANGULAR PLATES',NULL,'WHITE','10'),
  ('fitmeals-replacement:069','SQUARE PLATES',NULL,'BLACK','10'),
  ('fitmeals-replacement:070','SQUARE PLATES',NULL,'WHITE','10');

-- Retain previous records for historical references.
UPDATE kitchen_supply_register SET archived_at=NOW()
WHERE team_id=(SELECT id FROM replacement_team) AND archived_at IS NULL;

INSERT INTO kitchen_supply_register
  (team_id,source_key,name,brand,description,quantity_description,item_condition,available_quantity,stock_unit,archived_at)
SELECT t.id,s.source_key,s.name,s.brand,s.description,s.quantity_description,NULL,
  CASE WHEN s.quantity_description ~ '^[0-9]{1,9}$' THEN s.quantity_description::numeric END,
  CASE WHEN s.quantity_description ~ '^[0-9]{1,9}$' THEN 'pieces' END,NULL
FROM replacement_supplies s CROSS JOIN replacement_team t
ON CONFLICT (team_id,source_key) DO UPDATE SET
  name=EXCLUDED.name,brand=EXCLUDED.brand,description=EXCLUDED.description,
  quantity_description=EXCLUDED.quantity_description,item_condition=NULL,
  available_quantity=EXCLUDED.available_quantity,stock_unit=EXCLUDED.stock_unit,archived_at=NULL;
SELECT COUNT(*) AS active_supplies FROM kitchen_supply_register
WHERE team_id=(SELECT id FROM replacement_team) AND archived_at IS NULL;
COMMIT;


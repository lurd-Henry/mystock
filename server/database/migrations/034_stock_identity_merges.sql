-- Keep original rows and their foreign keys for historical transactions.
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS merged_into_id UUID REFERENCES inventory_items(id),
  ADD COLUMN IF NOT EXISTS merged_at TIMESTAMPTZ;
ALTER TABLE ingredient_catalog ADD COLUMN IF NOT EXISTS merged_into_id UUID REFERENCES ingredient_catalog(id),
  ADD COLUMN IF NOT EXISTS merged_at TIMESTAMPTZ;
ALTER TABLE ingredient_stock_movements DROP CONSTRAINT IF EXISTS ingredient_stock_movements_action_check;
ALTER TABLE ingredient_stock_movements ADD CONSTRAINT ingredient_stock_movements_action_check
  CHECK (action IN ('opening','restock','deduction','spoilage','archive','merge'));
CREATE TABLE IF NOT EXISTS stock_identity_merges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  destination TEXT NOT NULL CHECK (destination IN ('main_inventory','kitchen_ingredients')),
  source_id UUID NOT NULL,
  target_id UUID NOT NULL,
  source_snapshot JSONB NOT NULL,
  target_snapshot JSONB NOT NULL,
  resulting_snapshot JSONB NOT NULL,
  merged_by UUID NOT NULL REFERENCES users(id),
  merged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(team_id,destination,source_id)
);

-- Guard new active records while allowing pre-existing duplicates to be
-- reviewed and merged. Preserve preparation words for physical product identity.
CREATE OR REPLACE FUNCTION mystock_stock_name_key(value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE words text[]; last_word text; n integer;
BEGIN
  words := regexp_split_to_array(trim(regexp_replace(lower(normalize(coalesce(value,''), NFKC)), '[^[:alnum:]]+', ' ', 'g')), '[[:space:]]+');
  n := array_length(words,1);
  IF n IS NULL THEN RETURN ''; END IF;
  last_word := words[n];
  last_word := CASE last_word
    WHEN 'crabs' THEN 'crab' WHEN 'prawns' THEN 'prawn' WHEN 'laps' THEN 'lap'
    WHEN 'chickens' THEN 'chicken' WHEN 'tomatoes' THEN 'tomato' WHEN 'potatoes' THEN 'potato'
    WHEN 'onions' THEN 'onion' WHEN 'eggs' THEN 'egg' WHEN 'carrots' THEN 'carrot'
    WHEN 'bananas' THEN 'banana' WHEN 'lemons' THEN 'lemon' WHEN 'limes' THEN 'lime'
    WHEN 'peppers' THEN 'pepper' WHEN 'mushrooms' THEN 'mushroom'
    ELSE CASE WHEN length(last_word)>4 AND right(last_word,1)='s' AND right(last_word,2) NOT IN ('ss','us','is')
      THEN left(last_word,length(last_word)-1) ELSE last_word END END;
  words[n] := last_word;
  RETURN array_to_string(words,' ');
END $$;

-- One identity can have separate physical balances in each destination.
CREATE TABLE IF NOT EXISTS stock_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  name_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  merged_into_id UUID REFERENCES stock_identities(id),
  UNIQUE(team_id,name_key)
);
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS stock_identity_id UUID REFERENCES stock_identities(id);
ALTER TABLE ingredient_catalog ADD COLUMN IF NOT EXISTS stock_identity_id UUID REFERENCES stock_identities(id);
CREATE TABLE IF NOT EXISTS stock_import_identity_links (
  team_id UUID NOT NULL REFERENCES teams(id),
  source_name TEXT NOT NULL,
  source_key TEXT NOT NULL,
  destination TEXT NOT NULL,
  record_id UUID,
  source_values JSONB NOT NULL,
  PRIMARY KEY(team_id,source_name,source_key,destination)
);
CREATE OR REPLACE FUNCTION mystock_resolve_stock_identity(team uuid, title text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE k text; display text; result uuid;
BEGIN
  k := mystock_stock_name_key(title);
  SELECT canonical_name INTO display FROM ingredient_aliases
    WHERE team_id=team AND mystock_stock_name_key(alias)=k LIMIT 1;
  display := coalesce(display,title);
  k := mystock_stock_name_key(display);
  INSERT INTO stock_identities(team_id,name_key,display_name) VALUES(team,k,display)
    ON CONFLICT(team_id,name_key) DO NOTHING;
  SELECT coalesce(merged_into_id,id) INTO result FROM stock_identities WHERE team_id=team AND name_key=k;
  RETURN result;
END $$;
CREATE OR REPLACE FUNCTION mystock_link_stock_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='inventory_items' THEN
    NEW.stock_identity_id := mystock_resolve_stock_identity(NEW.team_id,NEW.item_name);
  ELSE
    NEW.stock_identity_id := mystock_resolve_stock_identity(NEW.team_id,NEW.name);
  END IF;
  RETURN NEW;
END $$;
UPDATE inventory_items SET stock_identity_id=mystock_resolve_stock_identity(team_id,item_name)
  WHERE stock_identity_id IS NULL;
UPDATE ingredient_catalog SET stock_identity_id=mystock_resolve_stock_identity(team_id,name)
  WHERE stock_identity_id IS NULL;
UPDATE stock_identities s SET display_name=n.name FROM (
  SELECT DISTINCT ON (identity_id) identity_id,name FROM (
    SELECT stock_identity_id AS identity_id,item_name AS name FROM inventory_items
    UNION ALL SELECT stock_identity_id,name FROM ingredient_catalog
  ) names JOIN stock_identities i ON i.id=names.identity_id
  ORDER BY identity_id,(lower(trim(name))=i.name_key) DESC,length(name),name
) n WHERE s.id=n.identity_id AND s.merged_into_id IS NULL;
DROP TRIGGER IF EXISTS mystock_inventory_identity_link ON inventory_items;
CREATE TRIGGER mystock_inventory_identity_link BEFORE INSERT OR UPDATE OF item_name ON inventory_items
  FOR EACH ROW EXECUTE FUNCTION mystock_link_stock_identity();
DROP TRIGGER IF EXISTS mystock_ingredient_identity_link ON ingredient_catalog;
CREATE TRIGGER mystock_ingredient_identity_link BEFORE INSERT OR UPDATE OF name ON ingredient_catalog
  FOR EACH ROW EXECUTE FUNCTION mystock_link_stock_identity();
CREATE OR REPLACE FUNCTION mystock_guard_stock_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE dest text; k text; canonical text; found_id uuid;
BEGIN
  IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='inventory_items' THEN
    dest := 'main_inventory'; k := mystock_stock_name_key(NEW.item_name);
    -- Let the existing SKU uniqueness constraint handle idempotent imports.
    IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM inventory_items WHERE team_id=NEW.team_id AND special_id=NEW.special_id)
      THEN RETURN NEW; END IF;
  ELSE
    dest := 'kitchen_ingredients'; k := mystock_stock_name_key(NEW.name);
    IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM ingredient_catalog WHERE team_id=NEW.team_id AND source_key=NEW.source_key)
      THEN RETURN NEW; END IF;
  END IF;
  IF k='' THEN RAISE EXCEPTION 'Stock name is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.team_id::text || ':stock-destination:all',0));
  SELECT mystock_stock_name_key(canonical_name) INTO canonical FROM ingredient_aliases
    WHERE team_id=NEW.team_id AND mystock_stock_name_key(alias)=k LIMIT 1;
  k := coalesce(canonical,k);
  IF dest='main_inventory' THEN
    SELECT i.id INTO found_id FROM inventory_items i LEFT JOIN ingredient_aliases a
      ON a.team_id=i.team_id AND mystock_stock_name_key(a.alias)=mystock_stock_name_key(i.item_name)
      WHERE i.team_id=NEW.team_id AND i.archived_at IS NULL AND i.id<>NEW.id
      AND coalesce(mystock_stock_name_key(a.canonical_name),mystock_stock_name_key(i.item_name))=k LIMIT 1;
  ELSE
    SELECT i.id INTO found_id FROM ingredient_catalog i LEFT JOIN ingredient_aliases a
      ON a.team_id=i.team_id AND mystock_stock_name_key(a.alias)=mystock_stock_name_key(i.name)
      WHERE i.team_id=NEW.team_id AND i.archived_at IS NULL AND i.id<>NEW.id
      AND coalesce(mystock_stock_name_key(a.canonical_name),mystock_stock_name_key(i.name))=k LIMIT 1;
  END IF;
  IF found_id IS NOT NULL THEN RAISE EXCEPTION 'An active stock record already uses this identity' USING ERRCODE='23505'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mystock_inventory_identity_guard ON inventory_items;
CREATE TRIGGER mystock_inventory_identity_guard BEFORE INSERT OR UPDATE OF item_name ON inventory_items
  FOR EACH ROW EXECUTE FUNCTION mystock_guard_stock_identity();
DROP TRIGGER IF EXISTS mystock_ingredient_identity_guard ON ingredient_catalog;
CREATE TRIGGER mystock_ingredient_identity_guard BEFORE INSERT OR UPDATE OF name ON ingredient_catalog
  FOR EACH ROW EXECUTE FUNCTION mystock_guard_stock_identity();

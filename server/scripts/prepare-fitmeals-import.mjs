import { readFile, writeFile } from 'node:fs/promises';

// Usage: node scripts/prepare-fitmeals-import.mjs ingredients.csv supplies.csv inventory.csv output.sql
function parseCsv(text) {
  const rows=[];let row=[],field='',quoted=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(c==='"')quoted=false;
      else field+=c;
    }else if(c==='"'&&!field)quoted=true;
    else if(c===','){row.push(field);field='';}
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(field);rows.push(row);row=[];field='';
    }else field+=c;
  }
  if(quoted)throw new Error('Unclosed CSV quote.');
  if(field||row.length){row.push(field);rows.push(row);}
  return rows;
}
const sql = value => value==null ? 'NULL' : "'"+String(value).replace(/'/g,"''")+"'";
const clean = value => String(value||'').trim();
function records(rows,headerIndex) {
  const headers=rows[headerIndex].map(clean);
  return rows.slice(headerIndex+1).map((row,index)=>({
    line:headerIndex+index+2,
    data:Object.fromEntries(headers.filter(Boolean).map(key=>[key,clean(row[headers.indexOf(key)])]))
  }));
}
const [ingredientPath,supplyPath,inventoryPath,out]=process.argv.slice(2);
if(!out)throw new Error('Provide ingredients, supplies, inventory and output paths.');
const [ingredientRows,supplyRows,inventoryRows]=await Promise.all(
  [ingredientPath,supplyPath,inventoryPath].map(async p=>parseCsv(await readFile(p,'utf8'))));
const inventoryHeader=inventoryRows.findIndex(r=>r.some(c=>clean(c)==='SKU')&&r.some(c=>clean(c)==='Ingredient Name'));
if(inventoryHeader<0)throw new Error('Inventory header not found.');
const ingredients=records(ingredientRows,0).filter(r=>r.data['Ingredient Name']);
const supplies=records(supplyRows,0).filter(r=>r.data.ITEM&&r.data.QUANTITY!=='QUANTITY');
const inventory=records(inventoryRows,inventoryHeader).filter(r=>r.data.SKU&&r.data['Ingredient Name']);
if(!ingredients.length||!supplies.length||!inventory.length)throw new Error('One or more expected CSV sections are empty.');
for(const r of [...ingredients,...supplies,...inventory]){
  const name=r.data['Ingredient Name']||r.data.ITEM;
  if(name.length>150)throw new Error('Name exceeds 150 characters at row '+r.line);
}
const ingredientValues=ingredients.map(({line,data:d})=>`(team.id,${sql('fitmeals-ingredients:'+line)},${sql(d['Ingredient Name'])},${sql(d['G/KG'])},${sql(d.AMOUNT)},${sql(d.QUANTITY)},${sql(d['QNT COST'])})`).join(',\n');
const supplyValues=supplies.map(({line,data:d})=>`(team.id,${sql('fitmeals-supplies:'+line)},${sql(d.ITEM)},${sql(d.BRAND)},${sql(d.DESCRIPTION)},${sql(d.QUANTITY)},${sql(d.COMMENT)})`).join(',\n');
const inventoryValues=inventory.map(({data:d})=>`(${sql(d.SKU)},${sql(d['Ingredient Name'])},${sql(d.Category)},${sql(d['Storage Location'])},${sql(d['Unit of Measure'])},${sql(JSON.stringify(d))}::jsonb)`).join(',\n');
const output=`-- FitMeals import. Replace the all-zero UUID with your restaurant team ID.
-- Apply migration 013 first. Live quantities and prices are not inferred.
BEGIN;
CREATE TEMP TABLE fitmeals_import_team(id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO fitmeals_import_team SELECT id FROM teams WHERE id='00000000-0000-0000-0000-000000000000';
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM fitmeals_import_team) THEN
    RAISE EXCEPTION 'Replace the all-zero UUID with an existing team ID.';
  END IF;
END $$;
INSERT INTO ingredient_catalog(team_id,source_key,name,source_unit,source_amount,source_quantity,source_cost)
SELECT v.* FROM fitmeals_import_team team CROSS JOIN LATERAL (VALUES
${ingredientValues}
) AS v(team_id,source_key,name,source_unit,source_amount,source_quantity,source_cost)
ON CONFLICT(team_id,source_key) DO NOTHING;
INSERT INTO kitchen_supply_register(team_id,source_key,name,brand,description,quantity_description,item_condition)
SELECT v.* FROM fitmeals_import_team team CROSS JOIN LATERAL (VALUES
${supplyValues}
) AS v(team_id,source_key,name,brand,description,quantity_description,item_condition)
ON CONFLICT(team_id,source_key) DO NOTHING;
CREATE TEMP TABLE fitmeals_inventory_source(
  sku text,name text,category text,location text,unit text,raw jsonb
) ON COMMIT DROP;
INSERT INTO fitmeals_inventory_source VALUES
${inventoryValues};
WITH added AS (
  INSERT INTO inventory_items(team_id,special_id,item_name,category,storage_location,unit,count_unit)
  SELECT team.id,s.sku,s.name,NULLIF(s.category,''),NULLIF(s.location,''),
    CASE lower(s.unit) WHEN 'kg' THEN 'kg' WHEN 'g' THEN 'g' WHEN 'liter' THEN 'litre' ELSE NULL END,
    CASE lower(s.unit) WHEN 'pack' THEN 'pack' ELSE 'pieces' END
  FROM fitmeals_inventory_source s CROSS JOIN fitmeals_import_team team
  WHERE NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.team_id=team.id
    AND (i.special_id=s.sku OR lower(trim(i.item_name))=lower(trim(s.name))))
  ON CONFLICT(team_id,special_id) DO NOTHING
  RETURNING id,team_id
)
INSERT INTO inventory_activity_events(team_id,item_id,event_type,notes)
SELECT team_id,id,'item_added','FitMeals inventory import' FROM added;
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
`;
await writeFile(out,output,'utf8');
console.log(`Prepared ${ingredients.length} ingredients, ${supplies.length} supplies and ${inventory.length} inventory rows.`);

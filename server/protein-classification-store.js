import { classifyProtein, proteinCategories, proteinNameKey } from './protein-classification.js';

export async function classifyReportRows(db,team,rows){
  if(!rows.some(r=>r.item_name||r.name))return rows;
  const overrides=(await db.query('SELECT product_key,parent_category FROM stock_protein_classifications WHERE team_id=$1',[team])).rows;
  return rows.map(r=>({...r,proteinClassification:classifyProtein(r.item_name||r.name,r.category,overrides)}));
}

async function productNames(db,team){
  return (await db.query(`SELECT item_name AS name,category FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL
    UNION SELECT name,'Kitchen ingredient' FROM ingredient_catalog WHERE team_id=$1 AND archived_at IS NULL
    UNION SELECT item_name,'Kitchen usage' FROM kitchen_usage_batches WHERE team_id=$1
    UNION SELECT name,'Kitchen supply' FROM kitchen_supply_register WHERE team_id=$1`,[team])).rows;
}
export async function proteinReview(db,team){
  const names=await productNames(db,team);
  const overrides=(await db.query('SELECT product_key,parent_category FROM stock_protein_classifications WHERE team_id=$1',[team])).rows;
  const products=new Map();
  for(const row of names){
    const key=proteinNameKey(row.name),classification=classifyProtein(row.name,row.category,overrides);
    if(key&&['review','manual','excluded'].includes(classification.status))
      products.set(key,{name:row.name,...classification});
  }
  return {categories:proteinCategories,products:[...products.values()].sort((a,b)=>a.name.localeCompare(b.name))};
}
export async function saveProteinClassification(db,team,actor,name,parent){
  const key=proteinNameKey(name);
  if(!key||key.length>150||!(parent===null||proteinCategories.includes(parent)))
    throw new Error('Choose a valid product and protein category.');
  const names=await productNames(db,team);
  if(!names.some(r=>proteinNameKey(r.name)===key))throw new Error('Product not found.');
  await db.query(`INSERT INTO stock_protein_classifications(team_id,product_key,parent_category,reviewed_by)
    VALUES($1,$2,$3,$4) ON CONFLICT(team_id,product_key) DO UPDATE SET
    parent_category=EXCLUDED.parent_category,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=NOW()`,[team,key,parent,actor]);
}

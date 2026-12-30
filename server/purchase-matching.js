import { canonicalName } from './stock-reconciliation.js';

export const destinations=['main_inventory','kitchen_ingredients'];
const plain=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const identity=s=>canonicalName(s,{preservePreparation:true});
export const purchaseKey=identity;
// All writers for one stock destination share this transaction lock, including
// spelling confirmations and merges. Separate locations retain separate balances.
export async function lockStockDestination(db,team,destination){
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[team+':stock-destination:all']);
}
// Suggest only a one-character spelling change in one complete word.
function closeWord(a,b){
  if(a===b)return true;
  if(Math.min(a.length,b.length)<5||Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++;}
  }
  return edits+(a.length-i)+(b.length-j)<=1;
}
function closeName(a,b){
  const x=identity(a).split(' '),y=identity(b).split(' ');
  return x.length===y.length&&x.filter((w,i)=>w!==y[i]).length===1&&x.every((w,i)=>closeWord(w,y[i]));
}
export function matchPurchase(name,records,aliases=[]){
  const exact=records.filter(r=>plain(r.name)===plain(name));
  const resolve=name=>{const key=identity(name),alias=aliases.find(a=>identity(a.alias)===key);
    return alias?identity(alias.canonical_name):key;};
  const key=resolve(name);
  const normalized=records.filter(r=>resolve(r.name)===key);
  if(exact.length){
    const matches=[...exact,...normalized.filter(r=>!exact.includes(r))];
    return {type:matches.length===1?'exact':'multiple',matches};
  }
  if(normalized.length)return {type:normalized.length===1?'normalized':'multiple',matches:normalized};
  const suggestions=records.filter(r=>closeName(name,r.name)).slice(0,8);
  return {type:suggestions.length?'suggested':'none',matches:suggestions};
}
export async function purchaseMatches(db,team,destination,name){
  if(!destinations.includes(destination))throw new Error('Choose a stock destination.');
  const sql=destination==='main_inventory'
    ?'SELECT id,item_name AS name,unit,count_unit,quantity,count_quantity FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL'
    :'SELECT id,name,stock_unit AS unit,stock_quantity AS quantity FROM ingredient_catalog WHERE team_id=$1 AND archived_at IS NULL';
  const records=(await db.query(sql,[team])).rows;
  const aliases=(await db.query('SELECT alias,canonical_name FROM ingredient_aliases WHERE team_id=$1',[team])).rows;
  return matchPurchase(name,records,aliases);
}

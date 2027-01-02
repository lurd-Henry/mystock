import { readKitchenDays } from './kitchen-ledger.js';
import { annotateProteinGroups, classifyProtein } from './protein-classification.js';

// Quantities are compared only within compatible dimensions. Count containers
// such as packs and pieces remain distinct unless a recorded conversion exists.
const units={kg:['kg',1],g:['kg',0.001],litre:['litres',1],litres:['litres',1],l:['litres',1],ml:['litres',0.001],
  piece:['pieces',1],pieces:['pieces',1],pc:['pieces',1],pcs:['pieces',1]};
export function measurement(unit){
  const raw=String(unit||'').trim().toLowerCase();
  return units[raw]||[raw.replace(/s$/,''),1];
}

export async function listReconciledStock(pool,teamId=null,{materialize=true,includeAll=false}={}){
  const teams=(await pool.query('SELECT id FROM teams WHERE ($1::uuid IS NULL OR id=$1)',[teamId])).rows;
  const dateParts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date()).map(p=>[p.type,p.value]));
  const date=`${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  if(materialize)for(const team of teams)await readKitchenDays(pool,team.id,date,date);
  const {rows}=await pool.query(`
    SELECT team_id,id::text AS "sourceId",COALESCE((SELECT display_name FROM stock_identities s WHERE s.id=inventory_items.stock_identity_id),item_name) AS name,
      unit,CASE WHEN physically_unavailable THEN 0 ELSE quantity END AS quantity,minimum_stock AS threshold,
      category,'inventory' AS location,NULL::text AS "sourceName",0::numeric AS baseline,stock_identity_id::text AS "identityId"
    FROM inventory_items WHERE archived_at IS NULL AND unit IS NOT NULL
      AND (($3::boolean AND COALESCE(count_quantity,0)=0 AND COALESCE(minimum_count_quantity,0)=0 AND COALESCE(initial_count,0)=0) OR quantity>0 OR minimum_stock>0 OR initial_weight>0) AND ($1::uuid IS NULL OR team_id=$1)
    UNION ALL
    SELECT team_id,id::text,COALESCE((SELECT display_name FROM stock_identities s WHERE s.id=inventory_items.stock_identity_id),item_name),
      count_unit,CASE WHEN physically_unavailable THEN 0 ELSE count_quantity END,minimum_count_quantity,category,'inventory',NULL,0,stock_identity_id::text
    FROM inventory_items WHERE archived_at IS NULL AND count_unit IS NOT NULL
      AND (($3::boolean AND (unit IS NULL OR COALESCE(count_quantity,0)>0)) OR count_quantity>0 OR minimum_count_quantity>0 OR initial_count>0) AND ($1::uuid IS NULL OR team_id=$1)
    UNION ALL
    SELECT i.team_id,i.id::text,COALESCE(si.display_name,i.name),i.stock_unit,i.stock_quantity,COALESCE(i.low_stock_threshold,(
      SELECT m.new_quantity/2 FROM ingredient_stock_movements m WHERE m.ingredient_id=i.id
      AND m.action IN ('opening','restock') ORDER BY m.created_at DESC LIMIT 1)),
      'Kitchen ingredient','ingredient',NULL,0,i.stock_identity_id::text FROM ingredient_catalog i LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
    WHERE i.archived_at IS NULL AND i.stock_unit IS NOT NULL AND ($1::uuid IS NULL OR i.team_id=$1)
    UNION ALL
    SELECT team_id,id::text,name,stock_unit,available_quantity,low_stock_threshold,'Kitchen supply','supply',NULL,0,NULL::text
    FROM kitchen_supply_register WHERE available_quantity IS NOT NULL AND ($1::uuid IS NULL OR team_id=$1)
    UNION ALL
    SELECT b.team_id,CASE WHEN b.parent_batch_id IS NULL THEN COALESCE(i.merged_into_id,b.item_id)::text ELSE b.id::text END,
      CASE WHEN b.parent_batch_id IS NULL THEN COALESCE(si.display_name,c.item_name,b.item_name) ELSE b.item_name END,
      CASE WHEN COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END)='weight' THEN b.weight_unit ELSE b.count_unit END,
      GREATEST(0,d.opening_portions+d.prepared_portions-d.used_portions),NULL,'Kitchen usage','kitchen',
      CASE WHEN b.parent_batch_id IS NULL THEN COALESCE(c.item_name,i.item_name) ELSE NULL::text END,
      CASE WHEN b.parent_batch_id IS NOT NULL THEN 0 WHEN COALESCE(d.portion_basis,CASE WHEN b.weight>0 THEN 'weight' ELSE 'count' END)='weight'
        THEN b.weight ELSE b.item_count END,CASE WHEN b.parent_batch_id IS NULL THEN i.stock_identity_id::text ELSE NULL::text END
    FROM kitchen_usage_batches b JOIN inventory_items i ON i.id=b.item_id
    LEFT JOIN inventory_items c ON c.id=i.merged_into_id
    LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
    JOIN LATERAL (SELECT * FROM kitchen_usage_days d WHERE d.batch_id=b.id AND d.usage_date<=$2::date
      ORDER BY d.usage_date DESC LIMIT 1) d ON TRUE
    WHERE (i.archived_at IS NULL OR i.merged_into_id IS NOT NULL)
      AND b.received_date<=$2::date AND ($1::uuid IS NULL OR b.team_id=$1)
  `,[teamId,date,includeAll]);
  const aliases=(await pool.query('SELECT team_id,alias,canonical_name FROM ingredient_aliases WHERE ($1::uuid IS NULL OR team_id=$1)',[teamId])).rows;
  const classifications=(await pool.query('SELECT team_id,product_key,parent_category FROM stock_protein_classifications WHERE ($1::uuid IS NULL OR team_id=$1)',[teamId])).rows;
  return reconcileStock(rows,aliases,classifications);
}
const preparations=new Set(['fresh','frozen','dried','marinated','portioned','chopped','grilled','smoked','cooked','raw','peeled','cleaned','boiled','diced']);
const cuts=new Set(['offcut','offcuts']);
const plurals={crabs:'crab',prawns:'prawn',laps:'lap',chickens:'chicken',tomatoes:'tomato',potatoes:'potato',onions:'onion',
  eggs:'egg',carrots:'carrot',bananas:'banana',lemons:'lemon',limes:'lime',peppers:'pepper',mushrooms:'mushroom'};
export function canonicalName(value,{preservePreparation=false}={}){
  const words=String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean);
  while(!preservePreparation&&words.length>1&&preparations.has(words[0]))words.shift();
  while(!preservePreparation&&words.length>1&&cuts.has(words.at(-1)))words.pop();
  const last=words.length-1;
  if(last>=0){const w=words[last];words[last]=plurals[w]||
    (w.length>4&&w.endsWith('s')&&!/(ss|us|is)$/.test(w)?w.slice(0,-1):w);}
  return words.join(' ');
}
export async function saveIngredientAlias(pool,team,actor,alias,target){
  const identity=name=>canonicalName(name,{preservePreparation:true});
  const from=identity(alias),to=identity(target);
  if(!from||!to||from===to||String(alias).length>150||String(target).length>150)throw new Error('Enter two distinct ingredient names.');
  const names=(await pool.query(`SELECT item_name AS name FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL
    UNION SELECT name FROM ingredient_catalog WHERE team_id=$1 AND archived_at IS NULL`,[team])).rows.map(r=>identity(r.name));
  if(!names.includes(to))throw new Error('The canonical ingredient must exist in this workspace.');
  if(names.includes(from))throw new Error('This name has an existing stock record. Use Duplicate stock review to merge it safely.');
  await pool.query(`INSERT INTO ingredient_aliases(team_id,alias,canonical_name,confirmed_by) VALUES($1,$2,$3,$4)
    ON CONFLICT(team_id,alias) DO UPDATE SET canonical_name=EXCLUDED.canonical_name,confirmed_by=EXCLUDED.confirmed_by,created_at=NOW()`,[team,from,to,actor]);
  return {ok:true};
}
export async function ingredientMatchReview(pool,team){
  const rows=(await pool.query(`SELECT item_name AS name FROM inventory_items WHERE team_id=$1 AND archived_at IS NULL
    UNION SELECT name FROM ingredient_catalog WHERE team_id=$1 AND archived_at IS NULL`,[team])).rows;
  const names=[...new Set(rows.map(r=>r.name))],pairs=[];
  const generic=new Set(['chicken','beef','fish','oil','meat','turkey','stock','sauce']);
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
    const a=canonicalName(names[i]),b=canonicalName(names[j]);
    if(a===b)continue;
    if(a.split(' ').some(w=>w.length>3&&!generic.has(w)&&b.split(' ').includes(w)))pairs.push([names[i],names[j]]);
    if(pairs.length>=50)return pairs;
  }
  return pairs;
}
export function stockLevel(quantity,threshold){
  if(quantity==null||quantity===''||!Number.isFinite(Number(quantity)))return 'ok';
  if(Number(quantity)<=0)return 'out';
  return Number(threshold)>0&&Number(quantity)<=Number(threshold)?'low':'ok';
}
export function locationReport(group){
  const status=(present,quantity,threshold)=>!present?'Not Present':quantity<=0?'Out of Stock':
    stockLevel(quantity,threshold)==='low'?'Low Stock':'Available';
  const main={quantity:group.inventoryQuantity,threshold:group.inventoryThreshold,present:group.inventoryPresent};
  const kitchen={quantity:group.kitchenQuantity,threshold:group.kitchenThreshold??group.threshold,present:group.kitchenPresent};
  const total={quantity:group.quantity,threshold:group.threshold,status:status(true,group.quantity,group.threshold)};
  main.status=status(main.present,main.quantity,main.threshold);
  kitchen.status=status(kitchen.present,kitchen.quantity,kitchen.threshold);
  const short=s=>s==='Low Stock'||s==='Out of Stock';
  let label=total.status==='Out of Stock'?'OUT OF STOCK ACROSS ORGANISATION':total.status==='Low Stock'?'LOW ACROSS ORGANISATION':
    short(main.status)?'LOW IN INVENTORY':kitchen.status==='Out of Stock'?'OUT OF STOCK IN KITCHEN STORAGE':
      short(kitchen.status)?'LOW IN KITCHEN STORAGE':'';
  return {main,kitchen,total,label,state:[main.status,kitchen.status,total.status].join('|')};
}
// Each input represents one physical balance. sourceId links a kitchen batch
// to its original inventory record. A name is only a fallback for whole names.
export function reconcileStock(records,aliases=[],classifications=[]){
  const mapping=new Map(aliases.map(a=>[`${a.team_id}:${canonicalName(a.alias)}`,canonicalName(a.canonical_name)]));
  const canonical=(team,name)=>mapping.get(`${team}:${canonicalName(name)}`)||canonicalName(name);
  const inventory=new Map(),identities=new Map();
  const strictName=n=>canonicalName(n,{preservePreparation:true});
  const approved=new Map(aliases.map(a=>[`${a.team_id}:${strictName(a.alias)}`,strictName(a.canonical_name)]));
  for(const r of records)if(r.identityId)identities.set(`${r.team_id}:${strictName(r.name)}`,'id:'+r.identityId);
  const identity=r=>{
    if(r.identityId)return 'id:'+r.identityId;
    const raw=strictName(r.name),resolved=approved.get(`${r.team_id}:${raw}`)||raw;
    return identities.get(`${r.team_id}:${resolved}`)||
      (resolved!==raw?resolved:classifyProtein(r.name,r.category).status!=='unclassified'?raw:canonical(r.team_id,r.name));
  };
  // Legacy kitchen rows without a source link may use a preparation prefix.
  // Only resolve them when exactly one main-inventory product matches.
  const preparedMatches=new Map();
  for(const r of records)if(r.location==='inventory'){
    const k=`${r.team_id}:${canonicalName(r.name)}`,matches=preparedMatches.get(k)||new Set();
    matches.add(identity(r));preparedMatches.set(k,matches);
  }
  for(const r of records)if(r.location==='inventory')inventory.set(`${r.team_id}:${r.sourceId}`,identity(r));
  const groups=new Map();
  for(const r of records){
    if(r.quantity==null||r.quantity===''||!Number.isFinite(Number(r.quantity))||!r.unit)continue;
    const [unit,factor]=measurement(r.unit);
    const prepared=r.location==='kitchen'&&!r.identityId&&r.sourceName!==null&&
      (preparations.has(String(r.name).trim().toLowerCase().split(/\s+/)[0])||
        /\boffcuts?$/i.test(String(r.name).trim()))?
      preparedMatches.get(`${r.team_id}:${canonicalName(r.name)}`):null;
    const name=(r.location==='kitchen'&&inventory.get(`${r.team_id}:${r.sourceId}`))||
      (prepared?.size===1?[...prepared][0]:identity(r));
    if(!name||!unit)continue;
    const key=JSON.stringify([r.team_id,name,unit]);
    let g=groups.get(key);
    if(!g){g={team_id:r.team_id,item_key:`group:${name}:${unit}`,name:r.name,unit,quantity:0,inventoryQuantity:0,kitchenQuantity:0,
      threshold:null,thresholdPriority:-1,kitchenBaseline:0,inventoryPresent:false,kitchenPresent:false,
      inventoryThreshold:null,kitchenThreshold:null,category:r.category||'',inventoryIds:[],ingredientIds:[],kitchenIds:[],locations:[]};groups.set(key,g);}
    const q=Number(r.quantity)*factor;
    if(q<0)continue;
    g.quantity+=q;
    if(r.location==='inventory'){g.inventoryPresent=true;g.inventoryQuantity+=q;if(!g.inventoryIds.includes(r.sourceId))g.inventoryIds.push(r.sourceId);g.name=r.name;
      if(Number(r.threshold)>0)g.inventoryThreshold=Math.max(g.inventoryThreshold||0,Number(r.threshold)*factor);}
    else {g.kitchenPresent=true;g.kitchenQuantity+=q;
      if(r.location!=='kitchen'&&Number(r.threshold)>0)g.kitchenThreshold=Math.max(g.kitchenThreshold||0,Number(r.threshold)*factor);}
    if(r.location==='kitchen')g.kitchenBaseline+=Number(r.baseline||0)*factor;
    // Prefer the configured main inventory threshold, then the ingredient
    // catalogue threshold, then a kitchen baseline. Never sum thresholds.
    const priority=r.location==='inventory'?3:r.location==='ingredient'?2:1;
    if(r.location!=='kitchen'&&r.threshold!=null&&Number(r.threshold)>0&&(priority>g.thresholdPriority||
      priority===g.thresholdPriority&&Number(r.threshold)*factor>g.threshold)){
      g.threshold=Number(r.threshold)*factor;g.thresholdPriority=priority;
    }
    if(r.location==='ingredient'){g.ingredientQuantity=(g.ingredientQuantity||0)+q;
      if(!g.ingredientIds.includes(r.sourceId))g.ingredientIds.push(r.sourceId);}
    if(r.location==='kitchen'&&!g.kitchenIds.includes(r.sourceId))g.kitchenIds.push(r.sourceId);
  }
  const rank={out:2,low:1,ok:0};
  const chosen=new Map();
  for(const g of groups.values()){
    if(g.threshold==null&&g.kitchenBaseline>0)g.threshold=g.kitchenBaseline/4;
    if(g.inventoryThreshold==null&&g.inventoryPresent)g.inventoryThreshold=g.threshold;
    if(g.kitchenThreshold==null&&g.kitchenBaseline>0)g.kitchenThreshold=g.kitchenBaseline/4;
    if(g.kitchenThreshold==null&&g.kitchenPresent)g.kitchenThreshold=g.threshold;
    for(const field of ['quantity','inventoryQuantity','kitchenQuantity'])g[field]=Math.round(g[field]*1e6)/1e6;
    g.locations=[...(g.inventoryQuantity>0?['Main Inventory']:[]),...(g.kitchenQuantity>0?['Kitchen Storage']:[])];
    g.level=stockLevel(g.quantity,g.threshold);
    g.report=locationReport(g);
    // An item with incompatible measures is reported once, using the most
    // urgent measure. Its other measures remain available for review.
    const key=JSON.stringify([g.team_id,g.item_key.split(':').slice(1,-1).join(':')]);
    const prior=chosen.get(key);
    if(!prior){chosen.set(key,{...g,measures:[g]});continue;}
    const measures=[...prior.measures,g];
    const eligible=measures.filter(m=>m.quantity>0);
    const options=eligible.length?eligible:measures;
    const best=[...options].sort((a,b)=>Number(!!b.report.label)-Number(!!a.report.label)||rank[b.level]-rank[a.level]||
      (a.threshold&&b.threshold?a.quantity/a.threshold-b.quantity/b.threshold:0))[0];
    chosen.set(key,{...best,measures});
  }
  return annotateProteinGroups([...chosen.values()].map(g=>({...g,item_key:g.item_key.slice(0,g.item_key.lastIndexOf(':')),
    unitDiscrepancy:g.measures.length>1})),classifications);
}

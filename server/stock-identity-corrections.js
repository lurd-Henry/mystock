import express from 'express';
import { createHash } from 'node:crypto';
import { canonicalName, measurement } from './stock-reconciliation.js';
import { matchPurchase, lockStockDestination } from './purchase-matching.js';

const tables={main_inventory:'inventory_items',kitchen_ingredients:'ingredient_catalog'};
const nameOf=(r,d)=>d==='main_inventory'?r.item_name:r.name;
const key=n=>canonicalName(n,{preservePreparation:true});
const round=n=>Math.round(n*1000)/1000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Produces a plan from current balances only. Transaction history is never
// interpreted as additional stock.
export function mergePlan(source,target,destination,{confirmSpelling=false,aliases=[]}={}){
  if(source.id===target.id)throw new Error('Choose two different records.');
  const match=matchPurchase(nameOf(source,destination),[{name:nameOf(target,destination)}],aliases);
  if(!['exact','normalized'].includes(match.type)&&!(confirmSpelling&&match.type==='suggested'))
    throw new Error('These names need a separate confirmed identity mapping.');
  if(destination==='kitchen_ingredients'){
    if(source.stock_unit!==target.stock_unit||!source.stock_unit)throw new Error('Ingredient units must match before merging.');
    const quantity=round(Number(source.stock_quantity)+Number(target.stock_quantity));
    if(quantity>=1e9)throw new Error('Combined quantity is too large.');
    return {stock_quantity:quantity,stock_unit:target.stock_unit};
  }
  if(source.shopify_variant_id)throw new Error('A Shopify-linked source needs separate review before merging.');
  if(source.physically_unavailable||target.physically_unavailable)
    throw new Error('Resolve physically unavailable stock before merging.');
  if((source.storage_location||'')!==(target.storage_location||''))
    throw new Error('Storage locations differ. Reconcile the physical locations before merging.');
  const result={};
  for(const [q,u,p,whole] of [['quantity','unit','unit_value',false],['count_quantity','count_unit','count_unit_value',true]]){
    const a=Number(source[q]||0),b=Number(target[q]||0);
    let factor=1;
    if(a>0){
      const [su,sf]=measurement(source[u]),[tu,tf]=measurement(target[u]);
      if(!su||su!==tu||(whole&&sf!==tf))throw new Error('Stock units must be compatible before merging.');
      factor=sf/tf;
      const converted=a*factor;
      if(Math.abs(converted-round(converted))>0.0000001||(whole&&!Number.isInteger(converted)))
        throw new Error('Converted quantities exceed supported precision.');
      const rawPrice=Number(source[p]||0)/factor,sourcePrice=Math.round(rawPrice*100)/100,targetPrice=Number(target[p]||0);
      if(Math.abs(rawPrice-sourcePrice)>0.0000001)throw new Error('Converted price needs a costing review.');
      if(b>0&&sourcePrice!==targetPrice)throw new Error('Current unit prices differ. Resolve the costing before merging.');
      result[p]=b>0?targetPrice:sourcePrice;
    }else result[p]=Number(target[p]||0);
    result[q]=round(b+a*factor);
    if(result[q]>=1e9)throw new Error('Combined quantity is too large.');
  }
  return result;
}

export async function auditIdentities(db,team){
  const aliases=(await db.query('SELECT alias,canonical_name FROM ingredient_aliases WHERE team_id=$1',[team])).rows;
  const resolved=n=>{const k=key(n),alias=aliases.find(a=>key(a.alias)===k);return alias?key(alias.canonical_name):k;};
  const inventory=(await db.query(`SELECT i.*,
    (SELECT count(*)::int FROM inventory_transactions t WHERE t.item_id=i.id) AS movement_count,
    (SELECT count(*)::int FROM daily_supplies s WHERE s.inventory_item_id=i.id) AS supply_count,
    (SELECT count(*)::int FROM daily_purchases p WHERE p.inventory_item_id=i.id) AS purchase_count,
    (SELECT count(*)::int FROM bad_stock_records b WHERE b.source_type='inventory' AND b.source_id=i.id) AS bad_stock_count,
    (SELECT count(*)::int FROM kitchen_usage_batches b WHERE b.item_id=i.id) AS batch_count
    FROM inventory_items i WHERE i.team_id=$1 AND i.archived_at IS NULL ORDER BY i.created_at,i.id`,[team])).rows;
  const ingredients=(await db.query(`SELECT i.*,
    (SELECT count(*)::int FROM ingredient_stock_movements m WHERE m.ingredient_id=i.id) AS movement_count,
    (SELECT count(*)::int FROM daily_purchases p WHERE p.ingredient_id=i.id) AS purchase_count,
    (SELECT count(*)::int FROM bad_stock_records b WHERE b.ingredient_id=i.id) AS bad_stock_count
    FROM ingredient_catalog i WHERE i.team_id=$1 AND i.archived_at IS NULL ORDER BY i.created_at,i.id`,[team])).rows;
  const kitchen=(await db.query(`SELECT b.id,b.item_id,b.parent_batch_id,b.item_name,
    CASE WHEN d.portion_basis='count' THEN b.count_unit ELSE b.weight_unit END AS unit,
    GREATEST(0,d.opening_portions+d.prepared_portions-d.used_portions) AS quantity
    FROM kitchen_usage_batches b JOIN LATERAL (SELECT * FROM kitchen_usage_days
      WHERE batch_id=b.id AND usage_date<=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date
      ORDER BY usage_date DESC LIMIT 1) d ON TRUE WHERE b.team_id=$1`,[team])).rows;
  const groups=[],suggestions=[];
  for(const [destination,rows] of [['main_inventory',inventory],['kitchen_ingredients',ingredients]]){
    const byKey=new Map();
    for(const row of rows){const k=resolved(nameOf(row,destination));if(!k)continue;
      if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(row);}
    for(const [identity,members] of byKey)if(members.length>1)groups.push({destination,identity,members});
    // Suggestions are review-only. Compare complete names, never shared words.
    const distinct=[...byKey.values()].map(r=>r[0]);
    for(let i=0;i<distinct.length;i++)for(let j=i+1;j<distinct.length;j++){
      const a=distinct[i],b=distinct[j];
      if(matchPurchase(nameOf(a,destination),[{name:nameOf(b,destination)}]).type==='suggested')
        suggestions.push({destination,members:[a,b],identity:'Spelling review'});
    }
  }
  const merges=(await db.query('SELECT * FROM stock_identity_merges WHERE team_id=$1 ORDER BY merged_at DESC',[team])).rows;
  const unlinked=(await db.query(`SELECT id,item_name,'Daily Supply' AS register,supplied_at AS recorded_at
    FROM daily_supplies WHERE team_id=$1 AND inventory_item_id IS NULL
    UNION ALL SELECT id,item_name,'Daily Purchase',purchased_at FROM daily_purchases
      WHERE team_id=$1 AND inventory_item_id IS NULL AND ingredient_id IS NULL
    UNION ALL SELECT id,item_name,'Bad Stock',recorded_at FROM bad_stock_records
      WHERE team_id=$1 AND source_id IS NULL AND ingredient_id IS NULL
    ORDER BY recorded_at DESC`,[team])).rows;
  const importReview=(await db.query(`SELECT source_name,source_key,destination,source_values FROM stock_import_identity_links
    WHERE team_id=$1 AND record_id IS NULL ORDER BY source_name,source_key`,[team])).rows;
  return {groups,suggestions,kitchen,merges,unlinked,importReview,counts:{inventory:inventory.length,ingredients:ingredients.length,kitchenBatches:kitchen.length}};
}

export async function mergeIdentities(pool,team,actor,{destination,sourceId,targetId,confirmSpelling=false,apply=false,expectedRevision}){
  if(!tables[destination]||!uuid.test(sourceId||'')||!uuid.test(targetId||'')||sourceId===targetId)
    throw new Error('Choose a valid destination and two different records.');
  const db=await pool.connect(),table=tables[destination];
  try{
    await db.query('BEGIN');
    await lockStockDestination(db,team,destination);
    const previous=(await db.query('SELECT * FROM stock_identity_merges WHERE team_id=$1 AND destination=$2 AND source_id=$3',
      [team,destination,sourceId])).rows[0];
    if(previous){
      if(previous.target_id!==targetId)throw new Error('This source was already merged into another record.');
      await db.query('COMMIT');return {alreadyMerged:true,result:previous.resulting_snapshot};
    }
    const rows=(await db.query(`SELECT * FROM ${table} WHERE team_id=$1 AND id IN ($2,$3)
      AND archived_at IS NULL ORDER BY id FOR UPDATE`,[team,sourceId,targetId])).rows;
    const source=rows.find(r=>r.id===sourceId),target=rows.find(r=>r.id===targetId);
    if(!source||!target)throw new Error('One of these records is no longer active.');
    if(destination==='kitchen_ingredients'){
      const used=(await db.query(`SELECT 1 FROM kitchen_ingredient_usage WHERE ingredient_id=$1
        AND usage_date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date LIMIT 1`,[sourceId])).rows.length;
      const portion=(await db.query(`SELECT 1 FROM ingredient_daily_portions WHERE ingredient_id=$1
        AND usage_date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date LIMIT 1`,[sourceId])).rows.length;
      if(used||portion)throw new Error('This ingredient has activity today. Merge after the next day begins.');
    }
    const aliases=(await db.query('SELECT alias,canonical_name FROM ingredient_aliases WHERE team_id=$1',[team])).rows;
    const result=mergePlan(source,target,destination,{confirmSpelling,aliases});
    const existingAlias=aliases.find(a=>key(a.alias)===key(nameOf(source,destination)));
    if(existingAlias&&key(existingAlias.canonical_name)!==key(nameOf(target,destination))&&
      key(nameOf(source,destination))!==key(nameOf(target,destination)))
      throw new Error('This source already maps to a different canonical name. Review its mapping first.');
    const revision=createHash('sha256').update(JSON.stringify([source,target,result])).digest('hex');
    if(!apply){await db.query('COMMIT');return {source,target,result,revision};}
    if(expectedRevision!==revision)throw new Error('Stock changed since the preview. Preview the merge again.');
    if(source.stock_identity_id&&target.stock_identity_id&&source.stock_identity_id!==target.stock_identity_id){
      await db.query('UPDATE stock_identities SET merged_into_id=$2 WHERE id=$1',[source.stock_identity_id,target.stock_identity_id]);
      await db.query('UPDATE stock_identities SET merged_into_id=$2 WHERE merged_into_id=$1',[source.stock_identity_id,target.stock_identity_id]);
      await db.query('UPDATE inventory_items SET stock_identity_id=$2 WHERE stock_identity_id=$1',[source.stock_identity_id,target.stock_identity_id]);
      await db.query('UPDATE ingredient_catalog SET stock_identity_id=$2 WHERE stock_identity_id=$1',[source.stock_identity_id,target.stock_identity_id]);
    }
    await db.query('UPDATE stock_import_identity_links SET record_id=$3 WHERE team_id=$1 AND destination=$2 AND record_id=$4',
      [team,destination,targetId,sourceId]);
    if(destination==='main_inventory'){
      await db.query(`UPDATE inventory_items SET quantity=$2,count_quantity=$3,unit_value=$4,count_unit_value=$5,
        updated_at=NOW() WHERE id=$1`,[targetId,result.quantity,result.count_quantity,result.unit_value,result.count_unit_value]);
      await db.query(`UPDATE inventory_items SET quantity=0,count_quantity=0,archived_at=NOW(),merged_at=NOW(),
        merged_into_id=$2,updated_at=NOW() WHERE id=$1`,[sourceId,targetId]);
      await db.query('UPDATE inventory_items SET merged_into_id=$2 WHERE merged_into_id=$1',[sourceId,targetId]);
      for(const [r,afterQ,afterC] of [[source,0,0],[target,result.quantity,result.count_quantity]]){
        const beforeQ=Number(r.quantity),beforeC=Number(r.count_quantity);
        const q=Math.abs(afterQ-beforeQ),c=Math.abs(afterC-beforeC);
        if(q||c)await db.query(`INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,count_quantity,
          balance_before,balance_after,count_balance_before,count_balance_after,notes,weight_unit_snapshot,count_unit_snapshot)
          VALUES($1,$2,'adjustment',$3,$4,$5,$6,$7,$8,'Canonical identity merge',$9,$10)`,
          [r.id,actor,q,c,beforeQ,afterQ,beforeC,afterC,r.unit,r.count_unit]);
      }
    }else{
      await db.query('UPDATE ingredient_catalog SET stock_quantity=$2 WHERE id=$1',[targetId,result.stock_quantity]);
      await db.query('UPDATE ingredient_catalog SET stock_quantity=0,archived_at=NOW(),merged_at=NOW(),merged_into_id=$2 WHERE id=$1',[sourceId,targetId]);
      await db.query('UPDATE ingredient_catalog SET merged_into_id=$2 WHERE merged_into_id=$1',[sourceId,targetId]);
      for(const [r,after] of [[source,0],[target,result.stock_quantity]]){
        if(Number(r.stock_quantity)!==after)await db.query(`INSERT INTO ingredient_stock_movements
          (ingredient_id,action,previous_quantity,new_quantity,unit,actor_id,reason)
          VALUES($1,'merge',$2,$3,$4,$5,'Canonical identity merge')`,[r.id,r.stock_quantity,after,r.stock_unit,actor]);
      }
    }
    if(key(nameOf(source,destination))!==key(nameOf(target,destination))){
      await db.query(`INSERT INTO ingredient_aliases(team_id,alias,canonical_name,confirmed_by)
        VALUES($1,$2,$3,$4) ON CONFLICT(team_id,alias) DO NOTHING`,
        [team,key(nameOf(source,destination)),key(nameOf(target,destination)),actor]);
    }
    await db.query(`INSERT INTO stock_identity_merges(team_id,destination,source_id,target_id,source_snapshot,target_snapshot,
      resulting_snapshot,merged_by) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8)`,
      [team,destination,sourceId,targetId,JSON.stringify(source),JSON.stringify(target),JSON.stringify(result),actor]);
    await db.query('COMMIT');return {result};
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

export function createIdentityRouter({pool,authenticate,allow}){
  const router=express.Router();router.use(authenticate,allow('admin'));
  router.get('/audit',async(req,res)=>{
    try{res.json(await auditIdentities(pool,req.user.teamId));}catch{res.status(500).json({message:'Could not load the duplicate audit.'});}
  });
  router.post('/merge',async(req,res)=>{
    try{res.json(await mergeIdentities(pool,req.user.teamId,req.user.sub,req.body));}
    catch(e){res.status(409).json({message:e.code?'Could not complete the merge.':e.message});}
  });
  return router;
}

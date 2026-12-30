import { randomUUID } from 'node:crypto';
import { inventoryEvent, lockInventoryName } from './inventory-workflows.js';
import { lockResupply } from './bad-stock-resupply.js';
import { measurement } from './stock-reconciliation.js';
import { destinations, purchaseKey, purchaseMatches, lockStockDestination } from './purchase-matching.js';
import { receivePurchasedIngredient } from './ingredient-management.js';

export const registers = {
  supply:{table:'daily_supplies',date:'supply_date',time:'supplied_at',label:'Daily supply'},
  purchase:{table:'daily_purchases',date:'purchase_date',time:'purchased_at',label:'Daily purchase'}
};

export class PostingError extends Error {
  constructor(message,status=409){super(message);this.status=status;}
}

export function parsePurchasePrice(input,quantity) {
  const raw=input.unitPrice, price=raw==null||raw===''?NaN:Number(raw), basis=input.priceBasis;
  if(!Number.isFinite(price)||price<0||price>=1e10||Math.abs(price*100-Math.round(price*100))>0.0001)
    return {error:'Enter a valid unit price in naira with up to two decimal places.'};
  if(!['weight','count'].includes(basis)||(basis==='weight'&&!quantity.weight)||(basis==='count'&&!quantity.count))
    return {error:'Choose a price unit with a quantity entered.'};
  return {price,basis};
}

export async function postDailyStock(pool,user,kind,value,requestId,details={},pricing=null) {
  const reg=registers[kind];
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    // Retries of the same form must return the original posting.
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[user.teamId+':daily:'+requestId]);
    const prior=(await db.query(`SELECT *,to_char(${reg.date},'YYYY-MM-DD') AS entry_date
      FROM ${reg.table} WHERE team_id=$1 AND request_id=$2`,[user.teamId,requestId])).rows[0];
    if(prior){await db.query('COMMIT');return prior;}
    let purchaseMatch=null;
    if(kind==='purchase'){
      if(!destinations.includes(details.destination))throw new PostingError('Choose where this purchase should be added.',400);
      await lockStockDestination(db,user.teamId,details.destination);
      const result=await purchaseMatches(db,user.teamId,details.destination,value.name);
      if(details.matchId){
        purchaseMatch=result.matches.find(r=>r.id===details.matchId);
        if(!purchaseMatch)throw new PostingError('The selected match changed. Check the item name again.');
      }else if(['exact','normalized'].includes(result.type))purchaseMatch=result.matches[0];
      else if(result.type==='multiple'||(result.type==='suggested'&&!details.createNew))
        throw new PostingError('Review the suggested existing items before saving.');
      if(details.destination==='kitchen_ingredients'){
        const target=purchaseMatch?.unit;
        const candidates=[...(value.weight?[{quantity:value.weight,unit:'kg'}]:[]),
          ...(value.count?[{quantity:value.count,unit:value.unit}]:[])];
        const selected=target?candidates.find(c=>measurement(c.unit)[0]===measurement(target)[0]):
          candidates.find(c=>pricing?.basis==='weight'?c.unit==='kg':c.unit!=='kg')||candidates[0];
        if(!selected)throw new PostingError('The purchase does not match the ingredient’s stock unit.');
        let receipt;
        try{receipt=await receivePurchasedIngredient(db,user.teamId,user.sub,{id:purchaseMatch?.id,name:value.name,...selected});}
        catch(e){throw new PostingError(e.message);}
        const entry=(await db.query(`INSERT INTO daily_purchases(team_id,item_name,item_count,count_unit,weight_kg,
          recorded_by,request_id,unit_price,price_basis,stock_destination,ingredient_id,ingredient_movement_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'kitchen_ingredients',$10,$11)
          RETURNING *,to_char(purchase_date,'YYYY-MM-DD') AS entry_date`,
          [user.teamId,value.name,value.count,value.unit,value.weight,user.sub,requestId,pricing.price,pricing.basis,receipt.id,receipt.movementId])).rows[0];
        await db.query('COMMIT');return entry;
      }
    }
    let replacement=null;
    if(details.resupplyId){
      if(kind!=='supply')throw new PostingError('Only Daily Supply can record a replacement.');
      try{replacement=await lockResupply(db,user.teamId,details.resupplyId,value);}
      catch(error){throw new PostingError(error.message);}
      value={...value,name:replacement.record.item_name};
    }
    let match=purchaseMatch;
    if(!match){
      await lockStockDestination(db,user.teamId,'main_inventory');
      const result=await purchaseMatches(db,user.teamId,'main_inventory',value.name);
      if(details.matchId)match=result.matches.find(r=>r.id===details.matchId);
      else if(['exact','normalized'].includes(result.type))match=result.matches[0];
      else if(result.type==='multiple'||result.type==='suggested'&&!details.createNew)
        throw new PostingError('Review the matching inventory items before saving.');
      if(details.matchId&&!match)throw new PostingError('The selected item changed. Review the matches again.');
    }
    let item=match?(await db.query('SELECT * FROM inventory_items WHERE id=$1 FOR UPDATE',[match.id])).rows[0]:null;
    if(match&&!item)throw new PostingError('The matched item changed. Refresh and try again.');
    if(item&&details.storageLocation&&item.storage_location&&details.storageLocation!==item.storage_location)
      throw new PostingError('This item has a different storage location. Review the physical stock before adding it.');
    const created=!item;
    if(!item){
      const specialId='MS-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
      const weight=value.weight||value.volume||0, count=value.count||0;
      item=(await db.query(`INSERT INTO inventory_items(team_id,special_id,item_name,category,storage_location,unit,count_unit,created_by,
        quantity,count_quantity,minimum_stock,minimum_count_quantity,initial_weight,initial_count,unit_value,count_unit_value)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULLIF($9::numeric,0),NULLIF($10::numeric,0),$13,$14) RETURNING *`,
        [user.teamId,specialId,value.name,details.category||'Uncategorized',details.storageLocation||null,value.volume?'litres':value.weight?'kg':null,value.unit||'pieces',user.sub,
          weight,count,weight?Math.max(0.001,Math.round(weight*250)/1000):0,count/4,
          pricing?.basis==='weight'?pricing.price:0,pricing?.basis==='count'?pricing.price:0])).rows[0];
      await inventoryEvent(db,user,item.id,'item_added',reg.label);
    }
    const before=created?0:Number(item.quantity), countBefore=created?0:Number(item.count_quantity);
    let weight=value.weight||value.volume||0;
    const count=value.count||0, incomingUnit=value.volume?'litres':'kg';
    if(weight&&item.unit){
      const [from,ff]=measurement(incomingUnit),[to,tf]=measurement(item.unit);
      if(from!==to)throw new PostingError('This item uses '+item.unit+' for its measured quantity.');
      weight=Math.round(weight*ff/tf*1000)/1000;
    }
    if(count && countBefore>0){
      const [from,ff]=measurement(value.unit),[to,tf]=measurement(item.count_unit);
      if(from!==to||ff!==tf)throw new PostingError('This item currently uses '+item.count_unit+' for count. Use that unit or update the item first.');
    }
    const after=Math.round((before+weight)*1000)/1000, countAfter=countBefore+count;
    if(after>=1e9||countAfter>=1e9)throw new PostingError('The resulting stock exceeds the supported quantity.');
    const unit=weight?(item.unit||incomingUnit):item.unit;
    const countUnit=count?(countBefore>0?item.count_unit:value.unit):item.count_unit;
    const changedCountUnit=countUnit!==item.count_unit;
    const initialWeight=item.initial_weight==null&&weight?weight:item.initial_weight;
    const initialCount=(changedCountUnit||item.initial_count==null)&&count?count:item.initial_count;
    const minWeight=item.initial_weight==null&&weight?Math.max(0.001,Math.round(weight*250)/1000):Number(item.minimum_stock||0);
    const minCount=(changedCountUnit||item.initial_count==null)&&count?count/4:Number(item.minimum_count_quantity||0);
    const weightPrice=pricing?.basis==='weight'?pricing.price:Number(item.unit_value||0);
    const countPrice=pricing?.basis==='count'?pricing.price:Number(item.count_unit_value||0);
    await db.query(`UPDATE inventory_items SET quantity=$2,count_quantity=$3,unit=$4,count_unit=$5,
      initial_weight=$6,initial_count=$7,minimum_stock=$8,minimum_count_quantity=$9,
      unit_value=$10,count_unit_value=$11,physically_unavailable=FALSE,updated_at=NOW() WHERE id=$1`,
      [item.id,after,countAfter,unit,countUnit,initialWeight,initialCount,minWeight,minCount,weightPrice,countPrice]);
    const tx=(await db.query(`INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,count_quantity,
      balance_before,balance_after,count_balance_before,count_balance_after,notes,weight_unit_snapshot,count_unit_snapshot,request_id)
      VALUES($1,$2,'stock_received',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [item.id,user.sub,weight,count,before,after,countBefore,countAfter,reg.label,unit,countUnit,requestId])).rows[0];
    const columns=kind==='purchase'?',unit_price,price_basis,stock_destination':',volume_litres';
    const args=[user.teamId,value.name,value.count,value.unit,value.weight,user.sub,item.id,tx.id];
    // The request ID is shared with the inventory transaction for traceability.
    args.push(requestId);
    if(kind==='purchase')args.push(pricing.price,pricing.basis,'main_inventory');else args.push(value.volume||null);
    const entry=(await db.query(`INSERT INTO ${reg.table}(team_id,item_name,item_count,count_unit,weight_kg,recorded_by,inventory_item_id,transaction_id,request_id${columns})
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9${kind==='purchase'?', $10,$11,$12':',$10'})
      RETURNING *,to_char(${reg.date},'YYYY-MM-DD') AS entry_date`,args)).rows[0];
    if(replacement)await db.query(`INSERT INTO bad_stock_resupplies(team_id,bad_stock_id,daily_supply_id,quantity,unit,recorded_by,confirmed_by)
      VALUES($1,$2,$3,$4,$5,$6,$6)`,[user.teamId,replacement.record.id,entry.id,replacement.quantity,replacement.record.unit,user.sub]);
    await db.query('COMMIT');
    return entry;
  } catch(error){await db.query('ROLLBACK');throw error;}
  finally{db.release();}
}

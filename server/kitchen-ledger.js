import { randomUUID } from 'node:crypto';

// Date-only arithmetic stays in UTC. PostgreSQL supplies the current Lagos date.
export function nextDay(date) {
  const d = new Date(date+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+1);
  return d.toISOString().slice(0,10);
}

export function closingBalance(day) {
  return Number(day.opening_portions)+Number(day.prepared_portions)-Number(day.used_portions);
}

export function portionUpdate(day, total, used) {
  const measured=n=>Number.isFinite(n)&&Math.abs(n*1000-Math.round(n*1000))<0.0001;
  if (!measured(total) || !measured(used) || total<Number(day.opening_portions) ||
      used<0 || used>total || total>=1e9)
    throw new Error('Used cannot exceed available portions. Use up to three decimal places.');
  return {prepared:total-Number(day.opening_portions),used,remaining:total-used};
}

// Callers supply the team and actor from their existing application context.
// A team row lock serializes ledger creation and edits across API instances.
async function withLedger(pool, teamId, work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const team = await db.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE',[teamId]);
    if (!team.rows.length) throw new Error('Team not found.');
    const today = (await db.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS today")).rows[0].today;
    const result = await work(db,today);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

async function syncSources(db,teamId,today) {
  await db.query(`INSERT INTO kitchen_usage_batches(team_id,item_id,transaction_id,item_name,weight,weight_unit,
      item_count,count_unit,received_by,recorded_by,received_at,received_date)
    SELECT i.team_id,i.id,t.id,COALESCE(c.item_name,i.item_name),t.quantity,COALESCE(t.weight_unit_snapshot,i.unit),
      t.count_quantity,COALESCE(t.count_unit_snapshot,i.count_unit),
      CASE WHEN t.transaction_type='stock_withdrawn' THEN t.performed_by ELSE t.received_by END,
      t.performed_by,t.created_at,(t.created_at AT TIME ZONE 'Africa/Lagos')::date
    FROM inventory_transactions t JOIN inventory_items i ON i.id=t.item_id
    LEFT JOIN inventory_items c ON c.id=i.merged_into_id
    WHERE i.team_id=$1 AND (i.archived_at IS NULL OR i.merged_into_id IS NOT NULL) AND t.transaction_type IN ('stock_withdrawn','supervisor_deduction')
      AND COALESCE(t.notes,'') NOT LIKE 'Meal production %'
      AND (t.created_at AT TIME ZONE 'Africa/Lagos')::date <= $2::date
      AND NOT EXISTS (SELECT 1 FROM inventory_transactions r WHERE r.reverses_transaction_id=t.id)
    ON CONFLICT (transaction_id) DO NOTHING`,[teamId,today]);
}

async function materialize(db,teamId,through) {
    const {rows:batches} = await db.query(`SELECT b.id,b.weight,b.item_count,to_char(b.received_date,'YYYY-MM-DD') AS received_date,
      d.id AS day_id,to_char(d.usage_date,'YYYY-MM-DD') AS usage_date,
      d.opening_portions,d.prepared_portions,d.used_portions,d.portion_basis
    FROM kitchen_usage_batches b LEFT JOIN LATERAL (
      SELECT * FROM kitchen_usage_days WHERE batch_id=b.id AND usage_date<=$2::date ORDER BY usage_date DESC LIMIT 1
    ) d ON TRUE WHERE b.team_id=$1 AND b.received_date<=$2::date`,[teamId,through]);
  for (const batch of batches) {
    let previous = batch.day_id, date = previous ? nextDay(batch.usage_date) : batch.received_date;
    let opening = previous ? closingBalance(batch) : 0;
    let preparedBefore = previous ? Number(batch.opening_portions)+Number(batch.prepared_portions)>0 : false;
    const ids=[], dates=[], parents=[], openings=[], prepared=[];
    const received=Number(batch.weight)>0?Number(batch.weight):Number(batch.item_count||0);
    const basis=batch.portion_basis||(Number(batch.weight)>0?'weight':'count');
    while (date<=through) {
      if (previous && opening===0 && preparedBefore) break;
      const id=randomUUID();
      const first=!previous;
      ids.push(id);dates.push(date);parents.push(previous || null);openings.push(opening);prepared.push(first?received:0);
      if(first){opening=received;preparedBefore=received>0;}
      previous=id;date=nextDay(date);
    }
    if (ids.length) await db.query(`INSERT INTO kitchen_usage_days(id,batch_id,usage_date,previous_day_id,opening_portions,prepared_portions,portion_basis)
      SELECT id,$1,day,parent,opening,prepared,$7 FROM unnest($2::uuid[],$3::date[],$4::uuid[],$5::numeric[],$6::numeric[]) AS x(id,day,parent,opening,prepared)`,
      [batch.id,ids,dates,parents,openings,prepared,basis]);
  }
}

const daySelect = `SELECT d.id,d.batch_id,to_char(d.usage_date,'YYYY-MM-DD') AS usage_date,d.previous_day_id,
  d.opening_portions,d.prepared_portions,d.used_portions,d.version,d.portion_basis,
  COALESCE(i.merged_into_id,b.item_id) AS item_id,b.transaction_id,
  CASE WHEN b.parent_batch_id IS NULL THEN COALESCE(si.display_name,c.item_name,b.item_name) ELSE b.item_name END AS item_name,
  b.weight,b.weight_unit,b.item_count,b.count_unit,
  b.received_by,b.recorded_by,b.received_at,to_char(b.received_date,'YYYY-MM-DD') AS received_date,
  recipient.full_name AS received_name,recorder.full_name AS recorded_name
  FROM kitchen_usage_days d JOIN kitchen_usage_batches b ON b.id=d.batch_id
  JOIN inventory_items i ON i.id=b.item_id LEFT JOIN inventory_items c ON c.id=i.merged_into_id
  LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
  LEFT JOIN users recipient ON recipient.id=b.received_by JOIN users recorder ON recorder.id=b.recorded_by`;

export async function readKitchenDays(pool,teamId,start,end) {
  return withLedger(pool,teamId,async(db,today)=>{
    if (start>end || end>today) throw new Error('Choose a completed or current reporting period.');
    await syncSources(db,teamId,today);
    await materialize(db,teamId,end);
    const {rows} = await db.query(daySelect+` WHERE b.team_id=$1 AND d.usage_date BETWEEN $2::date AND $3::date
      AND (i.archived_at IS NULL OR i.merged_into_id IS NOT NULL)
      ORDER BY d.usage_date,b.item_name,b.id`,[teamId,start,end]);
    return {today,days:rows.map(d=>({...d,remaining:closingBalance(d),carried_forward:!!d.previous_day_id}))};
  });
}

export async function updateKitchenDay(pool,teamId,actorId,dayId,{total,used,version}) {
  return withLedger(pool,teamId,async(db,today)=>{
    const day=(await db.query(daySelect+` WHERE b.team_id=$1 AND d.id=$2 FOR UPDATE OF d`,[teamId,dayId])).rows[0];
    if (!day || day.usage_date!==today) throw new Error('Only today’s usage can be edited.');
    if (version!==day.version) throw new Error('This entry changed. Reload it before saving.');
    const change=portionUpdate(day,total,used);
    await db.query(`INSERT INTO kitchen_usage_history(day_id,changed_by,old_prepared,new_prepared,old_used,new_used,old_portion_basis,new_portion_basis)
      VALUES($1,$2,$3,$4,$5,$6,$7,$7)`,[day.id,actorId,day.prepared_portions,change.prepared,day.used_portions,change.used,day.portion_basis]);
    await db.query(`UPDATE kitchen_usage_days SET prepared_portions=$2,used_portions=$3,version=version+1,updated_at=NOW()
      WHERE id=$1`,[day.id,change.prepared,change.used]);
    return {...day,prepared_portions:change.prepared,used_portions:change.used,remaining:change.remaining,version:day.version+1};
  });
}

export async function splitKitchenStock(pool,teamId,actorId,dayId,{name,quantity,version}) {
  const title=String(name||'').trim(),amount=Number(quantity);
  if(!title||title.length>150||!Number.isFinite(amount)||amount<=0||amount>=1e9||
    Math.abs(amount*1000-Math.round(amount*1000))>0.0001)throw new Error('Enter a title and a positive quantity.');
  return withLedger(pool,teamId,async(db,today)=>{
    const day=(await db.query(daySelect+' WHERE b.team_id=$1 AND d.id=$2 FOR UPDATE OF d',[teamId,dayId])).rows[0];
    if(!day||day.usage_date!==today||day.version!==version)throw new Error('This kitchen entry changed or is from a previous day. Refresh and try again.');
    const basis=day.portion_basis||(Number(day.weight)>0?'weight':'count');
    if(basis==='count'&&!Number.isInteger(amount))throw new Error('Enter a whole count.');
    if(amount>closingBalance(day))throw new Error('Split quantity exceeds the remaining stock.');
    const fromPrepared=Math.min(amount,Number(day.prepared_portions));
    const opening=Number(day.opening_portions)-(amount-fromPrepared),prepared=Number(day.prepared_portions)-fromPrepared;
    if(opening<0)throw new Error('Invalid split balance.');
    const child=(await db.query(`INSERT INTO kitchen_usage_batches(team_id,item_id,parent_batch_id,item_name,weight,weight_unit,item_count,count_unit,
      received_by,recorded_by,received_at,received_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,NOW(),$10::date) RETURNING id`,
      [teamId,day.item_id,day.batch_id,title,basis==='weight'?amount:0,day.weight_unit,basis==='count'?amount:0,day.count_unit,actorId,today])).rows[0];
    await db.query(`UPDATE kitchen_usage_days SET opening_portions=$2,prepared_portions=$3,version=version+1,updated_at=NOW() WHERE id=$1`,[day.id,opening,prepared]);
    await db.query(`INSERT INTO kitchen_usage_days(batch_id,usage_date,opening_portions,prepared_portions,portion_basis)
      VALUES($1,$2::date,0,$3,$4)`,[child.id,today,amount,basis]);
    await db.query(`INSERT INTO kitchen_stock_splits(team_id,source_batch_id,child_batch_id,quantity,basis,created_by)
      VALUES($1,$2,$3,$4,$5,$6)`,[teamId,day.batch_id,child.id,amount,basis,actorId]);
    return {ok:true,batchId:child.id};
  });
}

// Stock was already transferred to the kitchen. Record meal usage of its
// portions without deducting the original inventory a second time.
export async function recordReceivedUsage(pool,teamId,actorId,dayId,input={}) {
  const {total,used,version,mealId,chefId,servings,requestId,portionBasis,productionId,extras=[]}=input;
  if(!Array.isArray(extras)||extras.length>29)throw new Error('A meal can include up to 30 items.');
  return withLedger(pool,teamId,async(db,today)=>{
    if(requestId){
      if(productionId){
        const priorCreate=(await db.query('SELECT id FROM food_production_records WHERE team_id=$1 AND request_id=$2',[teamId,requestId])).rows[0];
        if(priorCreate){if(priorCreate.id!==productionId)throw new Error('This usage reference was already used.');return {ok:true,productionId};}
      }
      const priorUpdate=(await db.query('SELECT production_id FROM food_production_updates WHERE team_id=$1 AND request_id=$2',[teamId,requestId])).rows[0];
      if(priorUpdate){if(productionId&&priorUpdate.production_id!==productionId)throw new Error('This usage reference was already used.');
        return {ok:true,productionId:priorUpdate.production_id};}
      if(!productionId){
        const prior=(await db.query('SELECT * FROM food_production_records WHERE team_id=$1 AND request_id=$2',[teamId,requestId])).rows[0];
        if(prior){if(prior.recipe_snapshot?.dayId!==dayId)throw new Error('Production reference already used.');return {ok:true,productionId:prior.id};}
      }
    }
    const day=(await db.query(daySelect+' WHERE b.team_id=$1 AND d.id=$2 FOR UPDATE OF d',[teamId,dayId])).rows[0];
    if(!day||day.usage_date!==today)throw new Error("Only today's received stock can be edited.");
    if(day.version!==version)throw new Error('This entry changed. Refresh before saving.');
    const savedBasis=day.portion_basis||(Number(day.weight)>0?'weight':'count');
    const basis=portionBasis||savedBasis;
    if(!['weight','count'].includes(basis)||Number(basis==='weight'?day.weight:day.item_count)<=0)
      throw new Error('Select a recorded weight or count.');
    if(basis!==savedBasis&&(!(Number(day.weight)>0)||!(Number(day.item_count)>0)))
      throw new Error('This item needs both weight and count to change its measure.');
    const ratio=basis===savedBasis?1:basis==='count'?Number(day.item_count)/Number(day.weight):Number(day.weight)/Number(day.item_count);
    const convert=value=>Math.round(Number(value)*ratio*1000)/1000;
    const opening=basis===savedBasis?Number(day.opening_portions):convert(day.opening_portions);
    const prepared=basis===savedBasis?Number(day.prepared_portions):convert(day.prepared_portions);
    const previousUsed=basis===savedBasis?Number(day.used_portions):convert(day.used_portions);
    if(basis==='count'&&![opening,prepared,previousUsed].every(Number.isInteger))
      throw new Error('This balance does not convert to a whole count. Keep weight selected.');
    if(basis==='count'&&(!Number.isInteger(total)||!Number.isInteger(used)))
      throw new Error('Count portions must be whole numbers.');
    const adjustedDay={...day,opening_portions:opening,prepared_portions:prepared,used_portions:previousUsed};
    const change=portionUpdate(adjustedDay,total,used);
    const oldUsed=previousUsed;
    if(used<oldUsed)throw new Error('Recorded meal usage cannot be reduced here.');
    const delta=Math.round((used-oldUsed)*1000)/1000;
    if(extras.length&&delta<=0)throw new Error('Enter usage for the first item.');
    let savedProductionId=null;
    if(delta>0){
      if(!mealId||!chefId||!requestId||!Number.isSafeInteger(servings)||servings<1)
        throw new Error('Select a meal, chef and number of servings.');
      const meal=(await db.query('SELECT id,name FROM meal_menu WHERE id=$1 AND team_id=$2',[mealId,teamId])).rows[0];
      const chef=(await db.query("SELECT id,full_name FROM users WHERE id=$1 AND team_id=$2 AND role='chef' AND is_active=TRUE",[chefId,teamId])).rows[0];
      if(!meal||!chef)throw new Error('Select an existing meal and chef.');
      const notes=String(input.notes||'').trim();
      if(notes.length>1000)throw new Error('Notes must be 1,000 characters or fewer.');
      const lines=[{kind:'received',id:day.item_id,name:day.item_name,quantity:delta,unit:basis==='weight'?day.weight_unit:day.count_unit,
        remaining:change.remaining,batchId:day.batch_id,dayId:day.id}];
      const seen=new Set([day.id]);
      for(const extra of extras){
        if(!extra.dayId||seen.has(extra.dayId))throw new Error('Select each received item once.');
        seen.add(extra.dayId);
        const other=(await db.query(daySelect+' WHERE b.team_id=$1 AND d.id=$2 FOR UPDATE OF d',[teamId,extra.dayId])).rows[0];
        if(!other||other.usage_date!==today||other.version!==extra.version)throw new Error('A received item changed. Refresh before saving.');
        const amount=Number(extra.quantity), nextUsed=Math.round((Number(other.used_portions)+amount)*1000)/1000;
        const otherTotal=Number(other.opening_portions)+Number(other.prepared_portions);
        if(!Number.isFinite(amount)||amount<=0||Math.abs(amount*1000-Math.round(amount*1000))>0.0001)
          throw new Error('Enter a positive quantity for each item.');
        const next=portionUpdate(other,otherTotal,nextUsed);
        await db.query(`INSERT INTO kitchen_usage_history(day_id,changed_by,old_prepared,new_prepared,old_used,new_used,old_portion_basis,new_portion_basis)
          VALUES($1,$2,$3,$3,$4,$5,$6,$6)`,[other.id,actorId,other.prepared_portions,other.used_portions,nextUsed,other.portion_basis]);
        await db.query('UPDATE kitchen_usage_days SET used_portions=$2,version=version+1,updated_at=NOW() WHERE id=$1',[other.id,nextUsed]);
        lines.push({kind:'received',id:other.item_id,name:other.item_name,quantity:amount,unit:other.portion_basis==='count'?other.count_unit:other.weight_unit,
          remaining:next.remaining,batchId:other.batch_id,dayId:other.id});
      }
      let production,existingLines=[];
      if(productionId){
        production=(await db.query(`SELECT * FROM food_production_records WHERE id=$1 AND team_id=$2
          AND (produced_at AT TIME ZONE 'Africa/Lagos')::date=$3::date FOR UPDATE`,[productionId,teamId,today])).rows[0];
        if(!production)throw new Error('Only a meal produced today can receive more items.');
        if(production.meal_id!==mealId||production.chef_id!==chefId||Number(production.servings)!==servings)
          throw new Error('Use the meal, chef and servings already recorded for this production.');
        existingLines=Array.isArray(production.consumption_snapshot)?production.consumption_snapshot:[];
        const existingKeys=new Set(existingLines.map(line=>`received:${line.dayId||line.id}`));
        const incomingKeys=new Set(lines.map(line=>`received:${line.dayId||line.id}`));
        const newKeys=[...incomingKeys].filter(key=>!existingKeys.has(key));
        if(existingKeys.size+new Set(newKeys).size>30)throw new Error('A meal can include up to 30 different items.');
        const update=(await db.query(`INSERT INTO food_production_updates(team_id,production_id,request_id,recorded_by)
          VALUES($1,$2,$3,$4) ON CONFLICT(team_id,request_id) DO NOTHING RETURNING id`,[teamId,productionId,requestId,actorId])).rows[0];
        if(!update){
          const prior=(await db.query('SELECT production_id FROM food_production_updates WHERE team_id=$1 AND request_id=$2',[teamId,requestId])).rows[0];
          if(prior?.production_id!==productionId)throw new Error('This usage reference was already used.');
          return {ok:true,productionId};
        }
        const merged=new Map(existingLines.map(line=>[`received:${line.dayId||line.id}:${line.unit}`,line]));
        for(const line of lines){const key=`received:${line.dayId||line.id}:${line.unit}`,prior=merged.get(key);
          const noted={...line,notes};
          merged.set(key,prior?{...noted,quantity:Math.round((Number(prior.quantity)+Number(line.quantity))*1000)/1000,
            notes:[...new Set([prior.notes,notes].filter(Boolean))].join('\n')}:noted);}
        await db.query('UPDATE food_production_records SET consumption_snapshot=$2::jsonb WHERE id=$1',[productionId,JSON.stringify([...merged.values()])]);
      }else{
        production=(await db.query(`INSERT INTO food_production_records
          (team_id,meal_id,chef_id,request_id,servings,recipe_snapshot,consumption_snapshot,recorded_by,notes)
          VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9) RETURNING id`,
          [teamId,mealId,chefId,requestId,servings,JSON.stringify({dayId,meal:meal.name,chef:chef.full_name}),
            JSON.stringify(lines),actorId,notes])).rows[0];
        savedProductionId=production.id;
      }
    }
    await db.query(`INSERT INTO kitchen_usage_history(day_id,changed_by,old_prepared,new_prepared,old_used,new_used,old_portion_basis,new_portion_basis)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[day.id,actorId,day.prepared_portions,change.prepared,day.used_portions,used,savedBasis,basis]);
    await db.query(`UPDATE kitchen_usage_days SET opening_portions=$2,prepared_portions=$3,used_portions=$4,portion_basis=$5,version=version+1,updated_at=NOW()
      WHERE id=$1`,[day.id,opening,change.prepared,used,basis]);
    return {ok:true,productionId:productionId||savedProductionId};
  });
}

// Opening balances are never treated as prepared or received quantities.
export function summarizeKitchenWeek(days,start,end) {
  const batches=new Map();
  for (const day of [...days].sort((a,b)=>a.usage_date.localeCompare(b.usage_date))) {
    if (day.usage_date<start || day.usage_date>end) continue;
    const batch=batches.get(day.batch_id) || {batch_id:day.batch_id,item_id:day.item_id,item_name:day.item_name,
      weight:day.weight,weight_unit:day.weight_unit,item_count:day.item_count,count_unit:day.count_unit,
      received_date:day.received_date,prepared:0,used:0,remaining:0,carried_forward:false,days:[]};
    batch.prepared+=Number(day.prepared_portions);
    batch.used+=Number(day.used_portions);
    batch.remaining=closingBalance(day);
    batch.carried_forward ||= !!day.previous_day_id && day.usage_date===start;
    batch.days.push(day);
    batches.set(day.batch_id,batch);
  }
  return [...batches.values()].map(b=>({...b,received_in_week:b.received_date>=start && b.received_date<=end}));
}

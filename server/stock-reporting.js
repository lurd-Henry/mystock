import { registers } from './daily-stock-posting.js';
import { classifyReportRows } from './protein-classification-store.js';

export function reportDate(value) {
  if(value==null||value==='')return true;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
export function reportRange(query) {
  const from=query.from||'',to=query.to||'';
  return reportDate(from)&&reportDate(to)&&(!from||!to||from<=to)?{from,to}:null;
}
// Date bounds are inclusive in West Africa time. Queries are read-only.
export async function deductionReport(pool,team,{from,to},limit=null,offset=0) {
  const values=[team,from||null,to||null];
  const where=`FROM (
    SELECT t.id,t.created_at,COALESCE(si.display_name,ci.item_name,i.item_name) AS item_name,t.quantity,t.count_quantity,
      COALESCE(t.weight_unit_snapshot,i.unit) AS unit,COALESCE(t.count_unit_snapshot,i.count_unit) AS count_unit,
      t.notes,t.transaction_type,u.full_name AS performed_by,r.full_name AS received_by,i.team_id,
      EXISTS (SELECT 1 FROM inventory_transactions rev WHERE rev.reverses_transaction_id=t.id
        OR (t.transaction_type='order_deduction' AND t.reference_id IS NOT NULL
          AND rev.item_id=t.item_id AND rev.transaction_type='order_reversal' AND rev.reference_id=t.reference_id)) AS reversed
    FROM inventory_transactions t JOIN inventory_items i ON i.id=t.item_id LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
      LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
      LEFT JOIN users u ON u.id=t.performed_by LEFT JOIN users r ON r.id=t.received_by
    WHERE t.transaction_type IN ('stock_withdrawn','supervisor_deduction','order_deduction')
    UNION ALL
    SELECT m.id,m.created_at,COALESCE(si.display_name,ci.name,i.name),m.previous_quantity-m.new_quantity,0::numeric,m.unit,NULL::text,
      COALESCE(m.reason,CASE WHEN m.action='spoilage' THEN 'Ingredient spoilage' ELSE 'Kitchen ingredient usage' END),
      m.action,u.full_name,NULL::text,i.team_id,FALSE
    FROM ingredient_stock_movements m JOIN ingredient_catalog i ON i.id=m.ingredient_id
      LEFT JOIN ingredient_catalog ci ON ci.id=i.merged_into_id
      LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
      LEFT JOIN users u ON u.id=m.actor_id
    WHERE m.action IN ('deduction','spoilage') AND m.previous_quantity>m.new_quantity
    ) t WHERE t.team_id=$1
      AND ($2::date IS NULL OR t.created_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Lagos'))
      AND ($3::date IS NULL OR t.created_at < (($3::date+1)::timestamp AT TIME ZONE 'Africa/Lagos'))`;
  const count=(await pool.query('SELECT count(*)::int AS count '+where,values)).rows[0].count;
  const paging=limit==null?'':' LIMIT $4 OFFSET $5';
  const rows=(await pool.query(`SELECT t.id,t.created_at,t.item_name,t.quantity,t.count_quantity,
    t.unit,t.count_unit,t.notes,t.transaction_type,t.performed_by,t.received_by,t.reversed
    ${where} ORDER BY t.created_at DESC,t.id DESC${paging}`,limit==null?values:[...values,limit,offset])).rows;
  return {rows:await classifyReportRows(pool,team,rows),count};
}
export async function dailyRegisterReport(pool,team,kind,{from,to},limit=null,offset=0) {
  if(!Object.hasOwn(registers,kind))throw new Error('Unknown register');
  const reg=registers[kind];
  const rows=(await pool.query(`SELECT s.*,COALESCE(si.display_name,${kind==='supply'?'NULL':'sg.display_name'},ci.item_name,${kind==='supply'?'NULL':'cg.name'},s.item_name) AS item_name,
    s.${reg.time} AS entry_time,u.full_name AS recorded_by_name
    ${kind==='supply'?',r.bad_stock_id,r.reversed_at':''}
    FROM ${reg.table} s LEFT JOIN users u ON u.id=s.recorded_by
    LEFT JOIN inventory_items i ON i.id=s.inventory_item_id LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
    LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
    ${kind==='supply'?'':'LEFT JOIN ingredient_catalog g ON g.id=s.ingredient_id LEFT JOIN ingredient_catalog cg ON cg.id=g.merged_into_id LEFT JOIN stock_identities sg ON sg.id=g.stock_identity_id'}
    ${kind==='supply'?'LEFT JOIN bad_stock_resupplies r ON r.daily_supply_id=s.id':''}
    WHERE s.team_id=$1 AND ($2::date IS NULL OR s.${reg.date}>=$2::date)
      AND ($3::date IS NULL OR s.${reg.date}<=$3::date)
    ORDER BY s.${reg.time} DESC,s.id DESC${limit==null?'':' LIMIT $4 OFFSET $5'}`,
    [team,from||null,to||null,...(limit==null?[]:[limit,offset])])).rows;
  return classifyReportRows(pool,team,rows);
}

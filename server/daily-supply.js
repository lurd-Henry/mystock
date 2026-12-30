import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { postDailyStock, parsePurchasePrice, PostingError, registers } from './daily-stock-posting.js';
import { dailyRegisterReport, reportRange } from './stock-reporting.js';
import { destinations } from './purchase-matching.js';

export const supplyUnits = ['pieces','pack','crate','carton','bag','bottle','basket','box','tray','other','set','pair'];

export function validSupplyDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
}

export function parseSupply(input = {}) {
  const name = typeof input.itemName === 'string' ? input.itemName.trim() : '';
  const count = input.count == null || input.count === '' ? null : Number(input.count);
  const weight = input.weightKg == null || input.weightKg === '' ? null : Number(input.weightKg);
  const volume = input.volumeLitres == null || input.volumeLitres === '' ? null : Number(input.volumeLitres);
  const unit = count == null ? null : input.countUnit;
  if (!name || name.length > 150) return { error:'Enter an item name of up to 150 characters.' };
  if (count != null && (!Number.isInteger(count) || count < 1 || count > 2147483647 || !supplyUnits.includes(unit)))
    return { error:'Enter a positive whole count and select its unit.' };
  if (weight != null && (!Number.isFinite(weight) || weight <= 0 || weight > 999999999.999 || Math.abs(weight*1000-Math.round(weight*1000)) > 0.0001))
    return { error:'Enter a positive weight in kg with up to three decimal places.' };
  if(volume!=null&&(!Number.isFinite(volume)||volume<=0||volume>999999999.999||Math.abs(volume*1000-Math.round(volume*1000))>0.0001))return {error:'Enter a positive volume in litres with up to three decimal places.'};
  if(volume!=null&&(weight!=null||count!=null))return {error:'Enter volume separately from weight or count.'};
  if (count == null && weight == null && volume==null) return { error:'Enter a count, weight, or volume.' };
  return { name, count, unit, weight, ...(volume!=null?{volume}:{}) };
}

export function createDailyRegisterRouter({pool, authenticate, allow},kind) {
  const reg=registers[kind];
  const router = Router();
  router.use(authenticate);
  router.get('/report', allow('inventory_supervisor','admin'), async (req,res)=>{
    const range=reportRange(req.query);
    const limit=req.query.limit==null?null:Number(req.query.limit),offset=Number(req.query.offset||0);
    if(!range||(limit!=null&&(!Number.isInteger(limit)||limit<1||limit>1000))||!Number.isSafeInteger(offset)||offset<0)
      return res.status(400).json({message:'Choose a valid date range and page.'});
    try {
      const rows=await dailyRegisterReport(pool,req.user.teamId,kind,range,limit==null?null:limit+1,offset);
      res.json({entries:limit==null?rows:rows.slice(0,limit),nextOffset:limit!=null&&rows.length>limit?offset+limit:null});
    }
    catch {res.status(500).json({message:'Could not load the report.'});}
  });
  router.get('/calendar', async (req,res) => {
    const month = String(req.query.month || '');
    if (!validSupplyDate(month+'-01')) return res.status(400).json({message:'Choose a valid month.'});
    try {
      const {rows} = await pool.query(`SELECT to_char(${reg.date},'YYYY-MM-DD') AS date,COUNT(*)::int AS count
        FROM ${reg.table} WHERE team_id=$1 AND ${reg.date} >= $2::date AND ${reg.date} < $2::date + INTERVAL '1 month'
        GROUP BY ${reg.date} ORDER BY ${reg.date}`,[req.user.teamId,month+'-01']);
      res.json({days:rows});
    } catch { res.status(500).json({message:'Could not load the supply calendar.'}); }
  });
  router.get('/', async (req,res) => {
    const date = String(req.query.date || '');
    if (!validSupplyDate(date)) return res.status(400).json({message:'Choose a valid supply date.'});
    try {
      const {rows} = await pool.query(`SELECT s.*,COALESCE(si.display_name,${kind==='supply'?'NULL':'sg.display_name'},ci.item_name,${kind==='supply'?'NULL':'cg.name'},s.item_name) AS item_name,
        s.${reg.time} AS supplied_at,
        to_char(s.${reg.date},'YYYY-MM-DD') AS entry_date,u.full_name AS recorded_by_name
        ${kind==='supply'?`,r.bad_stock_id,r.reversed_at`:''}
        FROM ${reg.table} s JOIN users u ON u.id=s.recorded_by
        LEFT JOIN inventory_items i ON i.id=s.inventory_item_id LEFT JOIN inventory_items ci ON ci.id=i.merged_into_id
        LEFT JOIN stock_identities si ON si.id=i.stock_identity_id
        ${kind==='supply'?'':'LEFT JOIN ingredient_catalog g ON g.id=s.ingredient_id LEFT JOIN ingredient_catalog cg ON cg.id=g.merged_into_id LEFT JOIN stock_identities sg ON sg.id=g.stock_identity_id'}
        ${kind==='supply'?'LEFT JOIN bad_stock_resupplies r ON r.daily_supply_id=s.id':''}
        WHERE s.team_id=$1 AND s.${reg.date}=$2::date ORDER BY s.${reg.time} DESC,s.id`,[req.user.teamId,date]);
      res.json({entries:rows});
    } catch { res.status(500).json({message:'Could not load daily supplies.'}); }
  });
  return router;
}

export async function saveDailyRegister(pool,kind,req,res) {
    if(!Object.hasOwn(registers,kind))return res.status(400).json({message:'Unknown daily register.'});
    const value = parseSupply(req.body || {});
    if (value.error) return res.status(400).json({message:value.error});
    if(kind==='purchase'&&value.volume)return res.status(400).json({message:'Record volume through Daily Supply.'});
    if ((value.count||0)>=1e9) return res.status(400).json({message:'Count exceeds the supported inventory quantity.'});
    const body=req.body || {}, requestId=body.requestId || randomUUID();
    if (typeof requestId!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))
      return res.status(400).json({message:'Invalid entry reference.'});
    const category=typeof body.category==='string'?body.category.trim():'';
    const storageLocation=typeof body.storageLocation==='string'?body.storageLocation.trim():'';
    if(category.length>100||storageLocation.length>150)return res.status(400).json({message:'Category or storage location is too long.'});
    const pricing=kind==='purchase'?parsePurchasePrice(body,value):null;
    if(pricing?.error)return res.status(400).json({message:pricing.error});
    if(kind==='purchase'&&!destinations.includes(body.destination))return res.status(400).json({message:'Choose a stock destination.'});
    try {
      const resupplyId=kind==='supply'?body.badStockId||null:null;
      if(resupplyId&&(typeof resupplyId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resupplyId)))
        return res.status(400).json({message:'Choose a valid bad-stock record.'});
      const entry=await postDailyStock(pool,req.user,kind,value,requestId,{category,storageLocation,resupplyId,
        destination:body.destination,matchId:body.matchId,createNew:body.createNew===true},pricing);
      res.status(201).json({entry});
    } catch (error) {
      if(error instanceof PostingError)return res.status(error.status).json({message:error.message});
      res.status(500).json({message:'Could not save the '+kind+' entry.'});
    }
}

export const createDailySupplyRouter = deps => createDailyRegisterRouter(deps,'supply');
export const createDailyPurchaseRouter = deps => createDailyRegisterRouter(deps,'purchase');

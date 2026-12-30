// Reporting taxonomy only. A parent category is never a stock identity.
const parents={
  Beef:['beef'],Chicken:['chicken'],Turkey:['turkey'],'Goat meat':['goat meat','goat'],
  Lamb:['lamb'],Mutton:['mutton'],Pork:['pork'],Duck:['duck'],Rabbit:['rabbit'],Venison:['venison'],
  Fish:['fish','snapper','croaker','salmon','tilapia','tuna','hake','cod','mackerel','herring','sardine','catfish','haddock','trout','barracuda','grouper','whiting'],
  Prawn:['prawn'],Shrimp:['shrimp'],Crab:['crab'],Lobster:['lobster'],Calamari:['calamari'],
  Squid:['squid'],Mussel:['mussel'],Oyster:['oyster'],Scallop:['scallop'],Crayfish:['crayfish']
};
export const proteinCategories=Object.keys(parents);
export const proteinNameKey=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const plural={prawns:'prawn',crabs:'crab',lobsters:'lobster',chickens:'chicken',turkeys:'turkey',sardines:'sardine',
  mussels:'mussel',oysters:'oyster',scallops:'scallop',laps:'lap',wings:'wing',breasts:'breast',thighs:'thigh',
  strips:'strip',cubes:'cube',rings:'ring',fillets:'fillet',steaks:'steak',livers:'liver',shrimps:'shrimp'};
const aliases=new Map(Object.entries(parents).flatMap(([parent,names])=>names.map(n=>[n,parent])));
const descriptors=new Set(('fresh frozen chilled raw cooked grilled marinated smoked boiled dried peeled cleaned chopped diced sliced '+
  'whole boneless skinless skin on off minced mince ground topside tenderloin sirloin flank brisket rib ribs strip cube '+
  'lap leg thigh breast wing drumstick fillet steak ring meat liver kidney heart tail head claw offal belly shoulder '+
  'ham chop cut portion large medium small tiger king jumbo black white red yellow '+
  'lean bone in breastbone').split(' '));
const excluded=new Set(('oil seasoning seasonings spice spices sauce stock broth bouillon cube cubes powder flavour flavor '+
  'flavouring flavoring paste extract feed treat treats chips crisps crackers essence concentrate').split(' '));
const categoryHint=/\b(proteins?|meats?|poultry|seafoods?|fish)\b/i;

export function classifyProtein(name,category='',overrides=[]) {
  const key=proteinNameKey(name);
  const override=overrides instanceof Map?overrides.get(key):overrides.find(r=>r.product_key===key);
  if(override!==undefined){
    const parent=typeof override==='string'?override:override.parent_category;
    return {parent:parent||null,status:parent?'manual':'excluded'};
  }
  const words=key.split(' ').filter(Boolean).map(w=>plural[w]||w);
  // "Beef cubes" is a cut, while "beef stock cubes" is a prepared product.
  const found=new Set(words.map(w=>aliases.get(w)).filter(Boolean));
  if(!found.size)return {parent:null,status:categoryHint.test(category)?'review':'unclassified'};
  if(words.some(w=>excluded.has(w)&&w!=='cube'&&w!=='cubes')||found.size>1)
    return {parent:null,status:'review'};
  const unknown=words.filter(w=>!aliases.has(w)&&!descriptors.has(w));
  if(unknown.length)return {parent:null,status:'review'};
  return {parent:[...found][0],status:'automatic'};
}

// Summaries keep incompatible units separate. Products retain their own
// reconciled quantities, locations and thresholds.
export function annotateProteinGroups(groups,overrides=[]) {
  const byTeam=new Map();
  for(const g of groups){
    if(!byTeam.has(g.team_id))byTeam.set(g.team_id,[]);
    byTeam.get(g.team_id).push(g);
  }
  for(const [team,items] of byTeam){
    const scoped=Array.isArray(overrides)?overrides.filter(r=>r.team_id===team):[];
    const summaries=new Map();
    for(const g of items){
      const classification=classifyProtein(g.name,g.category,scoped);
      g.proteinClassification=classification;
      if(!classification.parent)continue;
      let summary=summaries.get(classification.parent);
      if(!summary){summary={category:classification.parent,totals:{},products:[]};summaries.set(classification.parent,summary);}
      const measures=(g.measures||[g]).map(m=>({unit:m.unit,quantity:m.quantity,threshold:m.threshold,status:m.level}));
      for(const m of measures)summary.totals[m.unit]=Math.round(((summary.totals[m.unit]||0)+m.quantity)*1e6)/1e6;
      summary.products.push({name:g.name,itemKey:g.item_key,measures});
    }
    for(const summary of summaries.values()){
      summary.status=Object.values(summary.totals).some(n=>n>0)?'In Stock':'Out of Stock';
      summary.products.sort((a,b)=>a.name.localeCompare(b.name));
    }
    for(const g of items)if(g.proteinClassification.parent)
      g.proteinSummary=summaries.get(g.proteinClassification.parent);
  }
  return groups;
}

export function proteinSummariesForAlerts(items){
  const summaries=new Map();
  for(const item of items)if(item.proteinSummary){
    const s=item.proteinSummary;
    summaries.set(item.team_id+':'+s.category,s);
  }
  return [...summaries.values()].sort((a,b)=>a.category.localeCompare(b.category));
}
export const proteinTotals=summary=>Object.entries(summary.totals).map(([unit,q])=>q+' '+unit).join(' / ');

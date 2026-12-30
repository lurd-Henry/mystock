import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyProtein, proteinNameKey } from './protein-classification.js';
import { reconcileStock } from './stock-reconciliation.js';
import { restockItems } from './stock-email.js';
import { restockHtml } from './restock-report.js';
import { restockPdf } from './restock-pdf.js';

const record=(name,quantity,location='inventory',sourceId=name)=>({
  team_id:'t',name,quantity,location,sourceId,unit:'kg',threshold:5
});
test('controlled taxonomy distinguishes products, seafood families and non-food uses',()=>{
  for(const [name,parent] of [
    ['Sliced Beef','Beef'],['Topside Beef','Beef'],['Beef Strips','Beef'],['Beef Cubes','Beef'],['Beef Mince','Beef'],
    ['Chicken Laps','Chicken'],['Chicken Wings','Chicken'],['Sliced Turkey','Turkey'],['Goat meat','Goat meat'],
    ['Calamari Rings','Calamari'],['Whole Calamari','Calamari'],['Tiger Prawns','Prawn'],
    ['King Prawns','Prawn'],['Shrimp','Shrimp'],['Crab Meat','Crab'],['Lobster','Lobster'],
    ['Snapper Fillet','Fish'],['Croaker','Fish'],['Salmon','Fish'],['Tilapia','Fish'],['Squid','Squid']
  ])assert.equal(classifyProtein(name).parent,parent,name);
  for(const name of ['Fish Oil','Beef Seasoning','Fish and Prawns','Mystery protein'])
    assert.equal(classifyProtein(name,'Protein').status,'review',name);
  assert.equal(classifyProtein('Fish Oil').parent,null);
  assert.equal(classifyProtein('Rice').status,'unclassified');
  assert.deepEqual(classifyProtein('Mystery cut','', [{product_key:proteinNameKey('Mystery cut'),parent_category:'Beef'}]),
    {parent:'Beef',status:'manual'});
});
test('individual shortages remain separate while category totals include both locations',()=>{
  const rows=[record('Sliced Beef',0),record('Topside Beef',10),record('Beef Strips',5),
    record('Sliced Beef',2,'kitchen','Sliced Beef')];
  const groups=reconcileStock(rows),sliced=groups.find(g=>g.name==='Sliced Beef');
  assert.equal(groups.length,3);assert.equal(sliced.quantity,2);assert.equal(sliced.level,'low');
  assert.equal(sliced.report.main.status,'Out of Stock');
  assert.equal(sliced.proteinSummary.totals.kg,17);
  assert.equal(sliced.proteinSummary.status,'In Stock');
  assert.ok(restockItems(groups,'t').some(g=>g.name==='Sliced Beef'));
  const html=restockHtml(restockItems(groups,'t'));
  assert.match(html,/Topside Beef/);assert.match(html,/Beef category/);
  assert.match(restockPdf(restockItems(groups,'t')).toString(),/Topside Beef/);
});
test('zero category, distinct cuts and seafood, linked transfers and incompatible units',()=>{
  const groups=reconcileStock([record('Calamari Rings',0),record('Whole Calamari',5),
    record('Chicken Wings',0),record('Chicken Laps',10),record('Snapper',3),record('Prawns',4),
    record('Sliced Beef',5),record('Sliced Beef',5,'kitchen','Sliced Beef'),record('Topside Beef',0),
    {...record('Sliced Beef',2,'inventory','other'),unit:'pieces',identityId:'separate'}]);
  assert.equal(groups.find(g=>g.name==='Calamari Rings').level,'out');
  assert.equal(groups.find(g=>g.name==='Calamari Rings').proteinSummary.status,'In Stock');
  assert.equal(groups.find(g=>g.name==='Chicken Wings').level,'out');
  assert.equal(groups.find(g=>g.name==='Snapper').proteinSummary.category,'Fish');
  assert.equal(groups.find(g=>g.name==='Prawns').proteinSummary.category,'Prawn');
  assert.equal(groups.find(g=>g.name==='Sliced Beef').measures.find(m=>m.unit==='kg').quantity,10);
  const zero=reconcileStock([record('Sliced Beef',0),record('Topside Beef',0)]);
  assert.equal(zero[0].proteinSummary.status,'Out of Stock');
  assert.equal(zero[0].proteinSummary.totals.kg,0);
  const mixed=groups.find(g=>g.name==='Topside Beef').proteinSummary.totals;
  assert.equal(mixed.kg,10);assert.equal(mixed.pieces,2);
});
test('manual classifications are scoped to a team and never merge product balances',()=>{
  const rows=[record('Mystery cut',2),record('Sliced Beef',10)];
  const overrides=[{team_id:'t',product_key:'mystery cut',parent_category:'Beef'},
    {team_id:'other',product_key:'sliced beef',parent_category:'Pork'}];
  const groups=reconcileStock(rows,[],overrides);
  assert.equal(groups.length,2);assert.equal(groups[0].quantity,2);
  assert.equal(groups[0].proteinSummary.totals.kg,12);
  assert.equal(groups[1].proteinClassification.parent,'Beef');
});
test('a named kitchen split remains a separate product even with a preparation prefix',()=>{
  const groups=reconcileStock([record('Chicken Laps',5),
    {...record('Grilled Chicken Laps',3,'kitchen','split-batch'),sourceName:null}]);
  assert.equal(groups.length,2);
  assert.equal(groups.find(g=>g.name==='Chicken Laps').quantity,5);
  assert.equal(groups.find(g=>g.name==='Grilled Chicken Laps').quantity,3);
  assert.equal(groups[0].proteinSummary.totals.kg,8);
});

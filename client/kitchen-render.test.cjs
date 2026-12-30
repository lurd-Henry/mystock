const test=require('node:test');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const Module=require('node:module');
const {buildSync}=require('esbuild');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');

function loadComponent(file) {
  const result=buildSync({entryPoints:[resolve(__dirname,file)],bundle:true,write:false,platform:'node',
    format:'cjs',packages:'external',jsx:'automatic',define:{'import.meta.env':'{}'},loader:{'.css':'empty'}});
  const compiled=new Module(resolve(__dirname,'render-check.cjs'),module);
  compiled.filename=resolve(__dirname,'render-check.cjs');
  compiled.paths=module.paths;
  compiled._compile(result.outputFiles[0].text,compiled.filename);
  return compiled.exports;
}

test('kitchen portal renders its mobile navigation',()=>{
  const Portal=loadComponent('src/KitchenPortal.jsx').default;
  const html=renderToStaticMarkup(React.createElement(Portal,{readDays:async()=>({days:[]}),saveDay:async()=>{},recordUsage:async()=>{}}));
  for(const text of ['Today','Daily','Weekly','Ingredients'])assert.ok(html.includes(text));
});

test('kitchen ingredient form renders catalogue names',()=>{
  const {KitchenStock}=loadComponent('src/IngredientOperations.jsx');
  const html=renderToStaticMarkup(React.createElement(KitchenStock,{ingredients:[{id:'rice',name:'Rice',stock_quantity:5,stock_unit:'kg'}],recordUsage:async()=>{}}));
  assert.ok(html.includes('Rice'));
  assert.ok(html.includes('Deduct ingredient'));
});

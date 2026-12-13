const assert = require("node:assert/strict");
const {test} = require("node:test");
const {readFileSync, readdirSync} = require("node:fs");
const ts = require("typescript");
const React = require("react");
const {renderToStaticMarkup} = require("react-dom/server");
let pathname;
function load(name,mocks={}) {
  const result={};
  const js=ts.transpileModule(readFileSync('src/components/shell/'+name,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('exports','require',js)(result,k=>mocks[k]??require(k));
  return result;
}
const nav=load('nav.ts');
const mocks={"./nav":nav,"./Icon":{Icon:()=>null},"next/navigation":{usePathname:()=>pathname},"next/link":{default:({prefetch,...props})=>React.createElement("a",props)}};
const {Sidebar}=load('Sidebar.tsx',mocks);
const {TabStrip}=load('TabStrip.tsx',mocks);
test("Each page has an explicit destination, one workspace tab and no duplicate menu selections",()=>{
 for(const file of readdirSync('src/app',{recursive:true}).filter(x=>x.endsWith('/page.tsx'))){
  pathname='/'+file.replace('/page.tsx','').replace(/\[[^\]]+\]/g,'test');
  const section=nav.sectionFor(pathname);
  if(pathname!='/octo') assert.notEqual(section.href,'/octo',pathname);
  const sidebar=renderToStaticMarkup(React.createElement(Sidebar));
  const tabs=renderToStaticMarkup(React.createElement(TabStrip));
  assert.equal((tabs.match(/aria-current=/g)||[]).length,1,pathname);
  const auxiliary=['/search','/notifications','/style/buttons','/sign-in'].includes(pathname);
  assert.equal((sidebar.match(/aria-current=/g)||[]).length,auxiliary?0:1,pathname);
 }
});
test("Detail and standalone routes select the right parent",()=>{
 for(const [path,parent] of Object.entries({
  '/dropship-catalogue/1/sample':'/dropship-catalogue','/turnkey-projects/new':'/turnkey-projects',
  '/refund':'/wallet','/rfq':'/requests','/cart':'/products','/shipping':'/shipments','/pay':'/wallet'
 }))assert.equal(nav.menuFor(path),parent);
});

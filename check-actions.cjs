const ts=require('typescript'),fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core'),React=require('react'),render=require('react-dom/server').renderToStaticMarkup,h=React.createElement;
const read=p=>fs.readFileSync(p,'utf8'),dir='src/components/catalogue/', id='12345678-1234-1234-1234-123456789012';
let stock={product_id:id,ready_to_ship:true,qc_passed:true,samples_available:true,own_units:12};
const offer={product_id:id,title:'Test cable',unit_cents:110,sample_fee_cents:100,processing_cents:50,extra_cents:10,choices:[{id,prices:[110,110,110]}]};
const nil=()=>null,Link=({id,href,children,className})=>h('a',{href,id,className},children);
const mods={'next/link':{__esModule:true,default:Link},'@/lib/sample-mode':{sampleSandboxOnly:true},'@/lib/sample-route':{sampleId:/^[a-f0-9-]{36}$/},'@/components/country':{CountryPicker:nil},'@/lib/shipping-parcel':{destinations:['US']},'@/lib/destination-memory':{cleanCountry:()=> 'US'},'@/lib/supabase/server':{createClient:async()=>({rpc:async()=>({data:[offer]})})},'./Photo':{Photo:nil},'./parts':{},'server-only':{},'@supabase/supabase-js':{}};
function load(name,s=read(dir+name+'.tsx')){
 const m={};new Function('exports','require',ts.transpileModule(s,{compilerOptions:{jsx:4,target:9,module:1},fileName:'x.tsx'}).outputText)(m,n=>mods[n]||require(n));mods['./'+name]=m;return m;
}
load('sample-offer',read(dir+'sample-offer.ts'));load('SamplePitch');load('GuestSample');
const facts=load('HqFacts');facts.publicDetails=async()=>({stock});facts.publicStock=async()=>new Map([[id,stock]]);
const {DropshipPreview}=load('DropshipPreview');
const signed=read('src/app/dropship-catalogue/page.tsx').split('function DropshipCard')[1];
const {DropshipCard}=load('Signed',`const {Availability}=require('./HqFacts'),Link=require('next/link').default,PATH='/dropshipping',withParams=x=>x,onHand=()=>2,stockChip=()=>({}),unitPriceCents=()=>100,imageUrl=()=>null,sku=()=>'',cardTitle=x=>x,Chip=()=>null,LiveLanded=()=>null,ProductActions=()=>null,usd=x=>x; export function DropshipCard`+signed);
const css='*{box-sizing:border-box}body{margin:0;font:16px Arial}main{container:workspace / inline-size}.w-full{width:100%}'+read('src/app/catalogue.css');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'});try{
for(const width of [1440,390,320]){
const p=await browser.newPage({viewport:{width,height:900},isMobile:width<500});p.setDefaultTimeout(3000);
const show=async node=>p.setContent('<meta name="viewport" content="width=device-width"><style>'+css+'</style><main class="customer-content">'+render(node)+'</main>');
for(const held of [false,true]){
stock.qc_passed=!held;
for(const node of [await DropshipPreview({}),await DropshipPreview({id}),h(DropshipCard,{availability:stock,p:{...offer,stock_status:'in'},country:'US'})]){
await show(node);const btn=p.locator('.cc-sample-buy');assert.equal(await btn.count(),held?0:1);
assert.equal(await p.locator('[data-ready=true]').count(),held?0:1);
if(!held){assert.equal(await btn.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(198, 40, 40)');assert.ok(await p.locator('body').evaluate(e=>e.scrollWidth)<=width);
const jump=p.locator('.cc-sample-pitch a');if(await jump.count()){const target=await jump.getAttribute('href');assert.equal(await p.locator(target).count(),1);await jump.click()}else assert.ok((await btn.getAttribute('href')).endsWith('/sample?country=US'));}
}
}
console.log('passed',width);await p.close();
}
}finally{await browser.close()}})()

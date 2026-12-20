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
mods['@/lib/catalogue-page']=load('page',read('src/lib/catalogue-page.ts'));
mods['./LiveRates']={RatesContext:React.createContext({phase:'ready',results:new Map()})};
const {Refine,rank}=load('Refine');
const shared=`const Link=require("next/link").default,Chip=()=>null,ProductActions=()=><div><button>♡ Save</button><button>Compare</button></div>,cardTitle=x=>x,Photo=()=>null;`;
const source=read('src/app/products/page.tsx').split('className="cc-grid cc-sourcing-grid mt-4">')[1].split('</article>')[0];
const {Source}=load('Source',shared+`const money=()=>"US$10.99",orderQuantity=()=>"1,000 units";export function Source({products}){return <div className="cc-grid cc-sourcing-grid mt-4">`+source+'</article>))}</div>}');
const {TurnkeyCardView}=load('Project',shared+`const PATH='/turnkey',publicMediaUrl=()=>null,withParams=x=>x;export function TurnkeyCardView`+read('src/app/turnkey/page.tsx').split('function TurnkeyCardView')[1]);
const {DropshipCard}=load('Drop',shared+`const {Availability}=require('./HqFacts'),PATH='/dropshipping',withParams=x=>x,onHand=()=>2,stockChip=()=>({}),unitPriceCents=()=>100,imageUrl=()=>null,sku=()=>'DS-000014',LiveLanded=({id})=><div data-id={id}>US$ 12.45</div>,usd=()=>'US$ 9.50';export function DropshipCard`+read('src/app/dropship-catalogue/page.tsx').split('function DropshipCard')[1]);
const css='*{box-sizing:border-box;margin:0}body{font:16px Arial}main{container:workspace / inline-size}a{display:inline-flex;align-items:center}.flex{display:flex}.grow{flex-grow:1}.flex-wrap{flex-wrap:wrap}'+read('src/app/catalogue.css');
const rows=Array.from({length:60},(_,i)=>({...offer,...stock,id:String(i),product_id:String(i),project_id:String(i),title:'High-speed braided cable with reinforced plugs and numbered model '+i,moq:1000,category:'Accessories',short_reason:'Main equipment: desks and chairs',price:100,processing:10,sample:true}));
const html='<meta name="viewport" content="width=device-width"><style>'+css+'</style><main class="customer-content">'+render(h(Source,{products:rows}))+render(h(Refine,{items:rows,live:false},rows.map(p=>h(DropshipCard,{key:p.id,p,country:'US',availability:p}))))+render(h('div',{className:'cc-grid cc-turnkey-grid'},rows.slice(0,30).map(p=>h(TurnkeyCardView,{key:p.id,p}))))+'</main>';
const prices=new Map(rows.map((x,i)=>[x.id,{cheapest:{priceMinor:100-i}}]));
assert.equal(rank(rows,prices)[0].index,59);
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});try{
for(const [width,space,n,t] of [[1440,1160,6,3],[1126,846,6,3],[768,730,4,2],[390,358,2,1],[320,288,2,1]]){
const p=await b.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
await p.setContent(html);await p.addStyleTag({content:'main{width:'+space+'px}'});
for(const cls of ['.cc-sourcing-grid','.cc-drop-grid','.cc-turnkey-grid']){
const g=await p.locator(cls).evaluate(e=>[getComputedStyle(e).gridTemplateColumns.split(' ').length,e.children.length,new Set([...e.children].map(c=>c.offsetTop)).size,[...e.children].filter(c=>c.scrollWidth>c.clientWidth+1).length]);
console.log('Verified',width,cls,...g);assert.equal(g[0],cls.includes('turnkey')?t:n);assert.equal(g[1],cls.includes('turnkey')?30:60);if(width>1000)assert.equal(g[2],10);assert.equal(g[3],0);
}
assert.equal(await p.locator('.cc-sample-buy').count(),60);assert.equal(await p.locator('[data-id="59"]').count(),1);
await p.close();
}
}finally{await b.close()}})()

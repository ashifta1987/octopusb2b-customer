// OctopusB2B independent catalogue. Node 24, no dependencies.
// Set OCTOPUS_STORE_KEY on your private server and run node octopus-store.mjs.
// Keep checkout off. Never paste your key in chat or browser code.
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';

const page=String.raw`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Collection</title>
<style>
body{overflow-wrap:anywhere;margin:5vw auto;width:90%;max-width:1200px;font:16px system-ui;color:#183533;background:#faf9f5}
header{border-bottom:1px solid #bbc9be;padding-bottom:1em;letter-spacing:.12em;text-transform:uppercase;font-size:.8rem}
h1{font:normal clamp(2.8rem,7vw,6rem) Georgia;margin:.5em 0}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:2rem}
article{min-width:0;max-width:400px}img{width:100%;aspect-ratio:1;object-fit:contain;background:white;border-radius:12px}
h2{font-size:1rem;font-weight:500}b{color:#236955}
</style>
<header>Collection · Catalogue only</header><h1>Collection</h1><p role="status">Loading…</p><main></main>
<script>
const grid=document.querySelector('main'),statusLine=document.querySelector('p'),title=document.querySelector('h1');
async function load(){
 try{
  const r=await fetch('/catalogue',{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error();
  const data=await r.json();
  title.textContent=document.title=data.name;
  statusLine.textContent=data.country+' · '+(data.products.length===0?'No products to show':data.products.length===1?'1 product':data.products.length+' products')+' · Checkout off';
  grid.replaceChildren(...data.products.map(p=>{
    const card=document.createElement('article'),image=new Image(),h=document.createElement('h2'),price=document.createElement('b');
    image.alt=p.title;image.loading='lazy';image.referrerPolicy='no-referrer';image.onerror=()=>image.remove();
    if(p.image?.startsWith('https://'))image.src=p.image;else image.hidden=true;
    h.textContent=p.title;
    price.textContent=p.priceCents==null?'Price pending':'US;
export function website(key,request=fetch){
 if(!/^[a-f0-9]{64}$/.test(key??''))throw new Error('Set OCTOPUS_STORE_KEY on the server');
 let cache,expiry=0,inflight;
 async function refresh(){
   const response=await request('https://app.octopusb2b.com/api/storefront/v1',{
     headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)
   });
   if(!response.ok)throw new Error();
   const {name,country,currency,checkoutEnabled,products}=await response.json();
   if(checkoutEnabled!==false || currency!=='USD' || typeof name!=='string' ||
      !/^[A-Z]{2}$/.test(country) || !Array.isArray(products))throw new Error();
   for(const item of products){
     if(item?.available!==true || typeof item.title!=='string' ||
        (item.priceCents!==null && (!Number.isSafeInteger(item.priceCents)||item.priceCents<1)))throw new Error();
   }
   cache=JSON.stringify({name,country,products:products.filter(p=>p.priceCents!==null).map(({title,image,priceCents})=>({title,image,priceCents}))});
   expiry=Date.now()+15000;
 }
 return createServer(async(req,res)=>{
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Referrer-Policy','no-referrer');
   if(req.method!=='GET'||!['/','/catalogue'].includes(req.url)){res.writeHead(404).end();return}
   if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page);return}
   try{
     if(Date.now()>=expiry)await(inflight??=refresh().finally(()=>{inflight=null}));
     res.writeHead(200,{'Content-Type':'application/json'}).end(cache);
   }catch{res.writeHead(503).end()}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 website(process.env.OCTOPUS_STORE_KEY).listen(Number(process.env.PORT||3000));+(p.priceCents/100).toFixed(2);
    card.append(image,h,price);return card;
  }));
 }catch{title.textContent=document.title='Collection';grid.replaceChildren();statusLine.textContent='Catalogue unavailable. Retrying shortly.'}
 finally{setTimeout(load,60000)}
}
load();
</script></html>`;
export function website(key,request=fetch){
 if(!/^[a-f0-9]{64}$/.test(key??''))throw new Error('Set OCTOPUS_STORE_KEY on the server');
 let cache,expiry=0,inflight;
 async function refresh(){
   const response=await request('https://app.octopusb2b.com/api/storefront/v1',{
     headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)
   });
   if(!response.ok)throw new Error();
   const {name,country,checkoutEnabled,products}=await response.json();
   if(checkoutEnabled!==false||!Array.isArray(products))throw new Error();
   cache=JSON.stringify({name,country,products:products.map(({title,image,priceCents})=>({title,image,priceCents}))});
   expiry=Date.now()+15000;
 }
 return createServer(async(req,res)=>{
   res.setHeader('Cache-Control','no-store');
   if(req.method!=='GET'||!['/','/catalogue'].includes(req.url)){res.writeHead(404).end();return}
   if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page);return}
   try{
     if(Date.now()>=expiry)await(inflight??=refresh().finally(()=>{inflight=null}));
     res.writeHead(200,{'Content-Type':'application/json'}).end(cache);
   }catch{res.writeHead(503).end()}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 website(process.env.OCTOPUS_STORE_KEY).listen(Number(process.env.PORT||3000));
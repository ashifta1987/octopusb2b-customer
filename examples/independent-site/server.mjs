import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const page=readFileSync(new URL('index.html',import.meta.url));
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
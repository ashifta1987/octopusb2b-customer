"use client";
import {useState,useEffect} from "react";
import {createClient} from "@/lib/supabase/client";
import {run} from "./actions";
import {appOrigin} from "@/lib/hosts";
const origin=appOrigin("shopify");
export default function Authorise(){
  if (origin.endsWith(".invalid")) return <main>Shopify authorisation is disabled until a test store is connected.</main>;
  return <ShopifyAuthorise />;
}
function ShopifyAuthorise(){
  const [message,set]=useState("Waiting for Shopify…");
  const [request,show]=useState<{shop:string;email:string;verified:boolean;binding:string}|null>(null);
  const [allowed,allow]=useState(false);
  const [extended,extend]=useState(false);
  const [inline,setInline]=useState(false);
  const [needsSession,showSession]=useState(false);
  async function resume(){
    if(!document.requestStorageAccess){set("Use the separate window to sign in.");return;}
    try{
      await document.requestStorageAccess();
      window.location.reload();
    }catch{set("Your browser blocked session access. Use the separate window to sign in.");}
  }
  function end(){
    if(window.parent!==window)window.parent.postMessage({type:"octopus-ended"},origin);
    else window.close();
  }
  useEffect(()=>{
    const framed=window.parent!==window;
    setInline(framed);
    const peer=framed?window.parent:window.opener;
    if(!peer)return;
    let busy=false;
    let stopped=false;
    const started=Date.now();
    let last=started;
    function expired(){
      const now=Date.now();
      return now<last || (allowed && extended
        ? now-started>=8*3600000 || now-last>=30*60000
        : now-started>=15*60000);
    }
    function stop(){
      stopped=true;
      window.removeEventListener("message",receive);
      end();
    }
    const receive=async(e:MessageEvent)=>{
      if(e.origin!==origin||e.source!==peer||e.data?.type!=="octopus-tools"||busy)return;
      if(stopped||expired()){stop();return;}
      const {shop,op}=e.data;
      if(!allowed && (request||op!=="start"))return;
      if(allowed && (request?.shop!==shop||op==="start"))return;
      last=Date.now();
      busy=true;
      try{
        const {evidence,...fields}=e.data;
        const input={...fields,email:request?.email,binding:request?.binding};
        if(op==="cases" && input.action==="damaged"){
          const files:File[]=evidence;
          const ext:Record<string,string>={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"};
          if(!Array.isArray(files)||!files.length||files.length>6||files.some(f=>!(f instanceof File)||!ext[f.type]||f.size>5000000||!f.size)){
            peer.postMessage({type:"octopus-result",op,error:"Add 1–6 JPEG, PNG or WebP photos up to 5 MB each."},origin);return;
          }
          const check=await run(shop,{...input,op:"casePhoto"});
          if(!check.folder){peer.postMessage({type:"octopus-result",op,error:check.error||"Refresh the order."},origin);return;}
          const db=createClient();
          const paths:string[]=[];
          for(const f of files){
            const path=check.folder+"/"+crypto.randomUUID()+"."+ext[f.type];
            const upload=await db.storage.from("ds-claims").upload(path,f,{contentType:f.type});
            if(upload.error){peer.postMessage({type:"octopus-result",op,error:"Photo upload failed. Check your file and retry."},origin);return;}
            paths.push(path);
          }
          input.photoPaths=JSON.stringify(paths);
        }
        if(stopped||expired()){stop();return;}
        const result=await run(shop,input);
        if(stopped)return;
        if(op==="start" && result.email && "binding" in result && typeof result.binding==="string")show({shop,email:result.email,verified:!!result.verified,binding:result.binding});
        else if(!allowed){
          set(result.error||"Sign in and try again.");
          if(framed){showSession(true);peer.postMessage({type:"octopus-signin"},origin);}
        }
        else peer.postMessage({type:"octopus-result",op,...result,...("orderResult" in result ? result.orderResult : {})},origin);
      }catch{
        if(allowed)peer.postMessage({type:"octopus-result",error:"Could not verify the result. Refresh the list before retrying."},origin);
        else {set("Check your account and try again.");if(framed){showSession(true);peer.postMessage({type:"octopus-signin"},origin);}}
      }finally{busy=false;}
    };
    window.addEventListener("message",receive);
    if(!allowed&&!request)peer.postMessage({type:"octopus-ready"},origin);
    else if(allowed)peer.postMessage({type:"octopus-authorised",verified:request?.verified},origin);
    const timer=setInterval(()=>{if(peer.closed||expired())stop();},5000);
    return ()=>{stopped=true;clearInterval(timer);window.removeEventListener("message",receive);};
  },[allowed,request,extended]);
  return <main className="customer-content mx-auto max-w-lg space-y-5 p-8">
    <h1 className="text-2xl font-bold text-[#19184c]">Shopify store tools</h1>
    {!request?<><p>{message}</p>{inline?<>{needsSession&&typeof document.requestStorageAccess==="function"&&<button className="rounded-lg bg-[#19184c] p-3 text-white" onClick={resume}>Use existing Octopus session</button>}<p>If you are signed out, use the separate window option in Shopify.</p></>:<a href="/sign-in?next=%2Fshopify%2Fauthorise">Sign in to Octopus</a>}</>:<>
    <p>{request.email} · {request.shop}</p>
    {allowed?<p>{inline?"Access approved.":"Return to Shopify. Keep this window open while using store tools."} {extended?"Access ends after 30 minutes without a tool request or after 8 hours, whichever comes first.":"Access ends after 15 minutes."}</p>:<>
    <p>{request.verified?"Allow this Shopify window to browse products, request shipping quotes, import, change company pricing, manage scheduled stock updates, submit listings, review orders, cancel fulfilment, submit returns, claims and disputes, view store analytics and notifications, mark alerts read, view the shared company wallet and transaction history, compare rates, change delivery, record courier collections and pay for fulfilment. Each wallet payment requires separate confirmation. Review each change in Shopify.":"Browse products only. Verify your company to make changes."}</p>
    <label className="block"><input type="checkbox" checked={extended} onChange={e=>extend(e.target.checked)}/> Extend this session from 15 minutes to up to 8 hours. Access ends after 30 minutes without a tool request. Use only on a private device.</label>
    <button className="rounded-lg bg-[#19184c] p-3 text-white" onClick={()=>{allow(true);if(!inline)window.opener?.focus();}}>{inline?"Allow store tools":"Allow and return to Shopify"}</button></>}</>}
    <button className="block underline" onClick={end}>Close and stop access</button>
  </main>;
}

"use client";
import {useState,useEffect} from "react";
import {run} from "./actions";
const origin="https://shopify.octopusb2b.com";
export default function Authorise(){
  const [message,set]=useState("Waiting for Shopify…");
  const [request,show]=useState<{shop:string;email:string;verified:boolean}|null>(null);
  const [allowed,allow]=useState(false);
  useEffect(()=>{
    const peer=window.opener;
    if(!peer)return;
    let busy=false;
    const receive=async(e:MessageEvent)=>{
      if(e.origin!==origin||e.source!==peer||e.data?.type!=="octopus-tools"||busy)return;
      const {shop,op}=e.data;
      if(!allowed && op!=="start")return;
      if(allowed && (request?.shop!==shop||op==="start"))return;
      busy=true;
      try{
        const result=await run(shop,{...e.data,email:request?.email});
        if(op==="start" && result.email)show({shop,email:result.email,verified:!!result.verified});
        else if(!allowed)set(result.error||"Sign in and try again.");
        else peer.postMessage({type:"octopus-result",op,...result,...("orderResult" in result ? result.orderResult : {})},origin);
      }catch{
        if(allowed)peer.postMessage({type:"octopus-result",error:"Could not verify the result. Refresh the list before retrying."},origin);
        else set("Check your account and try again.");
      }finally{busy=false;}
    };
    window.addEventListener("message",receive);
    if(!allowed)peer.postMessage({type:"octopus-ready"},origin);
    else peer.postMessage({type:"octopus-authorised",verified:request?.verified},origin);
    const timer=setTimeout(()=>{window.removeEventListener("message",receive);window.close();},15*60*1000);
    return ()=>{clearTimeout(timer);window.removeEventListener("message",receive);};
  },[allowed,request]);
  return <main className="mx-auto max-w-lg space-y-5 p-8">
    <h1 className="text-2xl font-bold text-[#19184c]">Shopify store tools</h1>
    {!request?<><p>{message}</p><a href="/sign-in?next=%2Fshopify%2Fauthorise">Sign in to Octopus</a></>:<>
    <p>{request.email} · {request.shop}</p>
    {allowed?<p>Return to Shopify. Keep this window open while using store tools. Access ends after 15 minutes.</p>:<>
    <p>{request.verified?"Allow this Shopify window to browse products, import, change company pricing, manage scheduled stock updates, submit listings, review orders, view the shared company wallet and transaction history, compare rates, change delivery, record courier collections and pay for fulfilment for 15 minutes. Each wallet payment requires separate confirmation. Review each change in Shopify.":"Browse products only. Verify your company to make changes."}</p>
    <button className="rounded-lg bg-[#19184c] p-3 text-white" onClick={()=>{allow(true);window.opener?.focus();}}>Allow and return to Shopify</button></>}</>}
    <button className="block underline" onClick={()=>window.close()}>Close and stop access</button>
  </main>;
}

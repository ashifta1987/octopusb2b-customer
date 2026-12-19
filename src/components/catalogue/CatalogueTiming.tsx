"use client";
import { useEffect, useRef } from "react";

// Opt-in local diagnostics for hard navigations. Nothing is sent or stored.
export function CatalogueTiming({shipping=false}:{shipping?:boolean}) {
  const output=useRef<HTMLOutputElement>(null);
  useEffect(()=>{
    const node=output.current;
    if(!node)return;
    const main=node.closest("main");
    if(!main)return;
    let cards=0, price=0, complete=0, frame=0;
    const measure=()=>{
      frame=0;
      const now=Math.round(performance.now());
      if(!cards && main.querySelector("article")?.getClientRects().length)cards=now;
      if(shipping && !price && main.querySelector('[data-quote="live"]')?.getClientRects().length)price=now;
      if(shipping && !complete && main.querySelector('[data-rates="ready"]'))complete=now;
      const label="Cards "+(cards?cards+" ms":"pending")+(shipping?" · First live price "+(price?price+" ms":"pending")+" · Batch "+(complete?complete+" ms":"pending"):"");
      if(node.textContent!==label)node.textContent=label;
      if(cards && (!shipping || (price && complete)))observer.disconnect();
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure)};
    const observer=new MutationObserver(schedule);
    observer.observe(main,{subtree:true,childList:true,attributes:true,attributeFilter:["data-quote","data-rates"]});
    schedule();
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
  },[shipping]);
  return <output ref={output} className="my-2 block text-xs font-medium tabular-nums text-slate-600">Measuring this page…</output>;
}

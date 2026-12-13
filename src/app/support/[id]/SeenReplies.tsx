"use client";
import {useEffect} from "react";
import {alerts} from "@/lib/alerts";
import {createClient} from "@/lib/supabase/client";

export function SeenReplies(){
  useEffect(()=>{
    if(!window.IntersectionObserver)return;
    const api=alerts(createClient());
    const visible=new Set<Element>();
    const read=async()=>{
      if(document.hidden)return;
      const nodes=Array.from(visible);
      visible.clear();
      for(let i=0;i<nodes.length;i+=100){
        const batch=nodes.slice(i,i+100);
        const {error}=await api.read(batch.map(node=>"m:"+node.getAttribute("data-reply")));
        if(!error)window.dispatchEvent(new Event("portal-read"));
      }
    };
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.isIntersecting)visible.add(entry.target);
        else visible.delete(entry.target);
      }
      void read();
    });
    document.querySelectorAll("article[data-reply]").forEach(node=>observer.observe(node));
    document.addEventListener("visibilitychange",read);
    return ()=>{observer.disconnect();document.removeEventListener("visibilitychange",read)};
  },[]);
  return null;
}
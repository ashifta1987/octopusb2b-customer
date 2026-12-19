"use client";
import {useReportWebVitals} from "next/web-vitals";
import {usePathname} from "next/navigation";
import {useEffect} from "react";
import {record,flush,type Metric} from "@/lib/quality";

function vital({name,value}:{name:string;value:number}){
  if(["LCP","INP","CLS","TTFB"].includes(name))record(name as Metric,value);
}
export function QualityObserver(){
  const path=usePathname();
  useReportWebVitals(vital);
  useEffect(()=>{
    const hidden=()=>{if(document.hidden)flush()};
    const begin=(event:Event)=>{
      const el=event.target;
      if(el instanceof HTMLFormElement && el.hasAttribute("data-search")){
        try{sessionStorage.setItem("octo.search.start",String(Date.now()))}catch{}
      }
    };
    document.addEventListener("submit",begin,true);
    const problem=()=>record("js",1);
    const seen=new WeakMap<HTMLImageElement,string>();
    const measure=(img:EventTarget|null,type:string)=>{
      if(!(img instanceof HTMLImageElement)||!img.hasAttribute("data-product-photo"))return;
      const key=type+img.currentSrc;
      if(seen.get(img)===key)return;
      seen.set(img,key);
      record("imageError",type==="error"?1:0);
      if(type==="load"){
        const entry=performance.getEntriesByName(img.currentSrc).at(-1) as PerformanceResourceTiming|undefined;
        if(img.hasAttribute("data-hero")&&entry?.encodedBodySize)record("hero",entry.encodedBodySize);
        const mime=(entry as (PerformanceResourceTiming&{contentType?:string})|undefined)?.contentType;
        if(mime)record("format",/^image\/(webp|avif)$/.test(mime)?0:1);
      }
    };
    const onLoad=(e:Event)=>measure(e.target,e.type);
    for(const img of document.images)if(img.complete&&img.currentSrc)measure(img,img.naturalWidth?"load":"error");
    addEventListener("error",problem);
    addEventListener("unhandledrejection",problem);
    document.addEventListener("load",onLoad,true);
    document.addEventListener("error",onLoad,true);
    document.addEventListener("visibilitychange",hidden);
    addEventListener("pagehide",flush);
    return ()=>{
      document.removeEventListener("submit",begin,true);
      removeEventListener("error",problem);removeEventListener("unhandledrejection",problem);
      document.removeEventListener("visibilitychange",hidden);removeEventListener("pagehide",flush);
      document.removeEventListener("load",onLoad,true);document.removeEventListener("error",onLoad,true);
    };
  },[]);
  useEffect(()=>{
    record("view",1);
    const id=setTimeout(()=>{
      record("overflow",document.documentElement.scrollWidth>innerWidth?1:0);
      record("mixed",document.querySelector('img[src^="http:"],script[src^="http:"],iframe[src^="http:"]')?1:0);
      if(innerWidth<768){
        let small=0;
        for(const el of document.querySelectorAll('a[href],button:not(:disabled),summary,select,input:not([type=hidden]),textarea')){
          const r=el.getBoundingClientRect();
          if(r.width&&r.height&&(r.width<48||r.height<48)&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))small++;
        }
        record("tap",small);
      }
    },1200);
    return ()=>clearTimeout(id);
  },[path]);
  return null;
}

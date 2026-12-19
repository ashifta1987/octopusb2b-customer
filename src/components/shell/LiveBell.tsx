"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {usePathname,useRouter} from "next/navigation";

import {alerts,defaults,type Kind} from "@/lib/alerts";

export function LiveBell({uid}:{uid?:string}){
  const [count,setCount]=useState<number|null>(null);
  const [notice,setNotice]=useState("");
  const router=useRouter();
  const path=usePathname();
  useEffect(()=>{
    if(!uid)return;
    let disposed=false;
    let stop:(()=>void)|undefined;
    // Keep the realtime client off the critical path for page hydration.
    void import("@/lib/supabase/client").then(({createClient})=>{
      if(disposed)return;
      const db=createClient(), api=alerts(db);
      let lastCount:number|null=null;
      let gone=false, version=0, previous:string|undefined, timer:ReturnType<typeof setTimeout>, dismiss:ReturnType<typeof setTimeout>;
      const sync=async(refresh:boolean)=>{
        if(document.hidden)return;
        const request=++version;
        const res=await (
          api.feed().select("item,kind,created_at",{count:"exact"}).is("read_at",null).order("created_at",{ascending:false}).order("item").limit(1));
        if(gone||request!==version||res.error)return;
        const first=res.data?.[0];
        const stamp=first?.created_at ?? "";
        setCount(res.count??0);
        if(previous!==undefined && stamp>previous && first){
          const prefs=await api.prefs();
          if(gone||request!==version)return;
          if(!prefs.error && (prefs.data??defaults)[first.kind as Kind]){
          setNotice(first.kind==="support"?"New support reply":first.kind==="company"?"New company notice":"New personal notification");
          clearTimeout(dismiss);
          dismiss=setTimeout(()=>setNotice(""),6500);
          }
        }
        if(!first)setNotice("");
        if(previous!==undefined && (refresh || previous!==stamp || lastCount!==res.count) && path==="/notifications")router.refresh();
        lastCount=res.count;
        previous=stamp;
      };
      const queue=()=>{clearTimeout(timer);timer=setTimeout(()=>void sync(true),250)};
      window.addEventListener("portal-read",queue);
      let refreshTimer:ReturnType<typeof setTimeout>;
      const refreshRecord=()=>{
        clearTimeout(refreshTimer);
        refreshTimer=setTimeout(()=>{if(!gone && !document.hidden && !document.querySelector("form:focus-within"))router.refresh()},650);
      };
      const channel=db.channel("customer-alerts-"+uid)
        .on("postgres_changes",{event:"*",schema:"public",table:"notifications"},queue)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"ticket_messages",filter:"is_staff=eq.true"},queue)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"portal_alert_reads",filter:"user_id=eq."+uid},queue)
        .on("postgres_changes",{event:"*",schema:"public",table:"portal_alert_preferences",filter:"user_id=eq."+uid},queue)
        ;
      if(/^\/(orders|quotes|shipments|dashboard)(\/|$)/.test(path)){
        for(const table of ["order_events","tracking_events","quotes"])channel.on("postgres_changes",{event:"*",schema:"public",table},refreshRecord);
      }
      channel.subscribe(status=>{if(status==="SUBSCRIBED")void sync(false)});
      window.addEventListener("online",queue);
      void sync(false);
      document.addEventListener("visibilitychange",queue);
      const fallback=setInterval(()=>void sync(false),90000);
      stop=()=>{gone=true;clearTimeout(refreshTimer);window.removeEventListener("online",queue);window.removeEventListener("portal-read",queue);clearTimeout(timer);clearTimeout(dismiss);clearInterval(fallback);document.removeEventListener("visibilitychange",queue);void db.removeChannel(channel)};
    }).catch(()=>{if(!disposed)console.warn("Notification client unavailable")});
    return ()=>{disposed=true;stop?.()};
  },[uid,router,path]);
  return <>
    <Link href="/notifications" aria-label={count==null?"Notifications":count+" unread notifications"} className="relative grid size-9 place-items-center rounded-md text-primary hover:bg-blue-50">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10.5 21a2 2 0 003 0" />
        </svg>
      
      {!!count && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-blue-800 px-1 text-center text-[10px] font-bold leading-4 text-white">{count>99?"99+":count}</span>}
    </Link>
    <div className="contents" role="status" aria-live="polite">{notice && <div className="fixed right-3 top-16 z-50 flex max-w-[90vw] items-center gap-4 rounded-md bg-blue-950 px-4 py-3 text-sm text-white shadow-lg">
      <Link href="/notifications" className="underline">{notice}</Link>
      <button type="button" aria-label="Dismiss alert" onClick={()=>setNotice("")}>×</button>
    </div>}</div>
  </>;
}

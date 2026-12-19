"use client";
import {useEffect} from "react";
import {afterPaint,record} from "@/lib/quality";
export function ResultMark({count,failed,query}:{count:number;failed:boolean;query:string}){
 useEffect(()=>{
  if(!query)return;
  let started=0;
  try{started=Number(sessionStorage.getItem("octo.search.start"));sessionStorage.removeItem("octo.search.start")}catch{}
  if(!started)return;
  record("searchError",Number(failed));
  if(!failed){
    record("empty",Number(count===0));
    if(started && Date.now()-started<60000)afterPaint("search",started-performance.timeOrigin);
  }
 },[query,count,failed]);
 return null;
}

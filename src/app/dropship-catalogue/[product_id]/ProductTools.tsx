"use client";

import {Photo} from "@/components/catalogue/Photo";
import { useRef, useState } from "react";
import ui from "./product.module.css";

export function Sku({value}: {value?: string | null}) {
  const [status, setStatus] = useState("Copy");
  if (!value) return null;
  return <span>SKU {value} <button type="button" className={ui.copy} aria-live="polite"
    onClick={async () => {
      try { await navigator.clipboard.writeText(value); setStatus("Copied"); }
      catch { setStatus("Select SKU to copy"); }
    }}>{status}</button></span>;
}

export function Gallery({images,title}: {images: string[]; title: string}) {
  const [selected,setSelected] = useState(0);
  const [failed,setFailed] = useState<string[]>([]);
  const viewer = useRef<HTMLDialogElement>(null);
  const photos = [...new Set(images)].filter(src=>!failed.includes(src));
  const index = Math.min(selected,photos.length-1);
  const src = photos[index];
  const move = (n:number) => setSelected((index+n+photos.length)%photos.length);
  if (!src) return <div className={ui.stage}>Product photo unavailable</div>;
  return <div className={ui.gallery}>
    <button type="button" aria-label="Enlarge product photo" className={ui.stage} onClick={()=>viewer.current?.showModal()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <Photo hero alt={title} src={src} fetchPriority="high" onError={()=>setFailed(prev=>[...prev,src])}/>
      <span aria-hidden><svg width="19" height="19" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6m-3-3v6"/></svg></span>
    </button>
    {photos.length>1 && <div className={ui.strip}>
      {photos.map((url,i)=><button key={url} type="button" aria-label={"Photo "+(i+1)} aria-pressed={i===index} onClick={()=>setSelected(i)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Photo sizes="80px" loading="lazy" alt="" src={url} onError={()=>setFailed(prev=>[...prev,url])}/>
      </button>)}
    </div>}
    <dialog ref={viewer} className={ui.viewer} aria-label="Product photos" onKeyDown={e=>{
      if(e.key==="ArrowRight") move(1);
      if(e.key==="ArrowLeft") move(-1);
    }}>
      <div><span>{index+1} / {photos.length}</span><button type="button" onClick={()=>viewer.current?.close()}>Close ×</button></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <Photo hero src={src} alt={title}/>
      {photos.length>1 && <div><button type="button" onClick={()=>move(-1)}>← Previous</button><button type="button" onClick={()=>move(1)}>Next →</button></div>}
    </dialog>
  </div>;
}

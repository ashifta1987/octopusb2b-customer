"use client";
import Image from "next/image";
import {useState,type ComponentProps} from "react";

type Props=Omit<ComponentProps<"img">,"src"|"width"|"height">&{src:string;hero?:boolean};
export function Photo({src,alt="",hero=false,sizes,loading,onError,...rest}:Props){
  const [failed,setFailed]=useState("");
  const [original,setOriginal]=useState("");
  const allowed=/^https:\/\/(qrawnqpxvtjmgncxmffu|ydbxqrizjxpduqbgnwxg)\.supabase\.co\/storage\/v1\/object\/public\//.test(src);
  if(!src||failed===src||!/^https:\/\//.test(src))return <span role="img" aria-label="Product photo unavailable" className="grid h-full w-full place-items-center bg-slate-50 text-center text-xs text-slate-600" title="Photo unavailable"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 3l18 18M8 4h12v12M4 8v12h12M4 16l5-5"/></svg></span>;
  const fallback:Props["onError"]=event=>{setFailed(src);onError?.(event)};
  if(!allowed||original===src)return <img {...rest} data-product-photo="" data-hero={hero?"":undefined} src={src} alt={alt} loading={loading??"lazy"} onError={fallback}/>;
  return <Image {...rest} data-product-photo="" data-hero={hero?"":undefined} src={src} alt={alt} width={hero?750:384} height={hero?750:384}
    loading={loading??"lazy"} quality={60} sizes={sizes??(hero?"(max-width: 640px) 90vw, 480px":"(max-width: 640px) 70vw, 256px")}
    onError={()=>setOriginal(src)}/>;
}

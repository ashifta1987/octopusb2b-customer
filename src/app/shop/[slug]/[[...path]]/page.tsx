import {StoreTraffic} from "@/components/store-builder/StoreTraffic";
import {snippet} from "@/lib/store-seo";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {createClient} from "@supabase/supabase-js";
import {StoreCanvas} from "@/components/store-builder/StoreCanvas";
import {readPublicStore} from "@/lib/hosted-store-server";
import {domainName} from "@/lib/store-domains";
import {domainToken} from "@/lib/site-dns";
import {validHandle} from "@/lib/hosted-store";
import {cache} from "react";

export const dynamic="force-dynamic";
export const runtime="nodejs";
type Params={params:Promise<{slug:string;path?:string[]}>};
const lookup=cache(async(slug:string)=>{
 const host=domainName((await headers()).get("host")?.split(":")[0]??"");
 const custom=slug==="domain";
 if(custom!==!!host||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||slug.length>60||slug.length<3)return null;
 const token=host?await domainToken(host):null;
 if(host&&!token)return null;
 const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}
 });
 const {data,error}=await sb.rpc("ds_site_lookup",{p_name:custom?null:slug,p_host:host,p_token:token});
 if(error||!validHandle(data))return null;
 const store=await readPublicStore(data);
 if(!store?.design||store.checkoutEnabled!==false)return null;
 return {store:{...store,design:store.design},handle:data,root:custom?"":"/shop/"+slug};
});
export async function generateMetadata({params}:Params){
 const {slug,path}=await params;
 const s=await lookup(slug);
 const item=path?.[0]==="p"?s?.store.products.find(p=>String(p.index)===path[1]):undefined;
 if(!s)return {title:"Store unavailable",robots:{index:false,follow:false}};
 const info=path?.[0]==="pages"?s.store.studio?.pages?.find(p=>p.slug===path[1]):undefined;
 const meta=snippet(s.store.name,s.store.headline,s.store.studio,item);
 const index=!!s.store.studio?.searchable&&(!path||!!info||!!item);
 const title=info?info.label+" · "+s.store.name:meta.title;
 const photo=item?.image||s.store.products[0]?.image;
 return {title:{absolute:title},description:info?.body.slice(0,160)??meta.description,robots:{index,follow:index},
 ...(s.store.studio?.logo?{icons:{icon:"https://app.octopusb2b.com/s/"+s.handle+"/media/"+s.store.studio.logo+".webp"}}:{}),
 openGraph:{title,...(photo?{images:[photo]}:{})}};
}
export default async function Shop({params}:Params){
 const {slug,path}=await params;
 const s=await lookup(slug);
 if(!s)notFound();
 const page=path?.[0]==="pages"?s.store.studio?.pages?.find(p=>p.slug===path[1]):undefined;
 const item=path?.[0]==="p"?s.store.products.find(p=>String(p.index)===path[1]):undefined;
 const detail=item?.index;
 if(path&&(path.length!==2||(!item&&!page)))notFound();
 return <main><StoreTraffic handle={s.handle} page={page?.slug??(item?"product":"home")} slot={detail??0} photo={item?.image??null}/><StoreCanvas page={page?.slug} store={s.store} handle={s.handle} publicRoot={s.root} detail={detail}/></main>;
}


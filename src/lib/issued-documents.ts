import {getViewer} from "@/lib/viewer";
import {issued} from "@/lib/statement";
import {DOCUMENT_COLUMNS,type DocumentRow} from "@/lib/types";

export async function getDocument(id:string){
 const {user,orgIds,supabase}=await getViewer();
 if(!user||!orgIds.length||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return null;
 const {data}=await supabase.from("documents").select(DOCUMENT_COLUMNS+", org_id").eq("id",id).in("org_id",orgIds)
   .maybeSingle().returns<(DocumentRow & {org_id:string})|null>();
 if(!data || !issued(data.status))return null;
 const org=await supabase.from("organizations").select("name").eq("id",data.org_id).is("archived_at",null).maybeSingle().returns<{name:string}|null>();
 if(!org.data)return null;
 return {doc:data,company:org.data.name,supabase};
}

// Read every page before calculating any outstanding totals.
export async function documentRows(db:Awaited<ReturnType<typeof getViewer>>["supabase"],orderId?:string|null,number?:string){
 const {orgIds}=await getViewer();
 const all:DocumentRow[]=[];
 if(!orgIds.length)return {data:all,error:null};
 for(let start=0;;start+=250){
   let q=db.from("documents").select(DOCUMENT_COLUMNS).in("org_id",orgIds).order("created_at",{ascending:false}).order("id");
   if(orderId)q=q.eq("order_id",orderId);
   if(number)q=q.ilike("number","%"+number+"%");
   const {data,error}=await q.range(start,start+249) as unknown as {data:DocumentRow[]|null;error:{message:string}|null};
   if(error||!data)return {data:null,error:error??{message:"Documents unavailable"}};
   all.push(...data.filter(d=>issued(d.status)));
   if(data.length<250)return {data:all,error:null};
 }
}

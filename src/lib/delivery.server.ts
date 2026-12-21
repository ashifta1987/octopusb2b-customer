import {personalDelivery} from "./personal-delivery";
import { getViewer } from "./viewer";
import { countryCode } from "@/app/verification/countries";
import type { Book, Delivery } from "./delivery";

export async function deliveryBook(org:string):Promise<Book> {
  const {user,orgIds,supabase}=await getViewer();
  if (!user || !orgIds.includes(org)) return {entries:[],name:"",phone:""};
  const [personal,saved,profile,account]=await Promise.all([
    personalDelivery(supabase,orgIds),
    supabase.from("addresses").select("line1,line2,city,region,postal_code,country").eq("org_id",org).order("is_default",{ascending:false}).order("created_at",{ascending:false}).returns<{line1:string;line2:string|null;city:string|null;region:string|null;postal_code:string|null;country:string}[]>(),
    supabase.from("profiles").select("full_name,phone").eq("id",user.id).maybeSingle().returns<{full_name:string|null;phone:string|null}|null>(),
    (supabase.rpc.bind(supabase) as unknown as (fn:string,args:object)=>PromiseLike<{data:{details?:Record<string,string>}|null}>)("customer_verification",{p_org:org,p_action:"read"})
  ]);
  const d=account.data?.details?.account_type==="individual" ? undefined : account.data?.details;
  if(personal) {
    const {company:name,phone,address:line1,city,state:region,country,postal:postalCode}=personal;
    return {name,phone,personal:true,entries:[{name,phone,line1,line2:"",city,region,country,postalCode}]};
  }
  const name=profile.data?.full_name || d?.contact || (d?.account_type==="individual" ? d.company : "") || "";
  const phone=profile.data?.phone || d?.phone || "";
  const entries:Delivery[]=(saved.data??[]).map(r=>({name,phone,line1:r.line1,line2:r.line2??"",city:r.city??"",region:r.region??"",country:countryCode(r.country),postalCode:r.postal_code??""}));
  if(d?.address && d.country) entries.push({name:d.contact||name,phone:d.phone||phone,line1:d.address,line2:"",country:countryCode(d.country),city:d.city||"",region:d.state||"",postalCode:d.postal||""});
  return {name,phone,entries:entries.filter(a=>a.country)};
}

export async function submitDelivery(action:"order"|"pool",input:object,delivery:Delivery){
  const {supabase}=await getViewer();
  const call=supabase.rpc.bind(supabase) as unknown as (fn:string,args:object)=>PromiseLike<{data:{order_code?:string;pledge?:string}|null;error:unknown}>;
  return call("checkout_with_delivery",{p_action:action,p_input:input,p_delivery:delivery});
}

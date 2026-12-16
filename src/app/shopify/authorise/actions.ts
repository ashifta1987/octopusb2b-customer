"use server";
import { currentKyc } from "@/lib/current-kyc";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {readDsChannels} from "@/lib/untyped";
import {shopName} from "@/lib/shopify-links";

type Input = Record<string,string>;
const destinations=new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));
type Row = Record<string,unknown>;
export async function run(shop:string, m:Input) {
  const {supabase,user,orgIds}=await getViewer();
  if(!user || orgIds.length!==1 || !shopName(shop)) return {error:"Sign in with the Octopus company linked to this store."};
  const {data,error}=await rpc(supabase,"ds_channels_page");
  const stores=readDsChannels(data).connections.filter(c=>c.status==="active");
  const store=stores.find(c=>c.platform==="shopify" && c.shop===shop);
  if(error || !store?.id) return {error:"Check this store in My sales channels."};
  const company=await supabase.from("organizations").select("kyc_status,kyc_valid_until,archived_at").eq("id",orgIds[0]).maybeSingle().returns<{kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}|null>();
  const verified=currentKyc(company.data)==="verified";
  const binding=JSON.stringify([user.id,orgIds[0],store.id,verified]);
  if(m.op==="start")return {email:user.email,verified,binding};
  if(m.binding!==binding)return {error:"Store access changed. Reconnect to Octopus."};
  if(m.email!==user.email || !user.email)return {error:"Your account changed. Reconnect."};
  const call=async(name:string,args:Row={})=>{
    const result=await (supabase.rpc as unknown as (fn:string,params:Row)=>Promise<{data:unknown;error:unknown}>)(name,args);
    if(result.error)throw Error("Unavailable");
    return result.data;
  };
  if(m.op==="find"){
    const countries=await call("get_dropship_countries") as Row[];
    const markets=countries.filter(c=>c.has_active_routes).map(c=>String(c.country));
    const country=m.country||"WORLD";
    if(country!=="WORLD"&&!destinations.has(country))return {error:"Choose a valid destination."};
    const source=markets.includes(country)?country:markets[0];
    if(!source)return {markets,country,page:1,total:0,products:[]};
    const page=Math.max(1,parseInt(m.page)||1);
    const rows=await call("get_dropship_catalogue",{p_country:source,p_search:String(m.q||"").trim().slice(0,100)||null,p_page:page}) as Row[];
    return {markets,country,source,page,total:rows[0]?.total_count||0,products:rows.map(p=>({id:p.product_id,title:p.title,model:p.model_no,stock:p.stock_status,image:Array.isArray(p.images)?p.images[0]:null}))};
  }
  if(!verified)return {error:"Complete company verification in Octopus first."};
  if(m.op==="freightEstimate"){
    const measures=[m.grams,m.lengthMm,m.widthMm,m.heightMm].map(Number);
    if(!destinations.has(m.country)||m.country==="AE"||measures.some((n,i)=>!Number.isInteger(n)||n<1||n>(i===0?30000:3000)))
      return {error:"Check the country, packed weight and dimensions."};
    try{
      const prices=await call("merchant_freight_estimate",{p_store:store.id,p_country:m.country,
        p_grams:measures[0],p_length_mm:measures[1],p_width_mm:measures[2],p_height_mm:measures[3]});
      if(!Array.isArray(prices))throw Error("Invalid rate response");
      return {orderResult:{freight:{country:m.country,measures,prices}}};
    }catch{return {error:"Freight estimates are unavailable. Request a confirmed quote."};}
  }
  if(m.op==="routeRequest"){
    const sku=String(m.sku||"").trim();
    if(!destinations.has(m.country)||!/^[\w. /-]{1,90}$/.test(sku)||m.confirm!==sku+"@"+m.country)
      return {error:"Confirm the destination and model before requesting a quote."};
    try{
      const ticket=await call("ds10_ticket_create",{
        p_subject:"Shipping quote · "+sku+" to "+m.country,p_category:"product_request",
        p_order_ref:null,p_body:"Shopify store "+shop+" requests a shipping quote for one unit of "+sku+" to "+m.country+". Please confirm service, landed cost and delivery time before enabling the route."
      }) as Row;
      return ticket.ok?{notice:"Shipping request submitted · "+ticket.code}:{error:"Check support tickets before retrying."};
    }catch{return {error:"Could not confirm the quote request. Check support tickets before retrying."};}
  }
  if(m.op==="insights"){
    try{
      const days=Number(m.days||30);
      if(![7,30,90].includes(days))return {error:"Choose a valid reporting period."};
      const insights=await call("embedded_shop_insights",{p_store:store.id,p_days:days,p_seen:m.seen||null});
      return {orderResult:{insights}};
    }catch{return {error:"Could not load store activity. Refresh to check your access."};}
  }
  if(m.op==="cases"||m.op==="casePhoto"){
    try{
      if(m.op==="casePhoto"){
        const preview=await call("embedded_shop_cases",{p_store:store.id,p_input:{number:m.number}}) as {photoFolder?:string;aftercare?:Row};
        if(!preview.photoFolder||preview.aftercare?.version!==m.version)return {error:"Reopen the order to check its claim window."};
        return {folder:preview.photoFolder};
      }
      const reply=await call("embedded_shop_cases",{p_store:store.id,p_input:{...m,photos:JSON.parse(m.photoPaths||"[]")}}) as Row;
      delete reply.photoFolder;
      return {orderResult:reply};
    }catch{return {error:"Check eligibility, quantities and evidence. Refresh the order before retrying."};}
  }
  if(m.op==="inventory"){
    const action=m.action??"view";
    if(!["view","pause","resume"].includes(action)|| (action!=="view"&&(m.confirm!==shop||!/^\d+$/.test(m.revision))))return {error:"Confirm the stock change for this store."};
    try{
      const inventory=await call("embedded_shop_inventory",{p_store:store.id,p_action:action,p_revision:action==="view"?null:Number(m.revision),p_page:Math.max(1,parseInt(m.page)||1)});
      return {orderResult:{inventory}};
    }catch{return {error:"Check store permissions and refresh stock automation before trying again."};}
  }
  if(m.op==="wallet"){
    try{return {orderResult:{wallet:await call("embedded_shop_wallet",{p_store:store.id})}};}
    catch{return {error:"Wallet unavailable. Check your company payment permissions and try again."};}
  }
  if(["shipping","rates","quote","delivery","collection"].includes(m.op)){
    if(["delivery","collection"].includes(m.op)&&(!m.number||m.confirm!==m.number||!m.version))return {error:"Review and confirm the shipping change."};
    const response=await call("embedded_shop_shipping",{p_store:store.id,p_input:m}) as Row;
    return {orderResult:response};
  }
  if(["orders","detail","pay"].includes(m.op)){
    if(m.op!=="orders" && (!m.number || typeof m.number!=="string"))return {error:"Select an order first."};
    if(m.op==="pay" && (!m.version || m.confirm!==m.number || !m.amount))return {error:"Review and confirm the order first."};
    const args={p_store:store.id,p_number:m.op==="orders"?null:m.number};
    if(m.op==="pay"){
      const preview=await call("embedded_shop_orders",args) as {detail?:Row};
      if(preview.detail?.version!==m.version || String(preview.detail?.total)!==m.amount)return {error:"The order changed. Refresh before paying."};
    }
    const response=await call("embedded_shop_orders",{...args,p_confirm:m.op==="pay"?m.version:null}) as Row;
    return {orderResult:response};
  }
  if(stores.length!==1)return {error:"For multiple connected stores, manage shared prices and imports in the Octopus portal."};
  const id=m.id;
  if(m.op==="add"){
    const result=await call("ds_import_add",{p_product_ids:[id]}) as Row;
    return {notice:result.added===1?"Added to your import list.":"No change. Check your import list and availability."};
  }
  if(m.op==="pricing" || m.op==="save"){
    const p=await call("ds_pricing_get") as Row;
    const rules=p.rules as Row;
    const bands=rules.bands as Row[];
    const currency=p.currency||rules.store_currency;
    const version=JSON.stringify([rules,currency]);
    if(m.op==="pricing")return {version,currency,bands,rounding:rules.rounding,margin:rules.min_profit_bp,market:rules.main_market||p.market};
    if(m.version!==version||m.confirm!=="save")return {error:"Reload the latest rules before saving."};
    const margin=Number(m.margin)*100;
    const updated=bands.map((b,i)=>({...b,multiplier_milli:Math.round(Number(m["rate"+i])*1000)}));
    if(!m.margin||!Number.isFinite(margin)||margin<0||margin>=10000||updated.some(b=>!Number.isSafeInteger(b.multiplier_milli)||b.multiplier_milli<=0)||!["none","whole","end_95","end_99"].includes(m.rounding))return {error:"Check margin, rounding and multipliers."};
    await call("ds_pricing_save",{p_rules:{...rules,store_currency:currency,bands:updated,min_profit_bp:Math.round(margin),rounding:m.rounding}});
    return {notice:"Pricing saved. Review your import list before sending products."};
  }
  const list=await call("ds_import_list") as Row;
  const target=list.store as Row;
  if(target?.id!==store.id)return {error:"The default store changed. Check My sales channels."};
  const currency=target.shop_currency||(list.rules as Row).store_currency;
  const items=(list.rows as Row[]).map(p=>({id:p.product_id,title:p.title,ready:p.ready,linked:p.linked,min:p.price_min,max:p.price_max,mode:p.price_mode,variants:p.variants_included,totalVariants:p.variants_total,stockBlocked:Array.isArray(p.problems)&&p.problems.some(x=>x?.code==="OUT_OF_STOCK"),margin:p.lowest_profit_bp}));
  if(m.op==="list")return {items,currency};
  const item=items.find(p=>p.id===id);
  if(!item || item.linked || !item.ready || item.min==null || !currency)return {error:"Check listing details and pricing in Octopus before sending."};
  const preview=await call("ds_push_page",{p_product_ids:[id],p_store_connection_id:store.id}) as Row;
  const listing=(preview.items as Row[])[0];
  if((preview.store as Row)?.id!==store.id || listing?.product_id!==id || !listing.ready || !Array.isArray(listing.below)||listing.below.length)return {error:"Check the store, listing and minimum margin before sending."};
  const version=JSON.stringify([shop,store.id,item,currency,listing]);
  if(m.op==="review")return {item,currency,version,key:crypto.randomUUID()};
  if(m.op!=="push" || m.version!==version || !["draft","active"].includes(m.mode)||m.confirm!==m.mode || !m.key)return {error:"Review the latest details and confirm again."};
  const result=await call("ds_push_enqueue",{p_product_ids:[id],p_options:{store_connection_id:store.id,publish_as:m.mode},p_confirm_below_min:[],p_request_key:m.key}) as Row;
  return {notice:result.queued===1?"Queued for Shopify. Check My products after processing.":result.already_queued?"Already queued.":"Nothing queued. Check the listing in Octopus."};
}

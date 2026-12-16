import {getViewer} from "@/lib/viewer";
import {workspace} from "@/lib/customer-workspace";
import {period,statementCSV} from "@/lib/statement";
const secure={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
const error=(status:number,message:string)=>new Response(message,{status,headers:secure});
export async function GET(request:Request){
 const {supabase,user,orgIds}=await getViewer();
 if(!user)return error(401,"Sign in to view your statement.");
 const q=new URL(request.url).searchParams;
 const org=q.get("org")??"",month=q.get("month")??"",currency=q.get("currency")??"";
 if(!orgIds.includes(org))return error(404,"Wallet unavailable.");
 if(!/^[A-Z]{3}$/.test(currency)||!period(month))return error(400,"Choose a valid month and currency.");
 const {data}=await workspace(supabase,"statement",{org,month,currency});
 if(!data || data.month!==month || data.currency!==currency)return error(404,"No matching wallet was found.");
 try{
   return new Response(statementCSV(data),{headers:{...secure,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="wallet-'+month+'-'+currency+'.csv"'}});
 }catch{return error(409,"This statement could not be reconciled. Contact support before using the figures.")}
}

import "server-only";
import {domainName} from "./store-domains";
import {domainToken} from "./site-dns";

const project="prj_fIjFBylGtqK3W6d6wzXS8qAGxtO9";
const team="team_2MiRMzQllh9NPikZt8o4mzfo";
const projectPath="/v9/projects/"+project+"/domains/";
export type RecordHint={type:string;name:string;value:string};
export type Connection={state:"pending"|"conflict"|"hosting"|"ready"|"unavailable";message:string;records:RecordHint[]};
const response=(state:Connection["state"],message:string,records:RecordHint[]=[]):Connection=>({state,message,records});
const unavailable=()=>response("unavailable","Automatic connection is temporarily unavailable. Your existing shop link still works. Retry later.");
const conflict=()=>response("conflict","This domain has another hosting assignment. Remove that assignment in your hosting account or use a different subdomain.");
async function api(path:string,method="GET",payload?:{name:string}){
 const token=process.env.STORE_DOMAIN_VERCEL_TOKEN?.trim();
 if(!token||process.env.VERCEL_ENV!=="production")throw Error("Unavailable");
 const url=new URL("https://api.vercel.com"+path);
 url.searchParams.set("teamId",team);
 const r=await fetch(url,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:payload?JSON.stringify(payload):undefined,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 return {status:r.status,ok:r.ok,data:await r.json()};
}
export async function hostingReady(){
 try{
  const r=await api(projectPath+"app.octopusb2b.com");
  return r.ok&&r.data.projectId===project&&r.data.verified===true;
 }catch{return false}
}
function proofRecords(raw:unknown):RecordHint[]{
 if(!Array.isArray(raw))return [];
 return raw.filter(x=>x?.type==="TXT"&&typeof x.domain==="string"&&typeof x.value==="string")
  .slice(0,3).map(x=>({type:"TXT",name:x.domain,value:x.value}));
}
export async function connectDomain(host:string,challenge:string,stillCurrent:()=>Promise<boolean>):Promise<Connection>{
 if(!host||domainName(host)!==host||host==="zayad.ygasoap.com"||host.length>240||!challenge)return conflict();
 try{
  if(await domainToken(host)!==challenge)
   return response("pending","The ownership TXT record is missing or does not match. Keep one Octopus record and retry after DNS updates.");
  if(!await stillCurrent())return response("pending","Your saved address changed. Reload and review it first.");
  let site=await api(projectPath+host);
  if(site.status===404){
   const added=await api("/v10/projects/"+project+"/domains","POST",{name:host});
   if(!added.ok&&added.status!==409)return added.status===400?conflict():unavailable();
   site=await api(projectPath+host);
   if(site.status===404)return conflict();
  }
  if(!site.ok)return unavailable();
  const valid=()=>site.data.name===host&&site.data.projectId===project&&!site.data.gitBranch&&!site.data.redirect&&!site.data.customEnvironmentId;
  if(!valid())return conflict();
  if(site.data.verified!==true){
   const verify=await api(projectPath+host+"/verify","POST");
   const proof=proofRecords(site.data.verification);
   if(!verify.ok&&proof.length)return response("hosting","Add the hosting provider’s TXT record too, then retry.",proof);
   site=await api(projectPath+host);
   if(!site.ok||!valid())return unavailable();
   if(site.data.verified!==true)return response("hosting","Hosting verification is pending. Keep the ownership record and retry.",proofRecords(site.data.verification));
  }
  const config=await api("/v6/domains/"+host+"/config?projectIdOrName="+project);
  if(!config.ok)return unavailable();
  const records:RecordHint[]=[];
  const apex=site.data.apexName===host;
  if(apex){
   const ips=config.data.recommendedIPv4?.[0]?.value;
   if(Array.isArray(ips))for(const value of ips)if(typeof value==="string")records.push({type:"A",name:host,value});
  }else{
   const value=config.data.recommendedCNAME?.[0]?.value;
   if(typeof value==="string")records.push({type:"CNAME",name:host,value});
  }
  if(!await stillCurrent()||await domainToken(host)!==challenge)return response("pending","DNS is still updating or the address changed. Check the saved TXT record and retry.");
  if(config.data.misconfigured!==false)return response("hosting",records.length?"Set the routing record at your DNS provider, keep the TXT record and retry.":"Waiting for DNS routing. Retry in a few minutes.",records);
  return response("ready","Domain and routing verified. Open your website to check HTTPS. A new certificate can take a few minutes.",records);
 }catch{return unavailable()}
}

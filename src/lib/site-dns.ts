import "server-only";
import {Resolver} from "node:dns/promises";
import {validHandle} from "./hosted-store";

const prefix="octopus-site=";
function parseProof(records:string[]){
 const proofs=records.filter(value=>value.startsWith(prefix));
 const value=proofs.length===1?proofs[0].slice(prefix.length):null;
 return validHandle(value)?value:null;
}

// A resolver can keep a negative response from before DNS setup. Consult a
// second resolver only on absence/failure, never to override conflicting TXT.
export async function domainToken(host:string){
 const name="_octopus."+host.toLowerCase();
 try{
  const resolver=new Resolver({timeout:1800,tries:1});
  const rows=await resolver.resolveTxt(name);
  if(rows.length)return parseProof(rows.map(row=>row.join("")));
 }catch{/* Retry a missing or unavailable DNS response below. */}
 try{
  const url=new URL("https://dns.google/resolve");
  url.searchParams.set("name",name);
  url.searchParams.set("type","TXT");
  const res=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(2400)});
  if(!res.ok)return null;
  const answer=await res.json();
  if(answer.Status!==0||answer.TC||!Array.isArray(answer.Answer))return null;
  const values:string[]=[];
  for(const row of answer.Answer){
   if(row.type!==16||row.name?.toLowerCase().replace(/\.$/,"")!==name||typeof row.data!=="string")return null;
   const value=row.data.startsWith('"')?JSON.parse(row.data):row.data;
   if(typeof value!=="string")return null;
   values.push(value);
  }
  return parseProof(values);
 }catch{return null}
}

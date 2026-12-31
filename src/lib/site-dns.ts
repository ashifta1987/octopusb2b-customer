import "server-only";
import {resolveTxt} from "node:dns/promises";
import {validHandle} from "./hosted-store";

// Only one explicit TXT proof may be present. Never fetch a merchant-supplied URL.
export async function domainToken(host:string){
 try{
  const values=(await resolveTxt("_octopus."+host)).map(parts=>parts.join("")).filter(v=>v.startsWith("octopus-site="));
  const token=values.length===1?values[0].slice("octopus-site=".length):null;
  return validHandle(token)?token:null;
 }catch{return null}
}

import {feed,json} from "@/lib/site-feed";
export const dynamic="force-dynamic";

export async function GET(req:Request){
  const key=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("authorization")??"")?.[1];
  if(!key)return json({error:"Unauthorized"},401);
  try{
    const data=await feed({p_key:key});
    return data?json(data):json({error:"Unauthorized"},401);
  }catch{return json({error:"Unavailable"},503)}
}
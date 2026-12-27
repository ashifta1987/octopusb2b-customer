import {NextResponse, type NextRequest} from 'next/server';
import {configuration,paymentSession,settingsPath, type Db} from '@/lib/merchant-sandbox';
import {getViewer} from '@/lib/viewer';

const binding='__Host-aw-sandbox';
const options={httpOnly:true,secure:true,sameSite:'lax',path:'/'} as const;
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const reject=(status=403)=>Response.json({error:'unavailable'},{status,headers});
async function route(request:NextRequest,{params}:{params:Promise<{action:string}>}){
  const {action}=await params;
  const c=configuration(process.env);
  if(!c||request.nextUrl.origin!==c.origin||request.headers.get('host')!==new URL(c.origin).host)return reject(404);
  const callback=action==='callback';
  if (callback ? request.method!=='GET' : request.method!=='POST'||request.headers.get('origin')!==c.origin) return reject();
  const back=(result:string)=>{
    const r=NextResponse.redirect(c.origin+settingsPath+'?result='+result,{status:303,headers});
    r.cookies.set(binding,'',{...options,maxAge:0});
    return r;
  };
  try {
    const {user,orgIds,supabase}=await getViewer();
    if(!user||orgIds.length!==1)return callback?back('failed'):reject();
    const s=await paymentSession(supabase as unknown as Db,orgIds[0],user.id,c);
    if(callback){
      await s.finish(request.nextUrl.searchParams,request.cookies.get(binding)?.value);
      return back('connected');
    }
    if(action==='connect'){
      const {url,nonce}=await s.begin();
      const r=NextResponse.redirect(url,{status:303,headers});
      r.cookies.set(binding,nonce,{...options,maxAge:600});
      return r;
    }
    if(action==='unlink'){await s.unlink(); return back('removed');}
    if(request.headers.get('content-type')!=='application/json')return reject(415);
    if(action==='verify')return Response.json({status:await s.verify()},{headers});
    if(action==='fulfil'){
      const body=await request.json();
      if(!body||Object.keys(body).sort().join(',')!=='expected,id,target'||
        ![body.id,body.expected,body.target].every(v=>typeof v==='string'&&v.length>0&&v.length<=64))return reject(400);
      return Response.json({stage:await s.advance(body.id,body.expected,body.target)},{headers});
    }
    if(action!=='start')return reject(404);
    const body=await request.json();
    if(!body||typeof body.previous!=='string'||Object.keys(body).length!==1)return reject(400);
    return Response.json(await s.start(body.previous),{headers});
  }catch{
    if(callback||action==='connect'||action==='unlink')return back('failed');
    return reject(409);
  }
}
export {route as GET,route as POST};

import {NextResponse,type NextRequest} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {rehearsalEnabled,zayadOrigin,zayadPath} from '@/lib/zayad-preview';

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const denied=(status:number)=>NextResponse.json({error:'Unavailable'},{status,headers});
const email='octopus-mcp-b@example.com';

export async function POST(request:NextRequest){
  if(!rehearsalEnabled(process.env,request.headers.get('host'))||request.nextUrl.origin!==zayadOrigin)return denied(404);
  if(request.headers.get('origin')!==zayadOrigin||request.nextUrl.search)return denied(403);
  const type=request.headers.get('content-type')?.split(';')[0];
  if(type!=='application/x-www-form-urlencoded')return denied(415);
  if(Number(request.headers.get('content-length'))>4096)return denied(413);
  const json=request.headers.get('accept')==='application/json';
  const result=(ok:boolean)=>json?NextResponse.json({ok},{status:ok?200:401,headers}):
    NextResponse.redirect(zayadOrigin+(ok?zayadPath:'/sign-in?next='+encodeURIComponent(zayadPath)+'&error=demo'),{status:303,headers});
  try{
    const fields=await request.formData();
    const auth=await createClient();
    if([...fields.keys()].join(',')==='logout'&&fields.get('logout')==='local'){
      const {data}=await auth.auth.getUser();
      if(data.user?.email!==email)return denied(403);
      const {error}=await auth.auth.signOut({scope:'local'});
      return error?denied(503):NextResponse.json({ok:true},{headers});
    }
    const password=fields.get('password');
    if([...fields.keys()].sort().join(',')!=='email,password'||fields.get('email')!==email||
      typeof password!=='string'||!password||password.length>256)return result(false);
    const {data:current}=await auth.auth.getUser();
    if(current.user)return denied(409);
    const {data,error}=await auth.auth.signInWithPassword({email,password});
    if(error||!data.session)return result(false);
    if(data.user?.email!==email){
      await auth.auth.signOut({scope:'local'});
      return result(false);
    }
    // The normal session cookies are used. The portal still enforces MFA,
    // membership, KYC and the enrolled pilot check on every protected request.
    return result(true);
  }catch{return denied(503);}
}

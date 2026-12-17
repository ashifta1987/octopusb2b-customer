// Public store names only. The server-side connector independently checks DNS and redirects.
export function storeAddress(input:string) {
 const raw=input.trim();
 if(!raw||raw.length>300||/[\s?#@\\%]/.test(raw))return null;
 try{
  const u=new URL(raw.includes("://")?raw:"https://"+raw);
  const h=u.hostname;
  if(/\/(wp-admin|wp-login\.php|wp-json)(\/|$)/i.test(u.pathname)||u.protocol!=="https:"||u.port||u.username||u.password||h.length>253||
    !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(h)||
    /(^[0-9.]+$|\.(local|intranet|internal|localhost|home|test|invalid|onion|example|lan|arpa|corp)$)/.test(h)||
    !/^(\/[a-zA-Z0-9._~-]+)*\/?$/.test(u.pathname))return null;
  const base=u.origin+u.pathname.replace(/\/$/,"");
  return base.length<=300?{host:h,base}:null;
 }catch{return null}
}
export function approvalUrl(input:string,state:string){
 const u=storeAddress(input);
 if(!u||!/^[a-f0-9]{64}$/.test(state))return null;
 const params=new URLSearchParams({app_name:"Octopus B2B",scope:"read_write",user_id:state,
 callback_url:"https://hq.octopusb2b.com/api/webhooks/connect/woocommerce",
 return_url:"https://app.octopusb2b.com/integrations?connect=woocommerce"});
 return u.base+"/wc-auth/v1/authorize?"+params;
}
export async function wooReady(transport=fetch){
 if(process.env.VERCEL_ENV!=="production")return false;
 try{
  const res=await transport("https://hq.octopusb2b.com/api/v1/commerce/woocommerce",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(3500)});
  if(!res.ok)return false;
  const data=await res.json();
  return data?.platform==="woocommerce"&&data.approval===true
 }catch{return false}
}

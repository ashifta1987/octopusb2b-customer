import {randomBytes} from 'node:crypto'
import {config,methods,start,finish} from './providers.mjs'
import {screen} from './screen.mjs'
import {vault} from './vault.mjs'
const path='/dropship/stores/payments'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options':'nosniff'}
const fail=(status=403)=>new Response('Payment settings unavailable. Return to My Stores and try again.',{status,headers})
const redirect=location=>new Response(null,{status:303,headers:{...headers,Location:location}})
export async function handle(req,env,viewer){
  const url=new URL(req.url),q=url.searchParams
  const callback=q.get('callback')
  let id=q.get('store')
  if(!['production','preview','development'].includes(env.VERCEL_ENV) || (!id&&!callback)) return fail(404)
  if(env.VERCEL_ENV==='production' && url.origin!=='https://app.octopusb2b.com')return fail(404)
  const post=req.method==='POST'
  if(post && (req.headers.get('origin')!==url.origin ||
    !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))) return fail()
  const {user,orgIds,supabase}=await viewer()
  if(!user || orgIds.length!==1) return fail()
  if(callback){
    if(post || id || url.origin!==(env.VERCEL_ENV==='production'?'https://app.octopusb2b.com':env.PG_TEST_ORIGIN) || !methods.has(callback))return fail()
    const nonce=q.get(callback==='paypal'?'merchantId':'state')
    if(!/^[a-f0-9]{48}$/.test(nonce||''))return fail()
    try{
      id=await vault(env,supabase,user.id,orgIds[0])?.lookup(callback,nonce)
    }catch{return fail()}
    if(!id)return fail()
  }
  const {data,error}=await supabase.rpc('ds_projects')
  if(error || !Array.isArray(data))return fail()
  let store=data.find(p=>p.id===id&&!p.data.workspace?.archived)
  if(id==='original'){
    const {data:saved,error:legacyError}=await supabase.rpc('ds_store_get')
    if(legacyError || !saved?.can_edit || !saved.revision || !saved.draft)return fail()
    store={id,data:{name:saved.draft.name||'Original store',country:saved.draft.country||'GB'}}
  }
  if(!store) return fail()
  const base=url.origin+path+'?store='+encodeURIComponent(id)
  const allowedOrigin=env.VERCEL_ENV==='production'?'https://app.octopusb2b.com':env.PG_TEST_ORIGIN
  const db=url.origin===allowedOrigin?vault(env,supabase,user.id,orgIds[0],id):null
  if(post || callback){
    if(!db) return fail()
    try{
      const form=post?await req.formData():null
      const p=post?form.get('provider'):callback
      if(!methods.has(p)) return fail()
      const back=url.origin+path+'?callback='+p
      if(post && form.get('action')==='remove'){
        await db.remove(p)
        return redirect(base)
      }
      const cfg=config(p,env)
      if(!cfg) return fail()
      if(post){
        if(form.get('action')!=='add'||(p==='paypal'&&form.get('consent')!=='on'))return fail()
        if(cfg.manual){
          await db.save(p,{manual:true})
          return redirect(base)
        }
        const nonce=randomBytes(24).toString('hex')
        await db.begin(p,nonce)
        return redirect(await start(p,cfg,back,nonce))
      }
      const state=q.get(p==='paypal'?'merchantId':'state')
      if(cfg.manual || !/^[a-f0-9]{48}$/.test(state||''))return fail()
      const lock=await db.consume(p,state)
      const grant=await finish(p,cfg,back,state,q)
      await db.save(p,grant,lock)
      return redirect(base)
    }catch{return redirect(base+'&failed=1')}
  }
  let records=null,message=q.has('failed')?'Authorization did not finish. Check your test account and try again.':''
  if(db)try{records=await db.list()}catch{message='Could not load saved connections. Try again later.'}
  return new Response(screen(store,records,env,q.get('scenario'),message),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
}

import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'

export function vault(env,owner_id,org_id,store_id){
  const {PG_TEST_DB_URL:url,PG_TEST_DB_KEY:key,PG_TEST_SEAL:secret}=env
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'') || !key ||
     !/^[a-f0-9]{64}$/i.test(secret||'') || url===env.NEXT_PUBLIC_SUPABASE_URL) return null
  const ids=store_id?{owner_id,org_id,store_id}:{owner_id,org_id}
  const context=p=>Buffer.from(JSON.stringify({...ids,provider:p}))
  function seal(p,data){
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',Buffer.from(secret,'hex'),iv)
    cipher.setAAD(context(p))
    return Buffer.concat([iv,cipher.update(JSON.stringify(data)),cipher.final(),cipher.getAuthTag()]).toString('base64')
  }
  function read(p,value){
    const b=Buffer.from(value,'base64')
    const cipher=createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),b.subarray(0,12))
    cipher.setAAD(context(p))
    cipher.setAuthTag(b.subarray(-16))
    return JSON.parse(Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString())
  }
  async function db(method,payload,filters={}){
    const where=method==='POST'?{}:Object.fromEntries(Object.entries({...ids,...filters}).map(([k,v])=>[k,'eq.'+v]))
    const res=await fetch(url+'/rest/v1/store_test_connections?'+new URLSearchParams(where),{
      method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),
        'Content-Type':'application/json',Prefer:'return=representation,resolution=merge-duplicates'},
      body:payload?JSON.stringify(payload):undefined})
    if(!res.ok) throw Error('Sandbox unavailable')
    return res.json()
  }
  async function lookup(provider,pending){
    const rows=await db('GET',null,{provider,pending})
    return rows.length===1?rows[0].store_id:null
  }
  if(!store_id)return {lookup}
  return {
    async list(){
      const rows=await db('GET')
      return new Map(rows.filter(r=>r.sealed).map(r=>{
        const {account,at}=read(r.provider,r.sealed)
        return [r.provider,{suffix:account?.slice(-4),at}]
      }))
    },
    async begin(provider,pending){
      await db('POST',{...ids,provider,pending,expires_at:new Date(Date.now()+600000).toISOString()})
    },
    async consume(provider,pending){
      const lock=randomBytes(24).toString('hex')
      const [row]=await db('PATCH',{pending:lock},{provider,pending})
      if(!row || !(Date.parse(row.expires_at)>Date.now())) throw Error('Expired')
      return lock
    },
    async save(provider,grant,lock){
      const data={sealed:seal(provider,{...grant,at:new Date().toISOString()}),pending:null,expires_at:null}
      const rows=lock?await db('PATCH',data,{provider,pending:lock}):await db('POST',{...ids,provider,...data})
      if(rows.length!==1) throw Error('Connection changed')
    },
    remove:provider=>db('DELETE',null,{provider})
  }
}

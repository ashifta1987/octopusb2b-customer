import {createHmac,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'

export function vault(env,supabase,owner_id,org_id,store_id){
  const secret=env.PG_TEST_SEAL
  if(!/^[a-f0-9]{64}$/i.test(secret||''))return null
  const proof=createHmac('sha256',Buffer.from(secret,'hex')).update('gateway-rpc-v1').digest('hex')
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
  async function call(op,gateway=null,nonce=null,payload=null){
    const {data,error}=await supabase.rpc('ds_test_gateway',{proof,op,site:store_id??null,gateway,nonce,payload})
    if(error || !data)throw Error('Store authorization failed')
    return data
  }
  if(!store_id)return {lookup:(p,state)=>call('lookup',p,state)}
  return {
    async list(){
      const rows=await call('list')
      return new Map(rows.map(r=>{
        const {account,at}=read(r.provider,r.sealed)
        return [r.provider,{suffix:account?.slice(-4),at}]
      }))
    },
    begin:(p,state)=>call('begin',p,state),
    async consume(p,state){
      const lock=randomBytes(24).toString('hex')
      await call('consume',p,state,lock)
      return lock
    },
    save:(p,grant,lock)=>call(lock?'save':'manual',p,lock,seal(p,{...grant,at:new Date().toISOString()})),
    remove:p=>call('remove',p)
  }
}

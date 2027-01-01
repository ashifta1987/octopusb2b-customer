export const methods = new Map([
  ['airwallex','Airwallex'],['stripe','Stripe'],['paypal','PayPal'],
  ['razorpay','Razorpay'],['cod','Cash on delivery'],['bank','Bank transfer']
])
const endpoints = {
  airwallex:['https://www.sandbox.airwallex.com/oauth/authorize','https://api.sandbox.airwallex.com/oauth/token'],
  stripe:['https://connect.stripe.com/oauth/authorize','https://connect.stripe.com/oauth/token'],
  razorpay:['https://auth.razorpay.com/authorize','https://auth.razorpay.com/token']
}
const paypal='https://api-m.sandbox.paypal.com'
export function config(name, env){
  if (!methods.has(name)) return null
  if (['bank','cod'].includes(name)) return {manual:true}
  const prefix='PG_TEST_'+name.toUpperCase()+'_'
  const [id,secret,scope,partner]=['ID','SECRET','SCOPE','PARTNER'].map(k=>env[prefix+k])
  if (!id || !secret || (name==='stripe' && !secret.startsWith('sk_test_')) ||
      (name==='airwallex' && !scope) || (name==='paypal' && !partner)) return null
  return {id,secret,scope,partner}
}

async function request(url,options){
  const res=await fetch(url,{...options,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!res.ok) throw Error('Provider unavailable')
  return res.json()
}
async function paypalHeaders(c){
  const token=await request(paypal+'/v1/oauth2/token',{method:'POST',
    headers:{Authorization:'Basic '+Buffer.from(c.id+':'+c.secret).toString('base64')},
    body:new URLSearchParams({grant_type:'client_credentials'})})
  if(!token.access_token) throw Error('Missing authorization')
  return {Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'}
}
export async function start(name,c,redirect,state){
  if(name==='paypal'){
    const result=await request(paypal+'/v2/customer/partner-referrals',{
      method:'POST',headers:await paypalHeaders(c),
      body:JSON.stringify({tracking_id:state,partner_config_override:{return_url:redirect},
        operations:[{operation:'API_INTEGRATION',api_integration_preference:{
          rest_api_integration:{integration_method:'PAYPAL',integration_type:'THIRD_PARTY',
            third_party_details:{features:['PAYMENT','REFUND']}}}}],
        products:['EXPRESS_CHECKOUT'],legal_consents:[{type:'SHARE_DATA_CONSENT',granted:true}]})
    })
    const link=new URL(result.links.find(l=>l.rel==='action_url').href)
    if(!['https://www.sandbox.paypal.com','https://sandbox.paypal.com'].includes(link.origin)) throw Error('Invalid onboarding link')
    return link.href
  }
  const params=new URLSearchParams({client_id:c.id,redirect_uri:redirect,state,
    response_type:'code',scope:name==='airwallex'?c.scope:'read_write'})
  return endpoints[name][0]+'?'+params
}
export async function finish(name,c,redirect,state,query){
  if(name==='paypal'){
    const seller=query.get('merchantIdInPayPal')
    if(!/^[A-Z0-9]{10,20}$/.test(seller||'') || query.get('merchantId')!==state) throw Error('Invalid seller')
    const headers=await paypalHeaders(c)
    const path=paypal+'/v1/customer/partners/'+encodeURIComponent(c.partner)+'/merchant-integrations'
    const match=await request(path+'?tracking_id='+state,{headers})
    const status=await request(path+'/'+seller,{headers})
    if(match.merchant_id!==seller || status.merchant_id!==seller ||
       !status.payments_receivable || !status.primary_email_confirmed ||
       !status.oauth_integrations?.some(i=>i.oauth_third_party?.some(t=>t.partner_client_id===c.id)))
      throw Error('Seller onboarding incomplete')
    return {account:seller}
  }
  const code=query.get('code')
  if (!code || query.has('error')) throw Error('Cancelled')
  const data={client_id:c.id,client_secret:c.secret,redirect_uri:redirect,grant_type:'authorization_code',code}
  const token=await request(endpoints[name][1],name==='razorpay'?
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,mode:'test'})}:
    {method:'POST',body:new URLSearchParams(data)})
  if (name==='stripe' && token.livemode!==false ||
      name==='razorpay' && !token.public_token?.startsWith('rzp_test_')) throw Error('Test account required')
  const account=token[{stripe:'stripe_user_id',airwallex:'account_id',razorpay:'razorpay_account_id'}[name]]
  if(!account || !token.access_token) throw Error('Incomplete grant')
  return {account,refresh:token.refresh_token,access:token.access_token,expiresIn:token.expires_in}
}

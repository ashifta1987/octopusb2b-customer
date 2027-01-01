const assert=require('node:assert/strict')
const http=require('node:http')
const {chromium}=require('playwright')
async function run(){
 const {handle}=await import('../src/app/dropship/stores/payments/handler.mjs')
 const {simulate}=await import('../src/app/dropship/stores/payments/simulation.mjs')
 const rows=[]
 const env={VERCEL_ENV:'preview',PG_TEST_SEAL:'1'.repeat(64)}
 for(const p of ['STRIPE','AIRWALLEX','RAZORPAY','PAYPAL']){
   env['PG_TEST_'+p+'_ID']='app'
   env['PG_TEST_'+p+'_SECRET']='sk_test_example'
 }
 env.PG_TEST_PAYPAL_PARTNER='partner'
 env.PG_TEST_AIRWALLEX_SCOPE='test'
 let archived=false,owner='one',tracking,live=false
 const viewer=async()=>({user:{id:owner},orgIds:['org'],supabase:{rpc:async (fn,args)=>{
   if(fn==='ds_test_gateway'){
     const {site,gateway,op,nonce,payload}=args
     const own=rows.filter(r=>r.owner===owner)
     if(op==='lookup')return {data:own.find(r=>r.provider===gateway&&r.pending===nonce&&r.expires_at>Date.now())?.store_id}
     if(op==='list')return {data:own.filter(r=>r.store_id===site&&r.sealed)}
     let row=own.find(r=>r.store_id===site&&r.provider===gateway)
     if(!row && ['begin','manual'].includes(op)){
       row={store_id:site,owner,provider:gateway};rows.push(row)
     }
     if(!row)return {data:false}
     if(op==='remove')rows.splice(rows.indexOf(row),1)
     if(op==='begin')Object.assign(row,{pending:nonce,expires_at:Date.now()+600000})
     if(['consume','save'].includes(op)&&nonce!==row.pending)return {data:false}
     if(op==='consume')row.pending=payload
     if(['manual','save'].includes(op))Object.assign(row,{sealed:payload,pending:null})
     return {data:true}
   }
   if(fn==='ds_store_get')return {data:{can_edit:true,revision:1,draft:{name:'Original store',country:'GB'}}}
   assert.equal(fn,'ds_projects')
   return {data:['a','b','c'].map((id,i)=>({id,data:{name:'Example <Store> '+id,country:['GB','US','AE'][i],workspace:{archived}}}))}
 }}})
 const json=Response.json.bind(Response)
 global.fetch=async (href,init)=>{
   const url=new URL(href)
   if(url.host==='api-m.sandbox.paypal.com'){
     if(url.pathname.endsWith('partner-referrals')){
       tracking=JSON.parse(init.body).tracking_id
       return json({links:[{rel:'action_url',href:'https://www.sandbox.paypal.com/authorize'}]})
     }
     if(url.pathname.includes('merchant-integrations'))return json({merchant_id:'SELLER1234567',payments_receivable:true,primary_email_confirmed:true,oauth_integrations:[{oauth_third_party:[{partner_client_id:'app'}]}]})
     assert.equal(url.pathname,'/v1/oauth2/token')
   }else{
     assert.ok(['https://auth.razorpay.com/token','https://connect.stripe.com/oauth/token','https://api.sandbox.airwallex.com/oauth/token'].includes(href))
     if(url.host==='auth.razorpay.com')assert.equal(JSON.parse(init.body).mode,'test')
   }
   return json({account_id:'acct_1234',stripe_user_id:'acct_1234',razorpay_account_id:'acct_1234',access_token:'secret_test_value',public_token:'rzp_test_123',livemode:live})
 }
 const server=http.createServer(async(req,res)=>{
   let body=''
   for await(const chunk of req)body+=chunk
   const result=await handle(new Request(env.PG_TEST_ORIGIN+req.url,{method:req.method,headers:req.headers,body:body||undefined}),env,viewer)
   res.writeHead(result.status,Object.fromEntries(result.headers))
   res.end(await result.text())
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin=env.PG_TEST_ORIGIN='http://127.0.0.1:'+server.address().port
 const base=origin+'/dropship/stores/payments?store='
 const get=path=>handle(new Request(base+path),env,viewer)
 const back=query=>handle(new Request(base.split('?')[0]+'?'+query.slice(1)),env,viewer)
 const post=(provider,site='a',from=origin)=>handle(new Request(base+site,{method:'POST',headers:{origin:from},body:new URLSearchParams({provider,action:'add',consent:'on'})}),env,viewer)
 const location=r=>r.headers.get('location')
 let browser
 try{
   assert.equal((await post('cod','a','https://other.example')).status,403)
   assert.equal((await get('unknown')).status,403)
   archived=true;assert.equal((await get('a')).status,403);archived=false
   env.VERCEL_ENV='production'
   assert.equal((await get('a')).status,404)
   for(const site of ['original','a','b','c']){
     const liveUrl='https://app.octopusb2b.com/dropship/stores/payments?store='+site
     const res=await handle(new Request(liveUrl),env,viewer)
     assert.equal(res.status,200)
     assert.match(await res.text(),/Checkout is off/)
     const bad=await handle(new Request(liveUrl,{method:'POST',headers:{origin:'https://app.octopusb2b.com'},body:new URLSearchParams({action:'charge',provider:'stripe'})}),env,viewer)
     assert.equal(bad.status,403)
   }
   env.VERCEL_ENV='preview'
   const db=env.PG_TEST_SEAL
   delete env.PG_TEST_SEAL
   assert.equal((await post('stripe')).status,403)
   assert.match(await (await get('a')).text(),/Setup pending/)
   env.PG_TEST_SEAL=db
   for(const p of ['stripe','airwallex','razorpay','paypal']){
     const link=new URL(location(await post(p)))
     const state=p==='paypal'?tracking:link.searchParams.get('state')
     const callback='&callback='+p+(p==='paypal'?'&merchantIdInPayPal=SELLER1234567&merchantId=':'&code=test&state=')+state
     assert.equal((await get('b'+callback)).status,403)
     owner='other';assert.equal((await back(callback)).status,403);owner='one'
     assert.equal(location(await back(callback)),base+'a')
     assert.equal((await back(callback)).status,403)
     assert.ok(rows.find(r=>r.provider===p).sealed)
   }
   assert.ok(!JSON.stringify(rows).includes('secret_test_value'))
   const begin=async()=>new URL(location(await post('stripe','b'))).searchParams.get('state')
   const finish=s=>back('&callback=stripe&code=test&state='+s)
   live=true;assert.match(location(await finish(await begin())),/failed/);live=false
   assert.match(location(await back('&callback=stripe&error=denied&state='+await begin())),/failed/)
   const expired=await begin()
   rows.find(r=>r.store_id==='b').expires_at='2000-01-01'
   assert.equal((await finish(expired)).status,403)
   assert.throws(()=>simulate([{id:'1',type:'capture',amount:1}]))
   console.log('PASS authorization, test mode, owner/store isolation, replay, expiry, cancellation, missing setup, access guards')
   browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']})
   for(const [width,height] of [[1440,900],[390,844],[320,700]]){
     const page=await browser.newPage({viewport:{width,height},hasTouch:width<600,isMobile:width<600})
     page.setDefaultTimeout(3500)
     await page.goto(base+'a')
     assert.equal(await page.getByText(/Test authorization saved/).count(),4)
     assert.ok(!(await page.content()).includes('secret_test_value'))
     const click=async name=>{
       await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name}).click()])
     }
     for(const label of ['Cash on delivery','Bank transfer']){
       await click('Save preference '+label)
       await page.reload()
       await page.getByText('Test preference saved').waitFor()
       await click('Remove '+label)
     }
     for(const [scenario,expected] of Object.entries({sale:'$32.00',refund:'Cancelled',dispute:'On hold',low:'Insufficient funds',mismatch:'$1.80'})){
       await page.getByRole('combobox').selectOption(scenario)
       await click('Run simulation')
       await page.getByRole('article').getByText(expected,{exact:true}).waitFor()
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
     }
     for(const [site,country] of [['b','United States'],['c','United Arab Emirates'],['original','United Kingdom']]){
       await page.goto(base+site)
       await page.getByText(new RegExp(' · '+country+' · USD')).waitFor()
       assert.equal(await page.getByText('Not connected',{exact:true}).count(),4)
       await click('Save preference Cash on delivery')
       await page.goto(base+'a')
       assert.equal(await page.getByText('Test preference saved').count(),0)
       await page.goto(base+site)
       await click('Remove Cash on delivery')
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
     }
     await page.goto(base+'b')
     assert.equal(await page.getByText(/Test authorization saved/).count(),0)
     await page.close()
     console.log('PASS',width,height,'gateway status, isolation, save/reload/remove, five simulations, horizontal fit')
   }
 }finally{await browser?.close();server.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})

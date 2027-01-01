const assert=require('node:assert/strict')
const http=require('node:http')
const {chromium}=require('playwright')
async function run(){
 const {handle}=await import('../src/app/dropship/stores/payments/handler.mjs')
 const {simulate}=await import('../src/app/dropship/stores/payments/simulation.mjs')
 const rows=[]
 const env={VERCEL_ENV:'preview',PG_TEST_DB_URL:'https://fixture.supabase.co',PG_TEST_DB_KEY:'dummy',PG_TEST_SEAL:'1'.repeat(64)}
 for(const p of ['STRIPE','AIRWALLEX','RAZORPAY','PAYPAL']){
   env['PG_TEST_'+p+'_ID']='app'
   env['PG_TEST_'+p+'_SECRET']='sk_test_example'
 }
 env.PG_TEST_PAYPAL_PARTNER='partner'
 env.PG_TEST_AIRWALLEX_SCOPE='test'
 let archived=false,owner='one',tracking,live=false
 const viewer=async()=>({user:{id:owner},orgIds:['org'],supabase:{rpc:async fn=>{
   assert.equal(fn,'ds_projects')
   return {data:['a','b'].map(id=>({id,data:{name:'Example <Store> '+id,country:'GB',workspace:{archived}}}))}
 }}})
 const json=Response.json.bind(Response)
 global.fetch=async (href,init)=>{
   const url=new URL(href)
   if(url.host==='fixture.supabase.co'){
     const data=init.body?JSON.parse(init.body):{}
     if(init.method==='POST'){
       let row=rows.find(r=>['owner_id','org_id','store_id','provider'].every(k=>r[k]===data[k]))
       if(!row){row={};rows.push(row)}
       return json([Object.assign(row,data)])
     }
     const matches=rows.filter(r=>Array.from(url.searchParams).every(([k,v])=>'eq.'+r[k]===v))
     if(init.method==='DELETE')matches.forEach(r=>rows.splice(rows.indexOf(r),1))
     if(init.method==='PATCH')matches.forEach(r=>Object.assign(r,data))
     return json(matches)
   }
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
   env.VERCEL_ENV='production';assert.equal((await get('a')).status,404);env.VERCEL_ENV='preview'
   const db=env.PG_TEST_DB_KEY
   delete env.PG_TEST_DB_KEY
   assert.equal((await post('stripe')).status,403)
   assert.match(await (await get('a')).text(),/Platform setup needed/)
   env.PG_TEST_DB_KEY=db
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
   assert.match(location(await finish(expired)),/failed/)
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
     await page.goto(base+'b')
     assert.equal(await page.getByText(/Test authorization saved/).count(),0)
     await page.close()
     console.log('PASS',width,height,'gateway status, isolation, save/reload/remove, five simulations, horizontal fit')
   }
 }finally{await browser?.close();server.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})

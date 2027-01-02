const { chromium, firefox, webkit } = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const engine = process.env.ENGINE;
  if(process.env.BASE_URL==='http://localhost:3000' && engine==='chrome'){
    require('node:child_process').execFileSync(process.execPath,['--test','examples/independent-site/check.test.mjs','tests/site-assistant.test.mjs'],{stdio:'inherit'});
  }
  if(!process.env.BASE_URL&&engine==='chrome'){
    const https=require('node:https');
    for(const path of ['/favicon.ico','/robots.txt','/sign-in?from=website']){
      await new Promise((resolve,reject)=>{
        https.get('https://app.octopusb2b.com'+path,{minVersion:'TLSv1.3'},res=>{
          console.log(path,res.socket.getProtocol(),res.statusCode,res.headers['content-type']);
          res.resume();
          if(res.statusCode!==200||(!path.includes('sign-in')&&res.headers['content-type']?.includes('text/html')))reject(Error('Unexpected response '+path));
          else resolve();
        }).on('error',reject)
      });
    }
  }
  const browser = await (engine==='firefox'?firefox:engine==='webkit'?webkit:chromium).launch(
    engine==='chrome'||engine==='msedge'?{channel:engine}:{});
  let failed=false;
  try{
    for(const width of [1440,390,320]){
      const page=await browser.newPage({viewport:{width,height:900}});
      const errors=[];
      page.on('pageerror',error=>errors.push([error.name,error.message.slice(0,180)]));
      const base=process.env.BASE_URL||'https://app.octopusb2b.com';
      if(engine === 'chrome'){
        const builder = '/dropship/connected-sites/build';
        const start = await page.request.get(base+builder+'?next=/dashboard&start=1',{maxRedirects:0});
        assert.equal(start.status(),303);
        const expected = new URL('/sign-in',base);
        expected.searchParams.set('from','website');
        expected.searchParams.set('next',builder);
        assert.equal(new URL(start.headers().location,base).href,expected.href);
        if(process.env.BASE_URL){
          await page.goto(base+builder);
        }else{
          await page.goto('https://www.hostoctopus.com/',{waitUntil:'domcontentloaded'});
          const banner = page.getByRole('link',{name:'Build my store',exact:true});
          assert.equal(await banner.getAttribute('href'),base+builder);
          await banner.click();
        }
        await page.waitForURL(expected.href);
        await page.getByRole('button',{name:/Continue with Google/}).waitFor();
        await page.getByText('MCP AI Store Builder',{exact:true}).waitFor();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        console.log('Signed-out Build my store passed',width,expected.pathname,expected.searchParams.get('next'));
      }
      if(width===1440){
        const expected=new Map([
          ['sign-in','/'],['performance','/'],['octo','/'],['orders','/'],['cart','/'],['dashboard','/'],
          ['sourcing','/catalogue/sourcing'],['turnkey','/catalogue/turnkey'],
          ['dropshipping','/catalogue/dropshipping'],['search?q=chair&token=no','/catalogue/sourcing?q=chair'],
          ['rfq?qty=10&token=discard','/'],['shipments','/'],['warehouse','/'],['support','/'],
          ['wallet','/wallet'],['integrations','/'],['visit-china','/'],
        ]);
        for(const [path,target] of expected){
          const res=await page.request.get(base+'/'+path,{maxRedirects:0});
          assert.equal(res.status(),307,path);
          assert.equal(res.headers().location,'https://www.hostoctopus.com'+target,path);
          assert.match(res.headers()['cache-control'],/no-store/);
        }
      }
      const id='11111111-1111-4111-8111-111111111111';
      const entries = new Map([
        ['/rfq?qty=500&country=AE','Qty 500 · Ship to AE'],
        ['/sample?product='+id,'Request a sample'],
        ['/turnkey-projects/new','Plan your project'],
        ['/dropshipping/'+id+'/sample/checkout?variant='+id+'&qty=2&country=GB','2 samples · Ship to GB']
      ]);
      const routes=['sign-in?from=website','sign-in?from=website&provider=google&next=%2Frfq'];
      if(process.env.BASE_URL) for(const path of entries.keys()) routes.push('sign-in?from=website&provider=google&next='+encodeURIComponent(path));
      for(const route of routes){
        const res=await page.goto((process.env.BASE_URL||'https://app.octopusb2b.com')+'/'+route,{waitUntil:'load'});
        await page.locator('h1, main, input[type=email]').first().waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        await page.waitForLoadState('networkidle',{timeout:7000}).catch(()=>{});
        if(!process.env.BASE_URL)assert.match(res.headers()['strict-transport-security']||'',/max-age=[1-9]/i);
        assert(await page.evaluate(()=>document.styleSheets.length>0&&!document.body.innerText.includes('This page could not be found')&&!document.body.innerText.includes('Application error')),route);
        if(route.startsWith('sign-in')){
          const expected = entries.get(new URLSearchParams(route.slice(route.indexOf('?')+1)).get('next'));
          if (expected) {
            assert(await page.getByText(expected,{exact:true}).isVisible());
            assert(await page.locator('a.entry-back').isVisible());
          }
          assert(await page.getByRole('button',{name:'Continue with Google'}).isVisible());
          assert.equal(await page.locator('input[type=email]').count(),route.includes('provider=google')?0:1);
        }
        const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,
          viewport:[innerWidth,document.documentElement.scrollWidth,document.styleSheets.length], mixed:location.protocol==="https:"&&[...document.images].some(i=>i.currentSrc.startsWith('http://')),
          small:[...document.querySelectorAll('button,a[href],summary,input:not([type=hidden]),select')].filter(el=>{
            const r=el.getBoundingClientRect();
            return !el.matches(':disabled')&&r.width>0&&r.height>0&&(r.width<48||r.height<48)&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }).map(el=>[el.tagName,el.className.slice(0,32),el.offsetWidth,el.offsetHeight])}));
        console.log(engine,width,route,res.status(),layout,errors);
        if((!res.ok()&&res.status()!==304)||layout.overflow||layout.mixed||errors.length||(width<768&&layout.small.length))failed=true;
      }
      if(process.env.BASE_URL==='http://localhost:3000') await require('./storefront.cjs')(page, base);
      if(process.env.BASE_URL) await require('./product-summary.cjs')(page, width);
      await page.close();
    }
  }finally{await browser.close()}
  assert(!failed,'Review the failing route, browser and viewport above');
})().catch(e=>{console.error(e);process.exitCode=1});

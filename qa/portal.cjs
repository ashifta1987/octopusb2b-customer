const { chromium, firefox, webkit } = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const engine = process.env.ENGINE;
  if(!process.env.BASE_URL&&engine==='chrome'){
    const https=require('node:https');
    for(const path of ['/favicon.ico','/robots.txt','/performance']){
      await new Promise((resolve,reject)=>{
        https.get('https://app.octopusb2b.com'+path,{minVersion:'TLSv1.3'},res=>{
          console.log(path,res.socket.getProtocol(),res.statusCode,res.headers['content-type']);
          res.resume();
          if(res.statusCode!==200||(!path.includes('performance')&&res.headers['content-type']?.includes('text/html')))reject(Error('Unexpected response '+path));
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
      const protectedRoutes = new Map([
        ['dropship-catalogue','/dropshipping'],
        ['dropshipping','/dropshipping'],
        ['dropshipping?q=cup&token=discard','/dropshipping?q=cup'],
        ['dropshipping/example-1?country=AE','/dropshipping/example-1?country=AE'],
        ['account/turnkey/new?project=1-robotic-cafe','/turnkey-projects/new?project_id=1-robotic-cafe'],
      ]);
      for(const route of ['sign-in','octo','products','sourcing','turnkey',...protectedRoutes.keys(),'search','cart','performance']){
        const res=await page.goto((process.env.BASE_URL||'https://app.octopusb2b.com')+'/'+route,{waitUntil:'load'});
        await page.locator('h1, main, input[type=email]').first().waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        await page.waitForLoadState('networkidle',{timeout:7000}).catch(()=>{});
        if(!process.env.BASE_URL)assert.match(res.headers()['strict-transport-security']||'',/max-age=[1-9]/i);
        assert(await page.evaluate(()=>document.styleSheets.length>0&&!document.body.innerText.includes('This page could not be found')&&!document.body.innerText.includes('Application error')),route);
        if(protectedRoutes.has(route)){
          const login = new URL(page.url());
          assert.equal(login.pathname,'/sign-in');
          assert.deepEqual([...login.searchParams], [['next',protectedRoutes.get(route)]]);
          assert(await page.locator('input[type=email]').isVisible());
        }else if(['products','sourcing','turnkey'].includes(route)){
          const active=route==='products'?'sourcing':route;
          assert.equal(new URL(page.url()).pathname,'/'+active);
          assert.equal(await page.locator('nav[aria-label="Catalogues"] a').count(),3);
          assert.equal(await page.locator('nav[aria-label="Catalogues"] [aria-current=page]').getAttribute('href'),'/'+active);
        }
        const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,
          viewport:[innerWidth,document.documentElement.scrollWidth,document.styleSheets.length], mixed:location.protocol==="https:"&&[...document.images].some(i=>i.currentSrc.startsWith('http://')),
          small:[...document.querySelectorAll('button,a[href],summary,input:not([type=hidden]),select')].filter(el=>{
            const r=el.getBoundingClientRect();
            return !el.matches(':disabled')&&r.width>0&&r.height>0&&(r.width<48||r.height<48)&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }).map(el=>[el.tagName,el.className.slice(0,32),el.offsetWidth,el.offsetHeight])}));
        console.log(engine,width,route,res.status(),layout,errors);
        if(!res.ok()||layout.overflow||layout.mixed||errors.length||(width<768&&layout.small.length))failed=true;
      }
      await page.close();
    }
  }finally{await browser.close()}
  assert(!failed,'Review the failing route, browser and viewport above');
})().catch(e=>{console.error(e);process.exitCode=1});

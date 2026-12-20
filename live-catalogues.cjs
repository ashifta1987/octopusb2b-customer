const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const blue='rgb(16, 85, 196)',red='rgb(198, 40, 40)';
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});let failures=0;
try{
for(const width of [1440,390]) {
const p=await b.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});p.setDefaultTimeout(12000);
const check=async (l,color)=>{
await l.first().waitFor();await p.mouse.move(0,0);
const [bg,w,h]=await l.first().evaluate(e=>[getComputedStyle(e).backgroundColor,e.offsetWidth,e.offsetHeight]);
console.log('Verified live',width,p.url().split('?')[0],bg,w,h);assert.equal(bg,color);assert.ok(h>=44);
assert.ok(await p.locator('body').evaluate(e=>e.scrollWidth<=window.innerWidth+1));
};
for(const path of ['dropshipping','sourcing','turnkey'])try{
await p.goto('https://app.octopusb2b.com/'+path,{waitUntil:'domcontentloaded'});
if(path!=='dropshipping'){await check(p.locator('.cc-open'),blue);continue}
const pitch=p.locator('.cc-sample-pitch a');await check(pitch,blue);
await pitch.click();const selected=p.locator('.cc-drop:target');await selected.waitFor();
await selected.locator('[data-ready=true]').waitFor();await check(selected.locator('.cc-sample-buy'),red);
await selected.locator('.cc-sample-buy').click();await p.waitForURL('**/dropshipping/*');
await p.locator('[data-ready=true]').first().waitFor();await check(pitch,blue);await pitch.click();
await p.locator('#sample-options:target').waitFor();await check(p.locator('button.cc-sample-buy'),red);
console.log('Verified live sample details',width);
}catch(e){failures++;console.log('Error',width,path,p.url().split('?')[0],e.message.slice(0,250));}
await p.close();
}
}finally{await b.close()}
assert.equal(failures,0)})();

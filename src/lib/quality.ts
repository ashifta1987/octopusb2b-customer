export type Point={metric:string;value:number};
export const sampleKey="octo.quality.tab.v1";
export const sharingKey="octo.quality.share.v1";
export const names=["LCP","INP","CLS","TTFB","search","empty","searchError","cart","cartError","checkout","shipping","variant","mismatch","imageError","hero","format","overflow","tap","js","view","notfound","mixed","quoteError"] as const;
export type Metric=typeof names[number];
let queue:Point[]=[];
let timer:number|undefined;
export function historyPoints():Point[]{
  try{return JSON.parse(sessionStorage.getItem(sampleKey)||"[]")}catch{return []}
}
export function flush(){
  clearTimeout(timer);
  if(!queue.length)return;
  try{
    if(localStorage.getItem(sharingKey)!=="yes"){queue=[];return}
    let session=sessionStorage.getItem("octo.quality.session");
    if(!session){session=crypto.randomUUID();sessionStorage.setItem("octo.quality.session",session)}
    const ua=navigator.userAgent;
    const browser=/Edg\//.test(ua)?"Edge":/Firefox|FxiOS/.test(ua)?"Firefox":/Chrome|CriOS/.test(ua)?"Chrome":/Safari/.test(ua)?"Safari":"Other";
    const body=JSON.stringify({session,browser,device:innerWidth<768?"mobile":"desktop",points:queue.splice(0,40)});
    void fetch("/api/quality",{method:"POST",body,headers:{"Content-Type":"application/json"},keepalive:true,cache:"no-store"}).catch(()=>{});
  }catch{queue=[]}
}
export function record(metric:Metric,value:number){
  if(typeof window==="undefined"||!Number.isFinite(value)||value<0)return;
  const point={metric,value:Math.round(value*10000)/10000};
  try{
    sessionStorage.setItem(sampleKey,JSON.stringify([...historyPoints(),point].slice(-600)));
    window.dispatchEvent(new Event("quality-update"));
    if(localStorage.getItem(sharingKey)==="yes"){
      queue.push(point);
      if(queue.length===1)timer=window.setTimeout(flush,5000);
      if(queue.length>=40)flush();
    }
  }catch{}
}
export function afterPaint(metric:Metric,start:number){
  requestAnimationFrame(()=>requestAnimationFrame(()=>record(metric,performance.now()-start)));
}
export async function measureCart<T extends {ok:boolean}|null>(fn:()=>Promise<T>){
  const start=performance.now();
  try{
    const result=await fn();
    record("cartError",result?.ok?0:1);
    if(result?.ok)afterPaint("cart",start);
    return result;
  }catch(error){record("cartError",1);throw error}
}

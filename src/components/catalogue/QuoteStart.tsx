import type {LiveItem} from "./LiveRates";

// Start the first batch while React is still loading. Only constant code enters
// the script. React escapes the parcel data in a separate HTML attribute.
// The hydrated client handles navigation, script blocking and later batches.
const start = `(function(){
  var el=document.currentScript, body=el.dataset.batch;
  if(!body || document.prerendering || document.visibilityState==="hidden")return;
  var controller=new AbortController();
  var timer=setTimeout(function(){controller.abort()},18000);
  el.quoteRequest=fetch("/api/shipping-trial/batch",{
    method:"POST",headers:{"Content-Type":"application/json"},body:body,signal:controller.signal
  }).catch(function(){return null}).finally(function(){clearTimeout(timer)});
  el.cancelQuote=function(){controller.abort()};
})();`;

export function QuoteStart({items}:{items:LiveItem[]}){
  const first=items.filter(i=>i.parcel).slice(0,24);
  if(!first.length)return null;
  return <script id="catalogue-quote-start" data-batch={JSON.stringify({items:first})} dangerouslySetInnerHTML={{__html:start}}/>;
}

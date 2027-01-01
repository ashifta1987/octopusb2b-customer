import {methods,config} from './providers.mjs'
import {sample} from './simulation.mjs'
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=n=>'$'+(n/100).toFixed(2)
const cases=new Map([['sale','Successful payment'],['low','Low wallet balance'],['refund','Full refund'],['dispute','Dispute'],['mismatch','Settlement mismatch']])
export function screen(store,records,env,scenario,message=''){
  const name=escape(store.data.name)
  const market=escape(new Map([['GB','United Kingdom'],['UK','United Kingdom'],['AE','United Arab Emirates'],['US','United States']]).get(store.data.country)||store.data.country)
  const rows=Array.from(methods,([id,label])=>{
    const cfg=config(id,env), saved=records?.get(id)
    const manual=['cod','bank'].includes(id)
    const status=saved?(manual?'Test preference saved':'Test authorization saved · •••• '+escape(saved.suffix)):
      !records||!cfg?'Setup pending':manual?'Off':'Not connected'
    const action=saved?'Remove':manual?'Save preference':'Connect'
    return `<form method="post">
      <input type="hidden" name="provider" value="${id}">
      <div><strong>${label}</strong><small>${status}</small>
      ${id==='paypal' && cfg && records && !saved?'<label><input type="checkbox" name="consent" required> I agree to share test onboarding data with PayPal.</label>':''}
      ${saved&&!manual?'<small>Removing clears this store’s saved access. Revoke permission separately with the provider.</small>':''}</div>
      <button aria-label="${action} ${label}" name="action" value="${saved?'remove':'add'}" ${!records||(!saved&&!cfg)?'disabled':''}>${action}</button></form>`
  })
  const result=cases.has(scenario)?sample(scenario):null
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Payments · ${name}</title><style>
  *{box-sizing:border-box}body{background:#f5f7fb;color:#11193c;font:15px/1.5 system-ui;margin:0}
  main{max-width:790px;padding:clamp(16px,4vw,38px);margin:auto;overflow-wrap:anywhere}
  a{color:#344364;text-decoration:none;font-weight:600}a:hover{text-decoration:underline}
  h1{font-size:32px;letter-spacing:-1px;margin:24px 0 0}h2{font-size:18px;margin:28px 0 8px}
  p,small{color:#53607a;margin:4px 0 14px}small,label{display:block;font-size:14px;margin:3px 0}
  aside,section{border-radius:14px;border:1px solid #dce1ee;background:white}
  aside{background:#edf3ff;padding:14px 18px}form,article{padding:16px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
  form+form{border-top:1px solid #e3e8ef}form>div{flex:1;min-width:138px}
  button,select{font:inherit;color:inherit;padding:10px 14px;border:1px solid #cbd3e2;border-radius:9px;background:white;min-height:44px;max-width:100%}
  button{cursor:pointer;background:#13234c;color:white;font-weight:600;border:none}
  button:disabled{background:#edf0f5;color:#53607a;cursor:default}button:enabled:hover{background:#354883}
  article{border-top:1px solid #e3e8ef}article div{width:46%}output{display:block;padding:12px 0;font-weight:600}
  </style><main><a href="/dropship/stores">← My stores</a><h1>Payments</h1>
  <p>${name} · ${market} · USD</p>
  <aside><b>Sandbox only</b> · Checkout is off. No payments or orders can be submitted.</aside>
  ${message?'<output role="status">'+escape(message)+'</output>':''}
  <h2>Payment gateways</h2><p>${rows.slice(0,4).every(r=>r.includes('Setup pending'))?'OctopusB2B must finish provider setup before you can connect a test account.':'Connect a test account for this store only.'}</p>
  <section>${rows.slice(0,4).join('')}</section>
  <h2>Manual payments</h2><p>Save a test preference only. No bank details or delivery instructions are collected.</p>
  <section>${rows.slice(4).join('')}</section>
  <h2>Simulate a sale</h2><p>Sample figures only · $30 sale, $1.20 fee and $18 fulfilment cost. Refunds and disputes assume the fee is reversed.</p>
  <section><form method="get"><input type="hidden" name="store" value="${escape(store.id)}"><select aria-label="Scenario" name="scenario">
  ${Array.from(cases,([k,v])=>'<option value="'+k+'" '+(k===scenario?'selected':'')+'>'+v+'</option>').join('')}</select><button>Run simulation</button></form>
  ${result?`<article aria-label="Simulation results">${Object.entries({'Payment':result.payment,'Fulfilment':result.fulfilment,'Wallet reserved':money(result.reserved),'Wallet available':money(result.available),'Expected payout':money(result.net),'Settlement':money(result.settled),'Difference':money(result.difference)}).map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')}</article>`:''}</section></main></html>`
}

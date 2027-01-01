// Pure, ephemeral, integer cents. No order, wallet or provider client.
export function simulate(events,opening=5000){
  const sale=3000,cost=1800,fee=120
  const seen=new Set()
  let paid=false,refunded=false,disputed=false,reserved=0,settled=0
  for(const {id,type,amount} of events){
    if(!id || seen.has(id)) continue
    seen.add(id)
    if(type==='capture' && !paid && amount===sale){
      paid=true
      if(opening>=cost) reserved=cost
    } else if(type==='refund' && paid && !disputed && amount===sale){
      refunded=true
      reserved=0
    } else if(type==='dispute' && paid && !refunded){
      disputed=true
      reserved=0
    } else if(type==='settlement' && Number.isSafeInteger(amount)) settled+=amount
    else throw Error('Invalid transition')
  }
  const net=paid&&!refunded&&!disputed?sale-fee:0
  return {
    payment:refunded?'Refunded':disputed?'Disputed':paid?'Confirmed':'Pending',
    fulfilment:refunded?'Cancelled':disputed?'On hold':reserved?'Ready for review':paid?'Insufficient funds':'Waiting',
    reserved,available:opening-reserved,net,settled,difference:net-settled
  }
}
export function sample(scenario){
  const capture={id:'a',type:'capture',amount:3000}
  const events=[capture,capture]
  if(['refund','dispute'].includes(scenario)) events.push({id:'b',type:scenario,amount:3000})
  events.push({id:'c',type:'settlement',amount:scenario==='mismatch'?2700:['refund','dispute'].includes(scenario)?0:2880})
  return simulate(events,scenario==='low'?500:5000)
}

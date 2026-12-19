// One navigation in this tab only. Both payment paths validate the quote
// and recompute amounts on the server before accepting payment.
export type SamplePrice = {
  expiresAt: string; quoteId: string | null; title: string;
  variant: { id: string; label: string }; qty: number; goods: number;
  processing: number; sampleFee: number; parcelG: number;
  postcode: string | null; country: string;
  options: {
    serviceCode: string; serviceName: string; shipping: number;
    daysMin: number | null; daysMax: number | null; dutyTerms: "DDP" | "DAP" | null;
    subtotal: number; vat: number; total: number;
  }[];
};

type Selection = { scope: string; productId: string; service: string };
let pending: (Selection & { quote: SamplePrice; received: number }) | undefined;

export function carryPrice(selection: Selection, quote: SamplePrice, received: number) {
  pending = { ...selection, quote, received };
}

export function takePrice(request: Selection & { variant: string; qty: number; country: string; postcode: string }) {
  const entry = pending;
  pending = undefined;
  if (!entry || entry.scope !== request.scope || entry.productId !== request.productId ||
      entry.service !== request.service) return null;
  const now = Date.now();
  const q = entry.quote;
  if (!q.quoteId || !(entry.received <= now && now - entry.received <= 60000) ||
      !(Date.parse(q.expiresAt) > now + 60000) || q.country !== request.country ||
      (q.postcode ?? "") !== request.postcode || q.variant.id !== request.variant ||
      q.qty !== request.qty || !q.options.some(o => o.serviceCode === request.service)) return null;
  return q;
}

export function validBreakdown(q:SamplePrice,variant:string,qty:number,country:string,postcode:string){
 if(q?.variant?.id!==variant||q.qty!==qty||q.country!==country||(q.postcode??"")!==postcode||!Array.isArray(q.options))return false;
 const ok=(x:number)=>Number.isSafeInteger(x)&&x>=0;
 return [q.goods,q.processing,q.sampleFee].every(ok)&&q.options.every(o=>
   [o.shipping,o.subtotal,o.vat,o.total].every(ok)&&o.shipping>0&&
   o.subtotal===q.goods+q.processing+q.sampleFee+o.shipping&&o.total===o.subtotal+o.vat);
}

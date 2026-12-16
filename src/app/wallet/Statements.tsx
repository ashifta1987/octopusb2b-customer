import {Card} from "@/components/detail";
import {field} from "@/components/forms";
import {workspace} from "@/lib/customer-workspace";
import {getViewer} from "@/lib/viewer";
export async function Statements(){
 const {orgIds,supabase}=await getViewer();
 const month=new Date().toISOString().slice(0,7);
 return <Card title="Wallet statements" id="statements">
  <p className="mb-3 text-sm text-slate-600">Download a monthly CSV with opening and closing balances, debits and credits. The current month includes entries posted so far. All dates use UTC.</p>
  {await Promise.all(orgIds.map(async org=>{
   const {data}=await workspace(supabase,"wallets",{org});
   if(!data)return <p key={org} role="alert">Wallet details are unavailable. Refresh before downloading.</p>;
   if(!data.currencies.length)return <p key={org}>No wallet has been opened for {data.name}.</p>;
   return <form method="get" action="/wallet/statement" className="mb-3 flex flex-wrap items-end gap-3 text-sm" key={org}>
    <input name="org" type="hidden" value={org}/>
    <label className="grid grow gap-1">{data.name} · Month<input required className={field} type="month" name="month" max={month} defaultValue={month}/></label>
    <label className="grid gap-1">Currency<select className={field} name="currency">{data.currencies.map(c=><option key={c}>{c}</option>)}</select></label>
    <button className="rounded-button bg-primary px-4 py-2 font-semibold text-white">Download CSV</button>
   </form>
  }))}
 </Card>
}

import Link from 'next/link';
import {headers} from 'next/headers';
import {Shell,loadShell} from '@/components/shell/Shell';
import {SignInState} from '@/components/states';
import {getViewer} from '@/lib/viewer';
import {configuration,paymentSession,type Db} from '@/lib/merchant-sandbox';
import {TestCheckout} from './TestCheckout';

export const dynamic='force-dynamic';
export const metadata={title:'Payment Settings',robots:{index:false,follow:false}};
export default async function Payments({searchParams}:{searchParams:Promise<{result?:string}>}){
  const {user,orgIds,membership,status}=await loadShell();
  if(!user)return <Shell><SignInState what="Payment Settings"/></Shell>;
  const {result}=await searchParams;
  const c=configuration(process.env);
  const owner=orgIds.length===1&&membership?.data?.member_role==='owner'&&status==='verified';
  const enabled=c && (await headers()).get('host')===new URL(c.origin).host;
  const {supabase}=await getViewer();
  const session=owner&&c&&enabled?await paymentSession(supabase as unknown as Db,orgIds[0],user.id,c).catch(()=>null):null;
  const info=session?.summary();
  const blocked=info?.order?.status==='pending'||info?.order?.status==='review';
  return <Shell><div className="mx-auto max-w-3xl space-y-5 py-3 text-navy">
    <Link className="text-sm font-semibold text-primary" href="/dropship">← Dropshipping Management</Link>
    <div><h1 className="text-2xl font-bold">Payment Settings</h1>
      <p className="mt-2 text-sm text-slate-600">Connect a payment account for your store. Your Octopus purchases and wallet stay separate.</p></div>
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <strong>Live checkout is off.</strong> Customers can browse your catalogue and send enquiries.</div>
    {result==='failed'&&<p role="alert" className="text-sm text-red-800">Airwallex could not complete that request. Check your account and try again.</p>}
    {result==='removed'&&info&&!info.connected&&<p role="status">Connection removed here. Revoke the app in Airwallex to end provider access.</p>}
    <section className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Airwallex <span className="text-sm font-medium text-slate-500">Sandbox</span></h2>
        <span className={'rounded-full px-3 py-1 text-xs font-semibold '+(info?.connected?'bg-emerald-50 text-emerald-800':'bg-slate-100 text-slate-700')}>
          {info?.connected?'Connected · …'+info.account:!info?'Unavailable':info.account?'Reconnect required':'Not connected'}</span>
      </div>
      {!owner?<p>Only the owner of one verified dropshipping company can manage payments.</p>:
      !info?<p className="text-sm">Sandbox onboarding is unavailable here. Check your dropshipping access and the sandbox configuration.</p>:
      <>
        <p className="text-sm">{info.connected?'Airwallex has granted sandbox payment access. This does not enable public checkout.':'Sign in on Airwallex and choose your sandbox business account. Octopus will request permission to create and check test payments.'}</p>
        <div className="flex flex-wrap items-center gap-3">
          <form action="/api/merchant-sandbox/connect" method="post" data-kyc="gateway">
            <button className="rounded-lg bg-blue-900 px-5 py-3 font-semibold text-white">{info.account?'Reconnect Airwallex':'Connect Airwallex'}</button>
          </form>
          {info.account&&!blocked&&<form action="/api/merchant-sandbox/unlink" method="post">
            <button className="p-2 text-sm font-semibold underline">Remove local connection</button></form>}
        </div>
        {blocked&&<p className="text-sm">Resolve the current order before changing accounts.</p>}
      </>}
    </section>
    {info?.connected&&info.pilot&&<TestCheckout order={info.order} remaining={info.remaining} key={info.order?.id+':'+info.order?.status}/>}
    {info?.pilot&&!!info.history.length&&<section className="rounded-2xl border border-line bg-white p-5">
      <h2 className="text-lg font-bold">Previous test orders</h2>
      <ul className="divide-y divide-slate-100">{info.history.map(o=><li key={o.id} className="flex flex-wrap justify-between gap-1 py-3 text-sm">
        <span className="break-all">{o.id}</span><strong>US${(o.cents/100).toFixed(2)} · {o.status}</strong>
      </li>)}</ul>
    </section>}
    <p className="text-sm text-slate-600">Never share a password, API key or card number with Octopus staff. Enter payment details only in Airwallex.</p>
  </div></Shell>;
}

import { currentKyc } from "@/lib/current-kyc";
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Shell } from '@/components/shell/Shell';
import { PageHead } from '@/components/detail';
import { getViewer } from '@/lib/viewer';
import { rpc } from '@/lib/rpc';
import { appUrl } from '@/lib/hosts';

const key = '__Host-shopify-link';
const failed = '/integrations/shopify?failed=1';

async function context() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) redirect('/sign-in?next=/integrations/shopify');
  const raw = (await cookies()).get(key)?.value;
  if (!raw || orgIds.length !== 1) return null;
  let store;
  try { store = JSON.parse(raw); } catch { return null; }
  if (typeof store?.shop !== 'string' || !/^[a-z0-9-]+\.myshopify\.com$/.test(store.shop) ||
      typeof store.receipt !== 'string' || !store.receipt || store.receipt.length > 1024) return null;
  const [org, settings] = await Promise.all([
    supabase.from('organizations').select('id,name,kyc_status,kyc_valid_until,archived_at').eq('id',orgIds[0])
      .returns<{id:string;name:string;kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}[]>(),
    rpc(supabase,'ds_settings_page'),
  ]);
  const team = settings.data as {my_role?:string;dropship_status?:string}|null;
  const company = org.data?.[0];
  if (!company || currentKyc(company) !== 'verified' || team?.dropship_status !== 'on' ||
      !['owner','manager'].includes(team.my_role ?? '')) return null;
  return { supabase, company, shop:String(store.shop), receipt:String(store.receipt) };
}

async function confirm(company: string, shop: string) {
  'use server';
  const ctx = await context();
  if (!ctx || ctx.company.id !== company || ctx.shop !== shop || process.env.VERCEL_ENV !== 'production') redirect(failed);
  const {data:{session}} = await ctx.supabase.auth.getSession();
  if (!session) redirect(failed);
  const response = await fetch(appUrl('hq', '/api/v1/shopify/confirm'), {
    method:'POST', redirect:'error', cache:'no-store',
    headers:{'Content-Type':'application/json', Authorization:'Bearer '+session.access_token},
    body:JSON.stringify({company,shop,receipt:ctx.receipt}),
    signal:AbortSignal.timeout(25000),
  }).catch(()=>null);
  (await cookies()).delete(key);
  if (!response?.ok || (await response.json().catch(()=>null))?.ok !== true) redirect(failed);
  redirect('/integrations');
}

export default async function Connect({searchParams}:{searchParams:Promise<{failed?:string}>}) {
  const ctx = (await searchParams).failed ? null : await context();
  return <Shell><PageHead title="Connect Shopify" />
    <section className="mt-4 space-y-4 rounded-card border border-line bg-white p-5">
      {ctx ? <>
        <p>Connect <strong>{ctx.shop}</strong> to <strong>{ctx.company.name}</strong>?</p>
        <p>You can publish products to this store and receive orders for fulfilment.</p>
        <form data-kyc action={confirm.bind(null,ctx.company.id,ctx.shop)}>
          <button className="rounded-button bg-navy px-4 py-3 font-semibold text-white">Connect this store</button>
        </form>
      </> : <p role="alert">Connection unavailable. Check that you manage one verified company with active dropshipping, then reopen Octopus Dropship in Shopify.</p>}
      <Link className="inline-block underline" href="/integrations">My sales channels</Link>
    </section>
  </Shell>;
}

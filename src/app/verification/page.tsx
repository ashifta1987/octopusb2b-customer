import { redirect } from "next/navigation";
import Link from "next/link";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { verifiedSampleReturn } from "@/lib/sample-route";
import { getViewer } from "@/lib/viewer";
import Centre from "./Centre";

export const dynamic = "force-dynamic";

export default async function Verification({searchParams}:{searchParams:Promise<{org?:string;returnTo?:string}>}) {
  preloadShell();
  const { user, orgIds, supabase } = await getViewer();
  if (!user) redirect("/sign-in?next=/verification");
  const {org:requested, returnTo}=await searchParams;
  const sample=verifiedSampleReturn(returnTo);
  const org=orgIds.length===1 ? orgIds[0] : requested && orgIds.includes(requested) ? requested : null;
  const companies=orgIds.length>1 ? (await supabase.from("organizations").select("id,name")
    .in("id",orgIds).is("archived_at",null).returns<{id:string;name:string}[]>()).data : null;
  return <Shell>
    <main className="mx-auto max-w-4xl space-y-4 p-5 text-sm text-slate-800">
      {sample ? <Link className="inline-flex min-h-12 items-center font-semibold text-blue-700" href={sample} prefetch={false}>
        ← Return to sample checkout
      </Link> : <Link className="text-blue-700" href="/settings">← Settings</Link>}
      <h1 className="text-2xl font-semibold text-[#171c49]">Verification</h1>
      <p>For a registered company or a person buying in their own name. Explore Octopus while we review your details; an Octopus representative checks each submission.</p>
      {companies && <nav className="flex flex-wrap gap-3" aria-label="Select company">
        {companies.map(c=><Link key={c.id} className="rounded border px-3 py-2 text-blue-800 aria-current:bg-blue-50" aria-current={org===c.id ? "page" : undefined} href={"/verification?"+new URLSearchParams({org:c.id,...(sample?{returnTo:sample}:{})})}>{c.name}</Link>)}
      </nav>}
      {org ? <Centre key={org} org={org} user={user.id} email={user.email ?? ""} /> :
        orgIds.length ? <p>{companies?.length ? "Choose an account to view verification." : "Account list unavailable. Reload or contact support."}</p> :
        <Link href="/settings" className="text-blue-700">Set up your account</Link>}
    </main>
  </Shell>;
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
import { getViewer } from "@/lib/viewer";
import Centre from "./Centre";

export const dynamic = "force-dynamic";

export default async function Verification() {
  const { user, orgIds } = await getViewer();
  if (!user) redirect("/sign-in?next=/verification");
  return <Shell>
    <main className="mx-auto max-w-4xl space-y-4 p-5 text-sm text-slate-800">
      <Link className="text-blue-700" href="/settings">← Settings</Link>
      <h1 className="text-2xl font-semibold text-[#171c49]">Business verification</h1>
      <p>Explore Octopus while we review your business. An Octopus representative checks each submission.</p>
      {orgIds.length === 1 ? <Centre org={orgIds[0]} user={user.id} /> :
        orgIds.length ? <Link href="/support/new" className="text-blue-700">Contact support to verify the correct company</Link> :
        <Link href="/settings" className="text-blue-700">Set up your company first</Link>}
    </main>
  </Shell>;
}

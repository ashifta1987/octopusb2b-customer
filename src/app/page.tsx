import { Shell } from "@/components/shell/Shell";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const supabase = await createClient();

  const [{ count: products }, { count: turnkey }, { data: user }] =
    await Promise.all([
      supabase.from("products").select("id", { count: "exact", head: true }),
      supabase.from("turnkey_projects").select("project_id", { count: "exact", head: true }),
      supabase.auth.getUser(),
    ]);

  const signedIn = Boolean(user?.user);

  return (
    <Shell>
      <h1 className="mb-1 text-[19px] leading-7 font-bold text-heading">Dashboard</h1>
      <p className="mb-6 text-[13px] text-[#6B7280]">
        {signedIn
          ? "Live data from the Octopus B2B platform."
          : "You are browsing signed out. Sign in to request quotes and see dropship stock."}
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Sourcing catalogue"
          value={products ?? 0}
          note="Made to order · MOQ and terms per factory"
          href="/catalogue"
        />
        <Card
          title="Turnkey catalogue"
          value={turnkey ?? 0}
          note="Whole businesses · priced on enquiry"
          href="/turnkey"
        />
        <Card
          title="Dropship catalogue"
          value="—"
          note="Our own stock · from 1 pc · ex-warehouse"
          href="/dropship-catalogue"
        />
      </div>

      {!signedIn && (
        <div className="mt-6 rounded-card border border-line bg-white p-5">
          <p className="mb-3 text-[13px] text-[#374151]">
            Anyone can sign up with a personal email — a company is not required.
            You can browse the sourcing and turnkey catalogues signed out; the dropship catalogue needs a sign-in.
          </p>
          <Link
            href="/sign-in"
            className="inline-block rounded-button bg-primary px-4 py-2 text-[13px] font-semibold text-white hover:bg-primary-hover"
          >
            Sign in
          </Link>
        </div>
      )}
    </Shell>
  );
}

function Card({
  title,
  value,
  note,
  href,
}: {
  title: string;
  value: number | string;
  note: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="block rounded-card border border-line bg-white p-5 hover:border-primary"
    >
      <div className="text-[12px] font-semibold tracking-wide text-[#6B7280]">
        {title.toUpperCase()}
      </div>
      <div className="mt-1 text-[30px] font-bold leading-none text-heading">{value}</div>
      <div className="mt-2 text-[12px] text-[#6B7280]">{note}</div>
    </Link>
  );
}

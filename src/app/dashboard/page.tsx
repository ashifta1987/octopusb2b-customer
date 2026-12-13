import { Shell } from "@/components/shell/Shell";
import { getHomeCounts } from "@/lib/public-data";
import { getUser } from "@/lib/viewer";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  // getUser() is the memoised one, so this shares the single auth call the
  // shell already makes for this request instead of adding a second.
  const [{ products, turnkey }, user] = await Promise.all([getHomeCounts(), getUser()]);

  const signedIn = Boolean(user);

  return (
    <Shell>
      <h1 className="mb-1 text-[19px] leading-7 font-bold text-heading">Dashboard</h1>
      <p className="mb-6 text-[13px] text-[#6B7280]">
        {signedIn
          ? "Live data from the Octopus B2B platform."
          : "Browse sourcing and turnkey products. Sign in for quotes and dropship stock."}
      </p>

      <Link href="/octo" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy px-5 py-4 text-white hover:bg-navy-active">
        <span>
          <strong className="block">How can we help?</strong>
          <span className="text-sm text-blue-100">Get help with sourcing, quotes, orders and shipping.</span>
        </span>
        <span className="rounded-button bg-primary px-5 py-3 text-sm font-bold">Ask Octo →</span>
      </Link>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Sourcing catalogue"
          value={products ?? 0}
          note="Made to order · MOQ and terms per factory"
          href="/products"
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

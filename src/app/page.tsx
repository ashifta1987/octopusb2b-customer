import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { getHomeCounts } from "@/lib/public-data";
import { getBuyerSnapshot, getDropshipCount } from "@/lib/counts";
import Link from "next/link";

export const dynamic = "force-dynamic";

/**
 * Dashboard.
 *
 * The audit of 9 Dec found the main panel was three catalogue counts, one of
 * them a hard-coded dash, with nothing to act on. It now leads with the
 * buyer's next step — review a quote, answer a request, pay what is due,
 * track a shipment — and every figure comes from the same org-scoped read as
 * the list it links to. The catalogue sizes stay, below, where they belong.
 */
export default async function Dashboard() {
  const [{ products, turnkey }, snap, dropship] = await Promise.all([
    getHomeCounts(),
    getBuyerSnapshot(),
    getDropshipCount(),
  ]);

  const next = [
    {
      show: Boolean(snap.quotes),
      label: `Review ${snap.quotes} quote${snap.quotes === 1 ? "" : "s"}`,
      note: "Waiting on you. A quote that lapses goes back for re-pricing.",
      href: "/quotes?tab=awaiting",
    },
    {
      show: Boolean(snap.requests),
      label: `Pick up ${snap.requests} request${snap.requests === 1 ? "" : "s"}`,
      note: "Waiting on you.",
      href: "/requests?need=1",
    },
    {
      show: Boolean(snap.awaitingPayment),
      label: `${snap.awaitingPayment} order${snap.awaitingPayment === 1 ? "" : "s"} awaiting payment`,
      note: "See what is due and how payment is confirmed.",
      href: "/orders?tab=awaiting_payment",
    },
    {
      show: Boolean(snap.inTransit),
      label: `Track ${snap.inTransit} order${snap.inTransit === 1 ? "" : "s"} in transit`,
      note: "On the water or in the air now.",
      href: "/orders?tab=in_transit",
    },
  ].filter((a) => a.show);

  return (
    <Shell>
      <h1 className="mb-1 text-[19px] leading-7 font-bold text-heading">Dashboard</h1>
      <p className="mb-5 text-[13px] text-[#6B7280]">
        {snap.signedIn
          ? "Live data from the Octopus B2B platform."
          : "You are browsing signed out. Sign in to request quotes and see dropship stock."}
      </p>

      {snap.hasAccount && (
        <section className="mb-6 rounded-card border border-line bg-white p-5">
          <h2 className="text-[14px] font-[650] text-heading">What needs you</h2>
          {next.length > 0 ? (
            <ul className="mt-3 divide-y divide-line">
              {next.map((a) => (
                <li key={a.href} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0 grow">
                    <Link href={a.href} className="text-[13px] font-semibold text-primary">
                      {a.label}
                    </Link>
                    <div className="text-[12px] text-[#6B7280]">{a.note}</div>
                  </div>
                  <ButtonLink href={a.href}>Open</ButtonLink>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-[#6B7280]">
              Nothing is waiting on you. Ask for a quote on any catalogue product, or describe
              something we do not list.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <ButtonLink href="/rfq" primary>
              Request a quote
            </ButtonLink>
            <ButtonLink href="/orders">Track an order</ButtonLink>
            <ButtonLink href="/invoices">See what is due</ButtonLink>
          </div>
        </section>
      )}

      <h2 className="mb-2 text-[14px] font-[650] text-heading">Browse the catalogues</h2>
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
          value={dropship ?? "—"}
          note={
            dropship != null
              ? "Our own stock · from 1 pc · ex-warehouse"
              : snap.signedIn
                ? "Open your account to see stock and prices"
                : "Sign in to see stock and prices"
          }
          href="/dropship-catalogue"
        />
      </div>

      {!snap.signedIn && (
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
      <div className="mt-1 text-[30px] font-bold leading-none text-heading">
        {typeof value === "number" ? value.toLocaleString() : value}
      </div>
      <div className="mt-2 text-[12px] text-[#6B7280]">{note}</div>
    </Link>
  );
}

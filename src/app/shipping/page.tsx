import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Card, Intro, PageHead } from "@/components/detail";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

export const dynamic = "force-dynamic";

/**
 * The Incoterms explained here are the ones that actually appear on Octopus
 * products, counted from the catalogue rather than listed from a textbook. No
 * duty rates or country rules are stated: those change per country and per HS
 * code, and getting them wrong on a customer-facing page is worse than not
 * answering. Anything specific goes to the team.
 */
const TERMS = [
  {
    code: "EXW",
    name: "Ex Works",
    who: "You",
    body: "The price covers the goods at the factory door. Everything after that — export clearance, the trucking to the port, the freight, import duty and the final delivery — is arranged and paid separately. Octopus can quote and run all of it for you; it is simply not inside the product price.",
  },
  {
    code: "FOB",
    name: "Free On Board",
    who: "The factory, to the ship",
    body: "The price covers the goods, export clearance and getting them loaded onto the vessel at a named Chinese port. Freight from there, import duty and delivery at your end are separate.",
  },
  {
    code: "DDP",
    name: "Delivered Duty Paid",
    who: "Octopus and the shipping partner",
    body: "Used on dropship parcels and some small shipments. Duty is paid by the shipping partner, inside the shipping price you were quoted — so there is no customs bill at the door for your buyer.",
  },
];

export default async function ShippingGuide() {
  preloadShell();
  const supabase = await createClient();
  // Counted live, so the page cannot drift from the catalogue.
  const {data:counts} = await (supabase as unknown as {
    rpc(name:"customer_shipping_counts_v1"):PromiseLike<{data:{exw:number;fob:number}|null}>
  }).rpc("customer_shipping_counts_v1");

  return (
    <Shell>
      <PageHead title="Shipping and duties" actions={<ButtonLink href="/shipments">My shipments</ButtonLink>} />
      <Intro>
        Which costs sit inside a price and which are still to come is decided by the Incoterm, and on Octopus the
        Incoterm is set by the factory that quoted you — there is no platform-wide default. It is shown on every
        product and on every quote.
      </Intro>

      <div className="mt-4 flex max-w-[900px] flex-col gap-4">
        <Card title="Ship from the warehouse">
          <p className="text-sm">Request shipping for goods already in storage or arriving soon. We check the destination, route and fees with you before booking. The live calculator covers individual air parcels only.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ButtonLink href="/warehouse/shipment" primary>Request shipment</ButtonLink>
            <ButtonLink href="/shipments#shipping-calculator">Check air parcel rates</ButtonLink>
            <ButtonLink href="/requests?path=shipment">Shipment requests</ButtonLink>
          </div>
        </Card>
        <Card title="What the catalogue uses today">
          <p className="text-[13px] text-[#374151]">
            Of the sourcing products live right now, <strong>{counts?.exw ?? "—"}</strong> are quoted EXW and{" "}
            <strong>{counts?.fob ?? "—"}</strong> FOB. Two products from two factories can differ, so always read the
            Incoterm on the product rather than assuming.
          </p>
        </Card>

        {TERMS.map((t) => (
          <Card key={t.code} title={`${t.code} — ${t.name}`} aside={`Freight arranged by: ${t.who}`}>
            <p className="text-[13px] text-[#374151]">{t.body}</p>
          </Card>
        ))}

        <Card title="Duty and tax">
          <p className="text-[13px] text-[#374151]">
            Except on DDP routes, import duty and local tax are paid by the importer — you — and are not included in
            an EXW or FOB price. What you pay depends on the destination country and the HS code of the goods, and
            both change, so Octopus does not publish rates here.
          </p>
          <p className="mt-2 text-[13px] text-[#6B7280]">
            The HS code is on the product page. For a landed-cost estimate to a specific country, ask on the quote
            and the team will work it out with the actual weights, volumes and route.
          </p>
          <div className="mt-3 flex gap-2">
            <ButtonLink href="/rfq" primary>
              Ask on a quote
            </ButtonLink>
            <ButtonLink href="/support/new">Ask the team</ButtonLink>
          </div>
        </Card>

        <Card title="Who you are buying from">
          <p className="text-[13px] text-[#374151]">
            Octopus buys from the factory and sells to you, so the invoice, the payment and any claim run through
            Octopus rather than the factory. The full wording is in the{" "}
            <Link href="/terms" className="font-semibold text-primary">
              terms
            </Link>
            .
          </p>
        </Card>
      </div>
    </Shell>
  );
}

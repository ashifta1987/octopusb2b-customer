import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Card, Intro, PageHead, TwoCol } from "@/components/detail";
import Link from "next/link";

/**
 * Help — static answers. Every answer restates a rule from BRIEF.md §6; the
 * design board's response-time promises ("24 working hours", "4 working hours")
 * were left out because nothing in the data backs them.
 */
const FAQ: { id: string; q: string; a: React.ReactNode }[] = [
  {
    id: "prices",
    q: "Why is the price a starting price?",
    a: "Catalogue prices are a starting tier, never a checkout price. Nothing is bought at a listed price: every path is a request, and the binding price is the one in your written quote.",
  },
  {
    id: "moq",
    q: "What if I need fewer than the MOQ?",
    a: "Each factory sets its own minimum. Below it, join or request an MOQ pool and share a run with other buyers, or use dropshipping, where the minimum is 1 pc because Octopus holds the stock in Foshan.",
  },
  {
    id: "incoterm",
    q: "Which Incoterm applies?",
    a: "There is no platform Incoterm. Each factory quotes its own — EXW or FOB today — and it is shown on every product. Turnkey projects draw from several suppliers, so terms are per supplier.",
  },
  {
    id: "duties",
    q: "How are duties handled under DDP?",
    a: "Under DDP the duty and import tax are paid by our shipping partner and sit inside the shipping price. Under EXW, FOB or CIF they are yours at import.",
  },
  {
    id: "wallet",
    q: "Can I withdraw my wallet balance?",
    a: "No. The wallet is prepaid credit you top up and spend on orders, samples, pool commitments and warehouse charges. Unspent credit can be refunded to the account it came from, never paid out as cash. It is not an escrow account.",
  },
  {
    id: "payment",
    q: "How does payment work?",
    a: "30% advance locks the production slot; 70% is due before shipment, after QC passes, and the bill of lading is released once the balance clears.",
  },
  {
    id: "seller",
    q: "Who am I buying from?",
    a: "Octopus, as principal. We buy from the factory and sell to you, so your invoice, payment and any claim run through Octopus. The contract is under Hong Kong law, with HKIAC arbitration.",
  },
  {
    id: "cancel",
    q: "Can I cancel an order?",
    a: "Until the factory starts. Once production has begun the cancel option disappears from the order.",
  },
  {
    id: "company",
    q: "Do I need a company?",
    a: "No. Signing in with Google, or with an email link, is enough to use everything — browsing, RFQs, quotes, the wallet, dropship, the warehouse and the rest. Your account is simply named after you until you give it a company name. The registered name, country and tax number are asked for before your first order, because they go on the invoice and the customs paperwork; you can fill them in at any time under Settings.",
  },
  {
    id: "lead",
    q: "Are lead times guaranteed?",
    a: "No. A lead time is an estimate — “about 55 days” — not a promise, and on turnkey projects it varies by supplier.",
  },
];

export default function HelpPage() {
  return (
    <Shell>
      <PageHead title="Help" actions={<ButtonLink href="/support/new">Contact support</ButtonLink>} />
      <Intro>The questions buyers ask most. If the answer is not here, open a ticket and a person replies.</Intro>
      <TwoCol
        aside={
          <>
            <Card title="Guides">
              <ul className="space-y-1.5 text-[13px]">
                {[
                  ["Terms and conditions", "/terms"],
                  ["MOQ pools", "/pools"],
                  ["Make My Brand", "/brand"],
                  ["My stock (3PL)", "/warehouse"],
                  ["Dropshipping from Foshan", "/dropship-catalogue"],
                  ["Turnkey projects", "/turnkey"],
                  ["Visit China", "/visit-china"],
                ].map(([l, h]) => (
                  <li key={h}>
                    <Link href={h} className="text-primary">
                      {l}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Still stuck?">
              <p className="text-[12px] text-[#6B7280]">A ticket reaches a person on the Octopus team.</p>
              <div className="mt-2 flex gap-2">
                <ButtonLink href="/support/new" primary>
                  Open a ticket
                </ButtonLink>
              </div>
            </Card>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {FAQ.map((f) => (
            <section key={f.id} id={f.id} className="scroll-mt-4 rounded-card border border-line bg-white p-4">
              <h2 className="text-[14px] font-[650] text-heading">{f.q}</h2>
              <p className="mt-1 text-[13px] leading-5 text-[#374151]">{f.a}</p>
            </section>
          ))}
        </div>
      </TwoCol>
    </Shell>
  );
}

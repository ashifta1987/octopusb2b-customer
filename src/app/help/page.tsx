import { WALLET_USAGE } from "@/lib/topup";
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
    q: "How do I confirm the price?",
    a: "For bulk orders, catalogue prices are starting estimates. Your written quote confirms the price. For samples, review the total at checkout.",
  },
  {
    id: "moq",
    q: "Can I order less than the factory minimum?",
    a: "The minimum order quantity (MOQ) is the smallest order a factory accepts. Share an order with other buyers or choose an eligible dropshipping product to buy one unit at a time.",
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
    a: WALLET_USAGE,
  },
  {
    id: "payment",
    q: "How does payment work?",
    a: "Check the deposit and balance on your quote. Payment instructions are available from your order page.",
  },
  {
    id: "seller",
    q: "Who am I buying from?",
    a: "Octopus, as principal. We buy from the factory and sell to you, so your invoice, payment and any claim run through Octopus. The contract is under Hong Kong law, with HKIAC arbitration.",
  },
  {
    id: "cancel",
    q: "Can I cancel an order?",
    a: "You can ask from the order page until the goods are delivered. The factory may already have bought materials or started production, so we check with them and tell you what is possible and what it costs. Nothing is cancelled until we confirm it.",
  },
  {
    id: "company",
    q: "Do I need a company?",
    a: "You can browse without a company. Some actions require business verification. Add your registered name, country and tax number in Settings before your first order. We use them for invoices and customs paperwork.",
  },
  {
    id: "lead",
    q: "Are production times guaranteed?",
    a: "No. Production times are estimates and can vary by supplier, even within one project.",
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
                  ["Group buying", "/pools"],
                  ["Build your brand", "/brand"],
                  ["Warehouse stock", "/warehouse"],
                  ["Dropshipping from Foshan", "/dropshipping"],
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

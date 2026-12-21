import Link from "next/link";
import { cache } from "react";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";

const labels = { rfq: "Sourcing RFQs", turnkey: "Turnkey enquiries", pools: "Group buying pools", samples: "Sample fee waivers (pieces)" };
type Feature = keyof typeof labels;
type Plan = Record<Feature, number> & { code: string; monthly: number; annual: number };
type Membership = { enabled: true; plan: Plan; plans: Plan[]; used: Partial<Record<Feature, number>>; renewal: string; ends: string };
const features = Object.keys(labels) as Feature[];

const membership = cache(async () => {
  const { supabase, user } = await getViewer();
  if (!user) return null;
  const rpc = supabase.rpc.bind(supabase) as unknown as (name: string) => PromiseLike<{ data: Membership | { enabled: false } | null; error: unknown }>;
  const { data, error } = await rpc("my_website_membership");
  if (error || !data?.enabled) return null;
  return data;
});

export async function blockedByMembership(feature: Feature) {
  const m = await membership();
  return !!m && (m.used[feature] ?? 0) >= m.plan[feature];
}

export function MembershipNotice({ feature }: { feature: Feature }) {
  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-slate-900">
      <h2 className="text-lg font-bold">{labels[feature]}</h2>
      <p className="my-3">
        {feature === "pools" ? "Joining requires Professional or Enterprise membership and an available pool join." :
          "You need a paid website plan with a request remaining this month."}
      </p>
      <Link href="/plan" className="font-bold underline">View membership and usage</Link>
    </section>
  );
}

export async function WebsiteMembership() {
  const m = await membership();
  if (!m) return null;
  const date = (s: string) => new Date(s).toLocaleDateString("en-GB", { timeZone: "UTC", dateStyle: "medium" });
  const expired = Date.parse(m.ends) <= Date.now();
  return (
    <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
      <h2 className="text-lg font-bold capitalize">Website membership · {m.plan.code}</h2>
      <p className="mt-1">{expired ? "Access has returned to Free." : "Current term ends " + date(m.ends) + "."} Allowances reset monthly. Unused allowances expire.</p>
      <div className="my-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {features.map(k => {
          const limit = m.plan[k], used = m.used[k] ?? 0;
          return <div key={k} className="rounded-lg bg-slate-50 p-3">
            <span>{labels[k]}</span>
            <p className="mt-1 font-bold">{limit ? Math.max(0, limit - used) + " of " + limit + " left" : "Not included"}</p>
          </div>;
        })}
      </div>
      <p>Waivers cover only the sample surcharge. Products, delivery and applicable taxes remain payable. Project services are quoted separately.</p>
      <h3 className="my-3 font-bold">Compare website plans</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {m.plans.map(p => <article key={p.code} className={"rounded-lg border p-3 " + (p.code === m.plan.code ? "border-blue-600 bg-blue-50" : "border-slate-200")}>
          <h4 className="font-bold capitalize">{p.code}{p.code === m.plan.code ? " · Current" : ""}</h4>
          <p className="my-2 font-semibold">{money(p.monthly, "USD")}/mo · {money(p.annual, "USD")}/yr</p>
          {features.map(k => <div key={k} className="flex justify-between gap-2 py-1"><span>{labels[k]}</span><b>{p[k]}</b></div>)}
        </article>)}
      </div>
      <Link href="/support/new" className="mt-4 inline-block font-bold underline">Ask about changing your membership</Link>
    </section>
  );
}

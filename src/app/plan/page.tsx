import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, Facts, Intro, KV, PageHead, TwoCol, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise, money } from "@/lib/status";
import {
  SAAS_PLAN_COLUMNS,
  SAAS_SUBSCRIPTION_COLUMNS,
  type SaasPlan,
  type SaasSubscription,
} from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function PlanPage() {
  preloadShell();
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <PageHead title="Plan" actions={<ButtonLink href="/invoices">Invoices</ButtonLink>} />
      <Intro>
        A plan covers the dropship and warehouse services you use month to month. Sourcing, quote requests, group buying, samples,
        branding and visits to China are never on a plan — those are quoted per job.
      </Intro>
      {!user ? (
        <SignInState what="your plan" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Plan" />
      ) : (
        <Body supabase={supabase} />
      )}
    </Shell>
  );
}

async function Body({ supabase }: { supabase: Awaited<ReturnType<typeof getViewer>>["supabase"] }) {
  // saas_plans is a public catalogue; saas_subscriptions is org-scoped by RLS.
  const [plans, subs] = await Promise.all([
    supabase
      .from("saas_plans")
      .select(SAAS_PLAN_COLUMNS)
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .returns<SaasPlan[]>(),
    supabase
      .from("saas_subscriptions")
      .select(SAAS_SUBSCRIPTION_COLUMNS)
      .order("created_at", { ascending: false })
      .returns<SaasSubscription[]>(),
  ]);

  if (subs.error) {
    console.error("[plan] subscriptions failed:", subs.error.message);
    return <LoadFailed what="Your plan" />;
  }
  if (plans.error) console.error("[plan] plans failed:", plans.error.message);

  const planByCode = new Map((plans.data ?? []).map((p) => [p.code, p]));
  const live = (subs.data ?? []).find((s) => !s.cancelled_at) ?? null;
  const current = live ? planByCode.get(live.plan_code) : undefined;

  return (
    <TwoCol
      aside={
        <>
          <Card title="Billing">
            <KV
              rows={[
                ["Billed from", live ? humanise(live.payment_option ?? "wallet") : "—"],
                ["Renews", live ? (formatDate(live.current_period_end) ?? "—") : "—"],
                ["Amount", current ? money(current.price_cents, current.currency) : "—"],
              ]}
            />
            <p className="mt-3 text-[12px] text-[#6B7280]">
              Where a plan is billed from is shown above, taken from the subscription itself.
            </p>
            <div className="mt-3">
              <ButtonLink href="/wallet">Open wallet</ButtonLink>
            </div>
          </Card>
          <Card title="Changing plan">
            <p className="text-[13px] text-[#6B7280]">
              Switching plans is arranged with the team. Pausing or cancelling starts here and the team confirms the
              date with you.
            </p>
            <div className="mt-3">
              <ButtonLink href="/plan/cancel">Pause or cancel</ButtonLink>
            </div>
          </Card>
        </>
      }
    >
      <Card
        title="Your plan"
        aside={live ? <Chip tone={live.suspended_at ? "amber" : "green"}>{humanise(live.status)}</Chip> : undefined}
      >
        {!live ? (
          <p className="text-[13px] text-[#6B7280]">
            No plan is attached to your company. You can browse the catalogues, send requests, join group orders and use
            your wallet without one — a plan only applies to the dropship and warehouse services.
          </p>
        ) : (
          <Facts
            cols={4}
            rows={[
              { label: "Plan", value: current?.name ?? live.plan_code },
              { label: "Service", value: current ? humanise(current.service) : null },
              { label: "Price", value: current ? money(current.price_cents, current.currency) : null },
              { label: "Interval", value: current ? humanise(current.billing_interval) : null },
              { label: "Period started", value: formatDate(live.current_period_start) },
              { label: "Period ends", value: formatDate(live.current_period_end) },
            ]}
          />
        )}
        {live?.cancel_at_period_end && (
          <p className="mt-3 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#854D0E]">
            This plan is set to stop at the end of the current period.
          </p>
        )}
      </Card>

      <Card title="Plans available">
        {(plans.data ?? []).length === 0 ? (
          <EmptyState
            title="No plans are published yet."
            body="Nothing you use today depends on a plan."
            action={{ label: "Ask about plans", href: "/support" }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(plans.data ?? []).map((p) => {
              const on = live?.plan_code === p.code;
              return (
                <section
                  key={p.code}
                  className={`rounded-card border bg-white p-4 ${on ? "border-primary" : "border-line"}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-[14px] font-[650] text-heading">{p.name}</h3>
                    {on && <Chip tone="blue">Current</Chip>}
                  </div>
                  <div className="mt-1 text-[19px] font-bold text-heading tabular-nums">
                    {p.price_cents === 0 ? "Free" : money(p.price_cents, p.currency)}
                    {p.price_cents > 0 && (
                      <span className="text-[12px] font-normal text-[#6B7280]"> / {humanise(p.billing_interval)}</span>
                    )}
                  </div>
                  {p.description && <p className="mt-2 text-[12px] text-[#6B7280]">{p.description}</p>}
                  <p className="mt-2 text-[11px] text-[#6B7280]">{humanise(p.service)}</p>
                </section>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Plan charges">
        <p className="text-[13px] text-[#6B7280]">
          Billing documents and their PDFs live under{" "}
          <Link href="/invoices" className="font-semibold text-primary">
            Invoices
          </Link>
          .
        </p>
      </Card>
    </TwoCol>
  );
}

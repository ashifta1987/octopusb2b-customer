import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, EmptyState } from "@/components/catalogue/parts";
import { Card, Intro, PageHead, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise, money } from "@/lib/status";
import { retentionText } from "@/lib/passports";
import { SERVICE_COLUMNS, TRIP_COLUMNS, type Service, type Trip, tripLabel, tripTone } from "@/lib/trips";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function VisitChinaPage() {
  preloadShell();
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="Visit China"
      actions={
        <ButtonLink href="/visit-china/new" primary>
          Request a visit
        </ButtonLink>
      }
    />
  );
  const gate = gateState(user, orgIds, "Visit China", "Factory visits");
  if (gate) return <Shell>{head}<Intro>Come and see the factories yourself, with a guide and interpreter.</Intro>{gate}</Shell>;

  // tk_trips is read directly (RLS-scoped; no customer list function).
  const [trips, services, retention] = await Promise.all([
    supabase.from("tk_trips").select(TRIP_COLUMNS).order("created_at", { ascending: false }).returns<Trip[]>(),
    supabase.from("tk_services").select(SERVICE_COLUMNS).eq("active", true).order("sort", { ascending: true }).returns<Service[]>(),
    retentionText(supabase),
  ]);
  if (trips.error) console.error("[visit-china] tk_trips failed:", trips.error.message);
  if (services.error) console.error("[visit-china] tk_services failed:", services.error.message);

  // Formatted here, not through tk_trip_label(): see tripLabel() in lib/trips.
  const labels = new Map<string, string>((trips.data ?? []).map((t) => [t.id, tripLabel(t)]));

  // Published rates, read from tk_services. Shown as "from"; the fee for a
  // trip comes from tk_trip_estimate and is confirmed per project by staff.
  const visit = (services.data ?? []).find((s) => s.code === "visit_china");
  const rates = visit ? (services.data ?? []).filter((s) => s.group_code === visit.group_code) : [];

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="What it costs">
              {rates.length === 0 ? (
                <p className="text-[12px] text-[#6B7280]">Rates are shown with your estimate when you request a visit.</p>
              ) : (
                <ul className="space-y-2">
                  {rates.map((s) => (
                    <li key={s.code} className="flex justify-between gap-3 text-[13px]">
                      <span>
                        <span className="font-semibold text-heading">{s.name}</span>
                        {s.rule_text && <span className="block text-[11px] text-[#6B7280]">{s.rule_text}</span>}
                      </span>
                      <span className="whitespace-nowrap text-right tabular-nums text-heading">
                        {s.from_cents === 0 ? "Free" : `${s.approx ? "from " : ""}${money(s.from_cents, s.currency)}`}
                        <span className="block text-[11px] text-[#6B7280]">{s.unit}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[12px] text-[#6B7280]">
                Published rates. The fee for your trip can differ by project; it is confirmed in writing before anything
                is charged. Flights and hotel are yours to book.
              </p>
            </Card>
            <Card title="Passports">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                We need a passport copy per traveller for the factory gate and the visa letter. {retention}
              </p>
            </Card>
          </>
        }
      >
        <Card title="Come and see the factories yourself">
          <p className="text-[13px] leading-5 text-[#374151]">
            We meet you at the airport, take you to the factories that matter for your project, interpret the meetings and
            write up what was agreed. You see the lines running, the samples and the people before you commit money.
          </p>
          <div className="mt-3 flex gap-2">
            <ButtonLink href="/visit-china/new" primary>
              Request a visit
            </ButtonLink>
            <ButtonLink href="/turnkey-projects">Your turnkey projects</ButtonLink>
          </div>
        </Card>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Your trips</h2>
          {trips.error ? <LoadFailed what="Your trips" /> : (trips.data ?? []).length === 0 ? (
            <EmptyState title="No visits yet." body="Request a visit and we confirm dates and the fee in writing." />
          ) : (
            <div className="rounded-card border border-line bg-white">
              {(trips.data ?? []).map((t) => (
                <Link
                  key={t.id}
                  href={`/visit-china/${t.id}`}
                  className="flex items-center gap-4 border-b border-[#EEF0F4] p-4 last:border-0 hover:bg-[#FAFBFD]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-heading">{labels.get(t.id) ?? `Trip ${t.seq}`}</div>
                    <div className="text-[12px] text-[#6B7280]">
                      {formatDate(t.start_on)} – {formatDate(t.end_on)} · {t.days} day{t.days === 1 ? "" : "s"} · {t.travellers}{" "}
                      traveller{t.travellers === 1 ? "" : "s"}
                    </div>
                  </div>
                  <Chip tone={tripTone(t.status)}>{humanise(t.status)}</Chip>
                </Link>
              ))}
            </div>
          )}
        </section>
      </TwoCol>
    </Shell>
  );
}

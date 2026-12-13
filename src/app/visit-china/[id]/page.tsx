import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, Muted, PageHead, PlainText, TwoCol, formatDate } from "@/components/detail";
import { ActionForm } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise, money } from "@/lib/status";
import { retentionText } from "@/lib/passports";
import { TRAVELLER_COLUMNS, TRIP_COLUMNS, TRIP_FEE_COLUMNS, tripLabel, tripTone, type Traveller, type Trip, type TripFee } from "@/lib/trips";
import { notFound } from "next/navigation";
import { deletePassport } from "./actions";
import { PassportUpload, PassportView } from "./client";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Visit China", href: "/visit-china" }, { label: "Trip" }];
  const gate = gateState(user, orgIds, "this trip", "Factory visits");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Trip" />
        {gate}
      </Shell>
    );
  if (!UUID.test(id)) notFound();

  // tk_trips is RLS-scoped: another organisation's trip id returns no row → 404.
  const { data: trip, error } = await supabase.from("tk_trips").select(TRIP_COLUMNS).eq("id", id).maybeSingle().returns<Trip | null>();
  if (error) {
    console.error("[trip] tk_trips failed:", error.message);
    return <Shell><Breadcrumb items={crumbs} /><PageHead title="Trip" /><LoadFailed what="This trip" /></Shell>;
  }
  if (!trip) notFound();

  const label = tripLabel(trip); // formatted here, not via tk_trip_label()
  const [travellers, fees, canUpload, project, retention] = await Promise.all([
    // file_path is never selected — see src/lib/trips.ts.
    supabase.from("tk_trip_travellers").select(TRAVELLER_COLUMNS).eq("trip_id", trip.id).order("position", { ascending: true }).returns<Traveller[]>(),
    supabase.from("tk_trip_fees").select(TRIP_FEE_COLUMNS).eq("trip_id", trip.id).order("version", { ascending: false }).returns<TripFee[]>(),
    rpc(supabase, "tk_passport_can_upload", { p_project: trip.project_id, p_trip: trip.id }),
    supabase.from("tk_client_projects").select("id, code, title").eq("id", trip.project_id).maybeSingle()
      .returns<{ id: string; code: string; title: string } | null>(),
    retentionText(supabase),
  ]);
  if (travellers.error) console.error("[trip] tk_trip_travellers failed:", travellers.error.message);
  if (fees.error) console.error("[trip] tk_trip_fees failed:", fees.error.message);

  const title = label || `Trip ${trip.seq}`;
  const agreed = (fees.data ?? []).find((f) => f.status === "active");
  const pending = (fees.data ?? []).find((f) => f.status === "pending_approval");
  const extra = Math.max(0, trip.travellers - trip.included_travellers);
  const slots = Array.from({ length: trip.travellers }, (_, i) => (travellers.data ?? []).find((t) => t.position === i + 1) ?? null);

  // Breakdown from the trip's own stored prices (set when the trip was priced),
  // never from literals in this file.
  const breakdown: [string, number][] = [
    [`Visit, ${trip.days} day${trip.days === 1 ? "" : "s"}`, trip.days * trip.day_cents],
    ...(extra > 0 ? ([[`${extra} extra traveller${extra === 1 ? "" : "s"}`, extra * trip.days * trip.extra_traveller_day_cents]] as [string, number][]) : []),
    ...(trip.visa_letters > 0 ? ([[`${trip.visa_letters} visa letter${trip.visa_letters === 1 ? "" : "s"}`, trip.visa_letters * trip.visa_letter_cents]] as [string, number][]) : []),
    ...(trip.car_days > 0 ? ([[`Car and driver, ${trip.car_days} day${trip.car_days === 1 ? "" : "s"}`, trip.car_days * trip.car_day_cents]] as [string, number][]) : []),
    ...(trip.airport_pickups > 0 ? ([[`${trip.airport_pickups} airport pick-up${trip.airport_pickups === 1 ? "" : "s"}`, trip.airport_pickups * trip.airport_pickup_cents]] as [string, number][]) : []),
    ...(trip.hotel_help ? ([["Hotel help", trip.hotel_help_cents]] as [string, number][]) : []),
  ];

  return (
    <Shell>
      <Breadcrumb items={[{ label: "Visit China", href: "/visit-china" }, { label: title }]} />
      <PageHead title={title} chips={<Chip tone={tripTone(trip.status)}>{humanise(trip.status)}</Chip>} actions={<ButtonLink href="/visit-china">All trips</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="Trip">
              <KV
                rows={[
                  ["Status", humanise(trip.status)],
                  ["Dates", `${formatDate(trip.start_on)} – ${formatDate(trip.end_on)}`],
                  ["Days", String(trip.days)],
                  ["Travellers", String(trip.travellers)],
                  ["Project", project.data ? `${project.data.code} · ${project.data.title}` : "—"],
                ]}
              />
            </Card>
            <Card title="Fee">
              {fees.error ? <LoadFailed what="Trip fees" /> : <>
              <KV rows={breakdown.map(([k, v]) => [k, v === 0 ? "Free" : money(v, "USD")])} />
              <div className="mt-2 border-t border-line pt-2">
                <KV
                  rows={[
                    [
                      agreed ? "Agreed fee" : "List price",
                      agreed ? money(agreed.amount_cents, agreed.currency) : money(trip.list_cents, "USD"),
                    ],
                  ]}
                />
              </div>
              {pending && (
                <p className="mt-2 text-[12px] text-[#854D0E]">
                  A fee of {money(pending.amount_cents, pending.currency)} has been proposed for this trip and is waiting
                  for approval.
                </p>
              )}
              </>}
              <p className="mt-2 text-[12px] text-[#6B7280]">Flights and hotel are booked by you.</p>
            </Card>
          </>
        }
      >
        <Card title="Itinerary">
          {trip.status === "requested" && <p className="mb-3 rounded-control bg-blue-50 p-3 text-sm text-heading">Request received. Wait for the trip desk to confirm dates and fees before booking travel.</p>}
          {trip.itinerary ? (
            <PlainText text={trip.itinerary} />
          ) : (
            <Muted>The itinerary appears here, day by day, once the trip desk confirms your dates.</Muted>
          )}
          <div className="mt-3">
            <ButtonLink href={`/support/new?trip=${trip.id}`}>Ask for a change</ButtonLink>
          </div>
        </Card>

        <Card title="Travellers and passports">
          {travellers.error || canUpload.error ? <LoadFailed what="Traveller details" /> : <ul className="divide-y divide-[#EEF0F4]">
            {slots.map((t, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1 text-[13px]">
                  <div className="font-semibold text-heading">{t?.full_name ?? `Traveller ${i + 1} — not yet named`}</div>
                  <div className="text-[11px] text-[#6B7280]">{t ? `Passport received ${formatDate(t.created_at)}` : "Passport needed"}</div>
                </div>
                {t ? (
                  <>
                    <PassportView travellerId={t.id} />
                    <ActionForm action={deletePassport} submit="Delete passport" className="flex items-center gap-2">
                      <input type="hidden" name="traveller_id" value={t.id} />
                      <input type="hidden" name="trip_id" value={trip.id} />
                      <label className="flex items-center gap-1 text-[11px] text-[#374151]">
                        <input type="checkbox" name="confirm" value="yes" /> Confirm
                      </label>
                    </ActionForm>
                  </>
                ) : (
                  canUpload.data !== true ? (
                    <span className="text-[12px] text-[#6B7280]">Uploads closed</span>
                  ) : (
                    <PassportUpload projectId={trip.project_id} tripId={trip.id} position={i + 1} />
                  )
                )}
              </li>
            ))}
          </ul>}
          <p className="mt-2 text-[12px] text-[#6B7280]">{retention}</p>
        </Card>

        <Card title="Trip report">
          {trip.trip_report ? (
            <PlainText text={trip.trip_report} />
          ) : (
            <Muted>
              Written up after the last factory: what each factory quoted, what we saw on the line, and what we would do
              next. Available after the trip.
            </Muted>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <ButtonLink href={"/turnkey-projects?project="+trip.project_id}>Review project</ButtonLink>
            <ButtonLink href={"/support/new?trip="+trip.id}>Follow up with the trip desk</ButtonLink>
          </div>
        </Card>
      </TwoCol>
    </Shell>
  );
}

import { CountryField, CountryText } from "@/components/country";
import { redirect } from "next/navigation";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip } from "@/components/catalogue/parts";
import { Card, KV, Muted, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { ActionForm, Field, field } from "@/components/forms";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";
import { readAccountTeam } from "@/lib/untyped";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { completeOnboarding, saveProfile } from "./onboarding";
import { saveInterests } from "./interests";

export const dynamic = "force-dynamic";

type T = Database["public"]["Tables"];

type Org = Pick<T["organizations"]["Row"], "id" | "name" | "registration_no" | "city" | "country" | "website" | "business_type" | "created_at"> & { account_type?: string | null };
type Member = Pick<T["org_members"]["Row"], "org_id" | "user_id" | "member_role" | "created_at">;
type Person = Pick<T["profiles"]["Row"], "id" | "full_name" | "email">;
type Address = Pick<T["addresses"]["Row"], "id" | "label" | "line1" | "line2" | "city" | "region" | "postal_code" | "country" | "is_default">;

const SECTIONS = [
  ["#company", "Company"],
  ["/settings/team", "Team"],
  ["/dropship/payment-settings", "Payment Settings"],
  ["#addresses", "Addresses"],
  ["/settings/security", "Security"],
  ["/terms", "Terms"],
  ["/notifications#preferences", "Notifications"],
];

export default async function SettingsPage() {
  preloadShell();
  const { supabase, user, orgIds } = await getViewer();
  if (!user)
    return (
      <Shell>
        <PageHead title="Settings" />
        <SignInState what="your settings" />
      </Shell>
    );

  // organizations, org_members, profiles and addresses are org-scoped (BRIEF §3B).
  const [orgs, members, addresses, sessions, team, me, interests] = await Promise.all([
    supabase.from("organizations").select("id, name, registration_no, city, country, website, business_type, created_at, account_type").returns<Org[]>(),
    supabase.from("org_members").select("org_id, user_id, member_role, created_at").returns<Member[]>(),
    supabase.from("addresses").select("id, label, line1, line2, city, region, postal_code, country, is_default").order("is_default", { ascending: false }).returns<Address[]>(),
    rpc(supabase, "my_active_sessions"),
    rpc(supabase, "my_account_team"),
    supabase.from("profiles").select("id, full_name, email, phone").eq("id", user.id).maybeSingle().returns<(Person & {phone:string|null}) | null>(),
    // company_interests: direct read approved (BRIEF §3d — RLS on, one policy).
    supabase.from("company_interests").select("service").returns<{ service: string }[]>(),
  ]);
  for (const [n, r] of [["organizations", orgs], ["org_members", members], ["addresses", addresses], ["my_active_sessions", sessions], ["my_account_team", team], ["company_interests", interests]] as const) {
    if (r.error) console.error(`[settings] ${n} failed:`, r.error.message);
  }
  const userIds = [...new Set((members.data ?? []).map((m) => m.user_id))];
  const people = userIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds).returns<Person[]>()
    : { data: [] as Person[], error: null };
  const personBy = new Map((people.data ?? []).map((p) => [p.id, p]));
  const org = orgIds.length===1 ? orgs.data?.find(o=>o.id===orgIds[0]) : undefined;
  const canManage = !orgIds.length || (!!org && members.data?.some(m=>m.org_id===org.id && m.user_id===user.id && m.member_role==="owner"));
  const managers = readAccountTeam(team.data);
  const saved = new Set((interests.data ?? []).map((i) => i.service));

  return (
    <Shell>
      <PageHead title="Settings" />
      <nav aria-label="Settings shortcuts" className="portal-shortcuts mt-3">
        {SECTIONS.map(([h, l]) => (
          <Link key={h} href={h} className="px-[13px] py-[9px] text-[13px] text-[#6B7280] hover:text-heading">
            {l}
          </Link>
        ))}
      </nav>
      <TwoCol
        aside={
          <>
            <Card title="Account">
              <KV
                rows={[
                  ["Signed in as", me.data?.email ?? user.email ?? "—"],
                  ["Customer since", formatDate(org?.created_at) ?? "—"],
                ]}
              />
            </Card>
            <Card title="Your account team">
              {managers.length === 0 ? (
                <Muted>Your account manager is shown here once one is assigned.</Muted>
              ) : (
                <ul className="space-y-1.5 text-[13px]">
                  {managers.map((m, i) => (
                    <li key={i}>
                      <span className="font-semibold text-heading">{m.name ?? "—"}</span>
                      {m.title && <span className="text-[#6B7280]"> · {m.title}</span>}
                      {m.outOfOffice && <span className="text-[#854D0E]"> · out of office</span>}
                      {(m.email || m.phone) && (
                        <span className="block text-[12px] text-[#6B7280]">{[m.email, m.phone].filter(Boolean).join(" · ")}</span>
                      )}
                      {(m.office || m.hours) && (
                        <span className="block text-[11px] text-[#6B7280]">{[m.office, m.hours].filter(Boolean).join(" · ")}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        }
      >
        <section id="company" className="scroll-mt-4">
          <Card title="Company details">
            <div className="mb-3"><ButtonLink href="/verification" primary>Verification (KYC)</ButtonLink></div>
            {canManage ? <>
            {/* Everyone has an account from the moment they sign in, named
                after them. This form is how that name becomes a registered
                company name. Only the two name fields are required: the rest
                is wanted before the first order, not before using the app. */}
            <p className="mb-3 max-w-[760px] text-[13px] leading-5 text-[#374151]">
              This is what appears on proforma invoices, commercial invoices and customs
              paperwork. Get it wrong and a shipment can be held, so fill it in before your first
              order. Track business verification separately above. To join a company that already uses
              Octopus instead, ask its owner to add you.
            </p>
            <ActionForm action={completeOnboarding} submit="Save company details">
              <div className="grid max-w-[760px] sm:grid-cols-2 gap-3">
                <Field label="Your full name">
                  <input name="full_name" required defaultValue={me.data?.full_name ?? ""} className={field} />
                </Field>
                <Field label="Phone" help="Needed before your first order">
                  <input name="phone" type="tel" defaultValue={me.data?.phone??""} className={field} />
                </Field>
                <fieldset className="sm:col-span-2">
                  <legend className="text-[13px] font-medium text-heading">Who is buying?</legend>
                  <div className="mt-1 grid gap-2 sm:grid-cols-2 text-[13px]">
                    {[["company", "Company", "A registered business."], ["individual", "Personal", "Buying in your own name, no registered company."]].map(([v, l, h]) => (
                      <label key={v} className="flex cursor-pointer gap-2 rounded-md border border-line p-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50">
                        <input type="radio" name="account_type" value={v} defaultChecked={(org?.account_type ?? "company") === v} className="mt-1" />
                        <span><span className="block font-medium">{l}</span><span className="block text-[12px] text-[#6B7280]">{h}</span></span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280]">Can be changed until your verification is submitted.</p>
                </fieldset>
                <div className="sm:col-span-2">
                  <Field label="Registered company name — or your full name for a personal account" help="Your own name is fine until you have a registered company">
                    <input name="company" required defaultValue={org?.name ?? ""} className={field} />
                  </Field>
                </div>
                <Field label="Country of registration" help="Needed before your first order">
                  <CountryField name="country" label="Country of registration" defaultValue={org?.country ?? ""} />
                </Field>
                <Field label="City">
                  <input name="city" defaultValue={org?.city ?? ""} className={field} />
                </Field>
                <Field label="Kind of business" help="Needed before your first order">
                  <select name="business_type" defaultValue={org?.business_type ?? ""} className={field}>
                    <option value="">Not said yet</option>
                    {/* The values already in the database (BRIEF §3c). Add others only with Ashif's say-so. */}
                    <option value="Manufacturer">Manufacturer</option>
                    <option value="Retailer / e-commerce">Retailer / e-commerce</option>
                    <option value="Owner / director">Owner / director</option>
                  </select>
                </Field>
              </div>
            </ActionForm>
            </> : <>
            <p className="mb-3 text-sm">The company owner manages billing details. You can update your own profile here.</p>
            <ActionForm action={saveProfile} submit="Save my profile" className="grid gap-3">
              <Field label="Full name"><input name="full_name" className={field} required maxLength={200} defaultValue={me.data?.full_name??""}/></Field>
              <Field label="Phone"><input type="tel" name="phone" maxLength={40} className={field} defaultValue={me.data?.phone??""}/></Field>
            </ActionForm></>}
            {org && (
              <div className="mt-4 border-t border-line pt-3">
                <KV
                  rows={[
                    ["Account type", org.account_type === "individual" ? "Personal" : "Company"],
                    ["Registration number", org.account_type === "individual" ? "Not applicable (personal account)" : org.registration_no ?? "—"],
                    ["Website", org.website ?? "—"],
                  ]}
                />
                <p className="mt-2 text-[11px] text-[#6B7280]">
                  Registration number comes from your verification; website is set by Support.
                </p>
              </div>
            )}
          </Card>
        </section>

        {orgIds.length > 0 && (
          <section id="interests" className="scroll-mt-4">
            <Card title="Services you use">
              <p className="mb-3 text-[12px] text-[#6B7280]">
                Tells your account team what to keep you posted on. Saving replaces the list, so tick every service you use.
              </p>
              <ActionForm action={saveInterests} submit="Save services">
                <div className="grid max-w-[560px] grid-cols-2 gap-2 text-[13px]">
                  {[
                    ["sourcing", "Sourcing (made to order)"],
                    ["dropship", "Dropship"],
                    ["3pl", "Warehouse (3PL)"],
                    ["pools", "Group buying"],
                    ["brand", "Build your brand"],
                    ["turnkey", "Turnkey projects"],
                  ].map(([v, l]) => (
                    <label key={v} className="flex items-center gap-2">
                      <input type="checkbox" name="services" value={v} defaultChecked={saved.has(v)} /> {l}
                    </label>
                  ))}
                </div>
              </ActionForm>
            </Card>
          </section>
        )}

        <section id="team" className="scroll-mt-4">
          <Card title="Team">
            {(members.data ?? []).length === 0 ? (
              <Muted>No team members to show.</Muted>
            ) : (
              <Table caption="People with access to this account" head={[{ label: "Person" }, { label: "Role" }, { label: "Since" }]}>
                {(members.data ?? []).map((m) => {
                  const p = personBy.get(m.user_id);
                  return (
                    <tr key={`${m.org_id}-${m.user_id}`}>
                      <td>
                        <div className="font-semibold text-heading">{p?.full_name ?? "—"}</div>
                        <div className="text-[11px] text-[#6B7280]">{p?.email ?? ""}</div>
                      </td>
                      <td>{humanise(m.member_role)}</td>
                      <td>{formatDate(m.created_at) ?? "—"}</td>
                    </tr>
                  );
                })}
              </Table>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/settings/team" primary>Team access and invitations</ButtonLink>
              <ButtonLink href="/orders/approvals">Approvals and spending limits</ButtonLink>
              <ButtonLink href="/account/invitations">My invitations</ButtonLink>
            </div>
          </Card>
        </section>

        <section id="addresses" className="scroll-mt-4">
          <Card title="Addresses">
            {(addresses.data ?? []).length === 0 ? (
              <Muted>No addresses saved yet.</Muted>
            ) : (
              <ul className="space-y-3 text-[13px]">
                {(addresses.data ?? []).map((a) => (
                  <li key={a.id}>
                    <div className="font-semibold text-heading">
                      {a.label ?? "Address"} {a.is_default && <Chip tone="blue">Default</Chip>}
                    </div>
                    <div className="text-[#374151]">
                      {[a.line1, a.line2, [a.city, a.region, a.postal_code].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                      {a.country && <> · <CountryText value={a.country}/></>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section><Card title="Notifications"><ButtonLink href="/notifications#preferences">Manage in-app alerts</ButtonLink></Card></section>
        <section id="security" className="scroll-mt-4">
          <Card title="Security">
            <KV rows={[["Active sessions", typeof sessions.data === "number" ? String(sessions.data) : "—"]]} />
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink href="/settings/security" primary>Manage account security</ButtonLink>{" "}
              <ButtonLink href="/settings/close-account">Close account</ButtonLink>
            </div>
          </Card>
        </section>
      </TwoCol>
    </Shell>
  );
}

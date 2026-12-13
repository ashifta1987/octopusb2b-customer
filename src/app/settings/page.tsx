import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/Shell";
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
import { completeOnboarding } from "./onboarding";
import { saveInterests } from "./interests";

export const dynamic = "force-dynamic";

type T = Database["public"]["Tables"];
/* kyc_status is deliberately not read: verification is an internal state and
   is not shown to the customer. */
type Org = Pick<T["organizations"]["Row"], "id" | "name" | "registration_no" | "city" | "country" | "website" | "business_type" | "created_at">;
type Member = Pick<T["org_members"]["Row"], "org_id" | "user_id" | "member_role" | "created_at">;
type Person = Pick<T["profiles"]["Row"], "id" | "full_name" | "email">;
type Address = Pick<T["addresses"]["Row"], "id" | "label" | "line1" | "line2" | "city" | "region" | "postal_code" | "country" | "is_default">;

const SECTIONS = [
  ["#company", "Company"],
  ["#team", "Team"],
  ["#addresses", "Addresses"],
  ["#security", "Security"],
  ["/terms", "Terms"],
  ["/settings/close-account", "Close account"],
];

async function invite(form:FormData) {
  "use server";
  const {user,orgIds,supabase}=await getViewer();
  const role=String(form.get("role"));
  if(!user || orgIds.length!==1 || !["manager","support"].includes(role)) redirect("/settings?invite=failed#team");
  const {error}=await rpc(supabase,"ds_team_invite",{p_email:String(form.get("email")??"").trim(),p_role:role});
  redirect("/settings?invite="+(error?"failed":"created")+"#team");
}
export default async function SettingsPage({searchParams}:{searchParams:Promise<{invite?:string}>}) {
  const result=(await searchParams).invite;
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
    supabase.from("organizations").select("id, name, registration_no, city, country, website, business_type, created_at").returns<Org[]>(),
    supabase.from("org_members").select("org_id, user_id, member_role, created_at").returns<Member[]>(),
    supabase.from("addresses").select("id, label, line1, line2, city, region, postal_code, country, is_default").order("is_default", { ascending: false }).returns<Address[]>(),
    rpc(supabase, "my_active_sessions"),
    rpc(supabase, "my_account_team"),
    supabase.from("profiles").select("id, full_name, email").eq("id", user.id).maybeSingle().returns<Person | null>(),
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
  const org = (orgs.data ?? [])[0];
  const managers = readAccountTeam(team.data);
  const saved = new Set((interests.data ?? []).map((i) => i.service));

  return (
    <Shell>
      <PageHead title="Settings" />
      <nav className="mt-3 flex gap-0.5 border-b border-line">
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
            {/* Everyone has an account from the moment they sign in, named
                after them. This form is how that name becomes a registered
                company name. Only the two name fields are required: the rest
                is wanted before the first order, not before using the app. */}
            <p className="mb-3 max-w-[760px] text-[13px] leading-5 text-[#374151]">
              This is what appears on proforma invoices, commercial invoices and customs
              paperwork. Get it wrong and a shipment can be held, so fill it in before your first
              order — nothing else in Octopus waits for it. To join a company that already uses
              Octopus instead, ask its owner to add you.
            </p>
            <ActionForm action={completeOnboarding} submit="Save company details">
              <div className="grid max-w-[760px] grid-cols-2 gap-3">
                <Field label="Your full name">
                  <input name="full_name" required defaultValue={me.data?.full_name ?? ""} className={field} />
                </Field>
                <Field label="Phone" help="Needed before your first order">
                  <input name="phone" type="tel" className={field} />
                </Field>
                <div className="col-span-2">
                  <Field label="Registered company name" help="Your own name is fine until you have one">
                    <input name="company" required defaultValue={org?.name ?? ""} className={field} />
                  </Field>
                </div>
                <Field label="Country of registration" help="Needed before your first order">
                  <input name="country" defaultValue={org?.country ?? ""} placeholder="e.g. United Arab Emirates" className={field} />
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
            {org && (
              <div className="mt-4 border-t border-line pt-3">
                <KV
                  rows={[
                    ["Registration number", org.registration_no ?? "—"],
                    ["Website", org.website ?? "—"],
                  ]}
                />
                <p className="mt-2 text-[11px] text-[#6B7280]">
                  Registration number and website are set by Support.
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
                    ["pools", "MOQ pools"],
                    ["brand", "Make My Brand"],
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
            {orgIds.length===1 ? <details className="mt-4 rounded border border-blue-200 p-3 text-sm" open={!!result}>
              <summary className="cursor-pointer font-semibold text-primary">Invite a dropshipping team member</summary>
              <p className="my-2">Team managers with invitation access can create an invitation. The recipient signs in with this email to accept it in Account invitations.</p>
              {result && <p role="status">{result==="created"?"Invitation created. Share the sign-in instructions with the recipient.":"Could not create this invitation. Check permissions, existing invitations and membership."}</p>}
              <form action={invite} className="mt-2 flex flex-wrap gap-2">
                <input aria-label="Invitee email" type="email" name="email" required maxLength={200} placeholder="Work email" className="rounded border p-2"/>
                <select name="role" aria-label="Access role" className="rounded border p-2"><option value="support">Support</option><option value="manager">Manager</option></select>
                <button className="rounded bg-blue-800 px-3 py-2 text-white">Create invitation</button>
              </form>
            </details> : <Link href="/support/new" className="text-primary">Contact support for multi-company invitations</Link>}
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
                      {[a.line1, a.line2, [a.city, a.region, a.postal_code].filter(Boolean).join(", "), a.country].filter(Boolean).join(" · ")}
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

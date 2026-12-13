import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, PageHead, TwoCol } from "@/components/detail";
import { Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";
import { EnquiryForm } from "./EnquiryForm";
import { codes, tomorrow } from "./options";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function TurnkeyNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const preset = firstParam(sp.project_id) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My turnkey projects", href: "/turnkey-projects" }, { label: "Start an enquiry" }];
  const gate = gateState(user, orgIds, "the turnkey enquiry form", "Turnkey enquiries");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Start a turnkey enquiry" />
        {gate}
      </Shell>
    );

  // Public read, PK project_id. Titles only — never a budget.
  const { data: catalogue } = await supabase
    .from("turnkey_projects")
    .select("project_id, title, category")
    .order("sort_rank", { ascending: true })
    .returns<{ project_id: string; title: string; category: string }[]>();
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  const countries = codes.map(code => ({ code, name: regions.of(code) ?? code })).sort((a,b) => a.name.localeCompare(b.name));
  const presetTitle = catalogue?.find((c) => c.project_id === preset)?.title ?? "";

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Start a turnkey enquiry" actions={<ButtonLink href={presetTitle ? "/turnkey/" + encodeURIComponent(preset) : "/turnkey-projects"}>Back</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="What you get back">
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-[#374151]">
                <li>Survey and layout drawing</li>
                <li>Equipment list and bill of quantities</li>
                <li>One quote, one contract, one invoice</li>
                <li>A production and shipping plan with dates</li>
              </ul>
            </Card>
            <Card title="How it is paid">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Review the deposit, balance and delivery schedule in your supplier quote before accepting.
              </p>
            </Card>
            <Card title="Your projects">
              <Link href="/turnkey-projects" className="text-[12px] font-semibold text-primary">
                See turnkey projects
              </Link>
            </Card>
          </>
        }
      >
        <Card>
          <EnquiryForm>
            <p className="mb-4 rounded-control bg-blue-50 p-3 text-[13px] text-heading">We’ll confirm the consultation fee before work begins. No payment is taken here.</p>
            <h2 className="mb-2 text-[14px] font-[650] text-heading">The project</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Field label="Business type">
                  <select name="catalogue_project" defaultValue={preset} className={field}>
                    <option value="">Something else</option>
                    {(catalogue ?? []).map((c) => (
                      <option key={c.project_id} value={c.project_id}>
                        {c.title} — {c.category}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Project name" help="What and where, e.g. “Laundry, 18 machines, Dubai”">
                  <input name="title" maxLength={160} required defaultValue={presetTitle} className={field} />
                </Field>
              </div>
              <Field label="City">
                <input name="city" maxLength={120} required className={field} />
              </Field>
              <Field label="Country">
                <select name="country" required defaultValue="" className={field}>
                  <option value="">Choose a country</option>
                  {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Floor area (sqm)" help="If you know it">
                <input name="area" type="number" min="0" max="1000000" step="any" inputMode="decimal" className={field} />
              </Field>
              <Field label="Target opening">
                <input name="open_on" type="date" min={tomorrow()} required className={field} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="What you want included" help="Required, 20 to 3,500 characters">
                  <textarea name="plan" required minLength={20} maxLength={3500} rows={3} className={area} placeholder="Machines, layout, payment system, installation…" />
                </Field>
              </div>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Your site</h2>
            <p className="mb-2 text-[12px] text-[#6B7280]">
              Floor plans and photos are collected by your project team after the enquiry; there is no upload here yet.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Power supply">
                <input name="power" maxLength={180} placeholder="e.g. 380V 3-phase" className={field} />
              </Field>
              <Field label="Water and drainage">
                <input name="water" maxLength={180} className={field} />
              </Field>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Budget</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Indicative budget (US$)" help="Tells us which grade of equipment to quote">
                <input name="budget" type="number" min="0.01" step="0.01" inputMode="decimal" required className={field} />
              </Field>
              <Field label="Delivery terms">
                <select name="terms" className={field}>
                  <option value="As each supplier offers">As each supplier offers (EXW or FOB)</option>
                  <option value="EXW">EXW, collected from the factory</option>
                  <option value="FOB">FOB China</option>
                  <option value="CIF">CIF to your port</option>
                  <option value="DDP">DDP to your door</option>
                </select>
              </Field>
            </div>
          </EnquiryForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}

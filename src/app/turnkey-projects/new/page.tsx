import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";
import { submitEnquiry } from "./actions";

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
  const presetTitle = catalogue?.find((c) => c.project_id === preset)?.title ?? "";

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Start a turnkey enquiry" actions={<ButtonLink href="/turnkey-projects">Back</ButtonLink>} />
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
                Like a bulk order: 30% to lock the production slot, 70% before shipment, after QC passes. Terms and lead
                time are per supplier; lead times are estimates.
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
          <ActionForm action={submitEnquiry} submit="Send enquiry">
            <h2 className="mb-2 text-[14px] font-[650] text-heading">The project</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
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
              <div className="col-span-2">
                <Field label="Project name" help="What and where, e.g. “Laundry, 18 machines, Dubai”">
                  <input name="title" required defaultValue={presetTitle} className={field} />
                </Field>
              </div>
              <Field label="City">
                <input name="city" required className={field} />
              </Field>
              <Field label="Country">
                <input name="country" required className={field} />
              </Field>
              <Field label="Floor area (sqm)" help="If you know it">
                <input name="area" inputMode="decimal" className={field} />
              </Field>
              <Field label="Target opening">
                <input name="open_on" type="date" required className={field} />
              </Field>
              <div className="col-span-2">
                <Field label="What you want included">
                  <textarea name="plan" rows={3} className={area} placeholder="Machines, layout, payment system, installation…" />
                </Field>
              </div>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Your site</h2>
            <p className="mb-2 text-[12px] text-[#6B7280]">
              Floor plans and photos are collected by your project team after the enquiry; there is no upload here yet.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Power supply">
                <input name="power" placeholder="e.g. 380V 3-phase" className={field} />
              </Field>
              <Field label="Water and drainage">
                <input name="water" className={field} />
              </Field>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Budget</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Indicative budget (US$)" help="Tells us which grade of equipment to quote">
                <input name="budget" inputMode="decimal" required className={field} />
              </Field>
              <Field label="Delivery terms">
                <select name="terms" className={field}>
                  <option value="As each supplier offers">As each supplier offers (EXW or FOB)</option>
                  <option value="EXW">EXW, collected from the factory</option>
                  <option value="FOB">FOB China</option>
                  <option value="CIF">CIF to your port</option>
                  <option value="DDP">DDP to your door, installed</option>
                </select>
              </Field>
            </div>
          </ActionForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}

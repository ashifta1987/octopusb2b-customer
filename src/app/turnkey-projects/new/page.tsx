import { CommerceSteps } from "@/components/CommerceSteps";
import { CountryField } from "@/components/country";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, PageHead, TwoCol } from "@/components/detail";
import { Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";
import { publicMediaUrl } from "@/lib/media";
import { EnquiryForm, ProjectPicker } from "./EnquiryForm";
import { codes, tomorrow } from "./options";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function TurnkeyNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const preset = firstParam(sp.project_id) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My setup projects", href: "/turnkey-projects" }, { label: "Start an enquiry" }];
  const gate = gateState(user, orgIds, "the business setup form", "Business setup enquiries");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Business setup enquiry" />
        {gate}
      </Shell>
    );

  // Public read, PK project_id. Project previews only — never a budget.
  const { data: catalogue } = await supabase
    .from("turnkey_projects")
    .select("project_id, title, category, hero_image_path, short_reason")
    .order("sort_rank", { ascending: true })
    .returns<{ project_id: string; title: string; category: string; hero_image_path: string | null; short_reason: string | null }[]>();
  const presetTitle = catalogue?.find((c) => c.project_id === preset)?.title ?? "";

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Business setup enquiry" actions={<ButtonLink href={presetTitle ? "/turnkey/" + encodeURIComponent(preset) : "/turnkey-projects"}>Back</ButtonLink>} />
      <CommerceSteps journey="turnkey" current={0} />
      <TwoCol
        aside={
          <>
            <Card title="What you’ll receive">
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-[#374151]">
                <li>Survey and layout drawing</li>
                <li>Equipment list and bill of quantities</li>
                <li>A quote with supplier terms and a deposit amount</li>
                <li>A production and shipping plan with dates</li>
              </ul>
            </Card>
            <Card title="Payment terms">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Review the deposit, balance and delivery schedule in your supplier quote before accepting.
              </p>
            </Card>
            <Card title="Your projects">
              <Link href="/turnkey-projects" className="text-[12px] font-semibold text-primary">
                View my projects
              </Link>
            </Card>
          </>
        }
      >
        <Card>
          <EnquiryForm>
            <p className="journey-note mb-4">We’ll confirm the consultation fee before work begins. No payment is taken here.</p>
            <h2 className="mb-2 text-[14px] font-[650] text-heading">Your project</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <ProjectPicker preset={preset} className={field} projects={(catalogue ?? []).map(({hero_image_path, ...rest}) => ({
                    ...rest, image: publicMediaUrl(hero_image_path),
                  }))} />
              </div>
              <Field label="City">
                <input autoComplete="address-level2" name="city" maxLength={120} required className={field} />
              </Field>
              <Field label="Country">
                <CountryField name="country" label="Country" codes={codes} required />
              </Field>
              <Field label="Floor area (m², optional)">
                <input name="area" type="number" min="0" max="1000000" step="any" inputMode="decimal" className={field} />
              </Field>
              <Field label="Target opening date">
                <input name="open_on" type="date" min={tomorrow()} required className={field} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="What you want included" help="Required, 20 to 3,500 characters">
                  <textarea name="plan" required minLength={20} maxLength={3500} rows={3} className={area} placeholder="Machines, layout, payment system, installation…" />
                </Field>
              </div>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Budget</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Estimated budget (US$)" help="Your estimate helps us select suitable equipment.">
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
            <details className="mt-4 rounded-lg border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">Site utilities (optional)</summary>
            <p className="mb-2 text-[12px] text-[#6B7280]">
              Your team will ask for floor plans and photos after you send your enquiry.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Power supply">
                <input name="power" maxLength={180} placeholder="e.g. 380V 3-phase" className={field} />
              </Field>
              <Field label="Water and drainage">
                <input name="water" maxLength={180} className={field} />
              </Field>
            </div>

            </details>
        </EnquiryForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}

import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, withParams } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, PlainText, Table } from "@/components/detail";
import { createClient } from "@/lib/supabase/server";
import {
  TURNKEY_DETAIL_COLUMNS,
  TURNKEY_EQUIPMENT_COLUMNS,
  TURNKEY_PACKAGE_COLUMNS,
  TURNKEY_SOURCE_COLUMNS,
  type TurnkeyDetail,
  type TurnkeyEquipment,
  type TurnkeyPackage,
  type TurnkeySource,
} from "@/lib/types";
import Image from "next/image";
import { publicMediaUrl } from "@/lib/media";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

const INCLUDED = [
  "Site survey and layout drawing",
  "Full equipment list with specs",
  "Bill of quantities you approve before we quote",
  "Factory production and pre-shipment QC",
  "Consolidated shipment — EXW, FOB, CIF or DDP, per supplier",
  "Installation and commissioning on request",
  "Spare parts pack and operator manuals",
];

export default async function TurnkeyProjectPage({
  params,
}: {
  params: Promise<{ project_id: string }>;
}) {
  const { project_id } = await params;
  const id = decodeURIComponent(project_id);
  const supabase = await createClient();

  // Public read. PK is project_id — there is no id and no slug.
  const { data: project, error } = await supabase
    .from("turnkey_projects")
    .select(TURNKEY_DETAIL_COLUMNS)
    .eq("project_id", id)
    .maybeSingle()
    .returns<TurnkeyDetail | null>();

  if (error) console.error("[turnkey] project query failed:", error.message);
  if (!project) notFound();

  const [packages, sources] = await Promise.all([
    supabase
      .from("turnkey_packages")
      .select(TURNKEY_PACKAGE_COLUMNS)
      .eq("project_id", id)
      .eq("is_active", true)
      .order("tier_rank", { ascending: true })
      .returns<TurnkeyPackage[]>(),
    supabase
      .from("turnkey_project_sources")
      .select(TURNKEY_SOURCE_COLUMNS)
      .eq("project_id", id)
      .order("sort_order", { ascending: true })
      .returns<TurnkeySource[]>(),
  ]);
  if (packages.error) console.error("[turnkey] packages query failed:", packages.error.message);
  if (sources.error) console.error("[turnkey] sources query failed:", sources.error.message);

  const pkgs = packages.data ?? [];
  const firstPkg = pkgs[0];
  const equipment = firstPkg
    ? await supabase
        .from("turnkey_equipment")
        .select(TURNKEY_EQUIPMENT_COLUMNS)
        .eq("package_id", firstPkg.package_id)
        .order("sort_order", { ascending: true })
        .returns<TurnkeyEquipment[]>()
    : { data: [] as TurnkeyEquipment[], error: null };
  if (equipment.error) console.error("[turnkey] equipment query failed:", equipment.error.message);

  const lead = project.lead_time_days ?? firstPkg?.lead_time_days ?? null;
  const hero = publicMediaUrl(project.hero_image_path);
  const enquire = withParams("/turnkey-projects/new", { project_id: project.project_id });

  const summary = project.short_reason?.trim() || "";
  const equipmentPrefix = /^main equipment\s*:\s*/i;
  const mainItems = equipmentPrefix.test(summary) ? summary.replace(equipmentPrefix,"").split(/,\s+/).filter(Boolean) : [];
  const steps = [
    { label: "Enquiry", when: "today" },
    { label: "Site survey", when: "scheduled with you" },
    { label: "Layout drawing", when: "you approve" },
    { label: "Bill of quantities", when: "you approve" },
    { label: "Production and QC", when: lead ? `about ${lead} days` : "per the bill of quantities" },
    { label: "Ship and install", when: "Sea freight by quote" },
  ];

  return (
    <Shell>
      <Breadcrumb
        items={[
          { label: "Business setup", href: "/turnkey" },
          { label: project.category, href: withParams("/turnkey", { category: project.category }) },
          { label: project.title },
        ]}
      />

      <div className="cc-project-detail">
        <div className="cc-project-hero">
          {hero ? (
            <Image
              src={hero}
              alt={project.hero_image_alt ?? project.title}
              width={800}
              height={600}
              sizes="(max-width: 900px) 100vw, 600px"
              priority
              className="aspect-[4/3] w-full rounded-card border border-line bg-[#F1F3F7] object-cover"
            />
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-card border border-line bg-[#F1F3F7] text-[12px] text-[#6B7280]">
              {project.hero_image_alt ?? project.category}
            </div>
          )}

          <section className="cc-buy">
            <span className="cc-category">{project.category}</span>
            <h1 data-catalogue-title="turnkey" style={{ color: "var(--catalogue-title)" }}>{project.title}</h1>
            {project.is_starter_pick && <Chip tone="green">Starter pick</Chip>}
            {mainItems.length > 0 ? <>
              <h2>Main equipment</h2>
              <ul>{mainItems.map((item,i)=><li key={i}><span aria-hidden>◇</span>{item}</li>)}</ul>
            </> : summary ? <p>{summary}</p> : null}
            <div className="cc-flags">
              <span>Price on enquiry</span>
              {!!project.floor_area_m2 && <span>{project.floor_area_m2.toLocaleString()} m²</span>}
              {!!lead && <span>About {lead} days</span>}
            </div>
            <ButtonLink href={enquire} primary>Enquire about this project →</ButtonLink>
          </section>
        </div>
        <div className="cc-project-columns">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="What is included">
            <ul className="space-y-1.5 text-[13px] text-[#374151]">
              {INCLUDED.map((x) => (
                <li key={x} className="flex gap-2">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  {x}
                </li>
              ))}
              <li className="flex gap-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>
                  <Link href="/visit-china" className="font-semibold text-primary">
                    Come and see the factory yourself
                  </Link>{" "}
                  before you commit
                </span>
              </li>
            </ul>
          </Card>

          {(sources.data?.length ?? 0) > 0 && (
            <Card title="Where it is made">
              <ul className="space-y-2">
                {sources.data!.map((s) => (
                  <li key={s.title} className="text-[13px]">
                    <span className="font-semibold text-heading">{s.title}</span>{" "}
                    <span className="text-[#6B7280]">· {s.region_label}</span>
                    {s.description && <p className="text-[12px] text-[#6B7280]">{s.description}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <Facts
              cols={4}
              rows={[
                {
                  label: "Price",
                  value: (
                    <>
                      On enquiry
                      <span className="block text-[11px] font-normal text-[#6B7280]">
                        Quoted on your layout · terms per supplier
                      </span>
                    </>
                  ),
                },
                {
                  label: "Footprint",
                  value: project.floor_area_m2
                    ? `${project.floor_area_m2.toLocaleString()} sqm`
                    : firstPkg?.space_label ?? null,
                },
                { label: "Ready in", value: lead ? `About ${lead} days` : "Quoted per project" },
                { label: "Capacity", value: firstPkg?.capacity_label ?? null },
              ]}
            />
            <p className="mt-3 text-[12px] text-[#6B7280]">
              We price this project on your own site. Send the floor plan, power supply and water points, and the
              bill of quantities comes back with the real figure. Lead time is an estimate, not a promise.
            </p>
          </Card>

          {(project.overview_md || project.highlights.length > 0) && (
            <Card title="Overview">
              {project.overview_md ? (
                <PlainText text={project.overview_md} />
              ) : null}
              {project.highlights.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-[#374151]">
                  {project.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <Card title="Standard equipment list" aside={firstPkg ? firstPkg.tier_name : undefined}>
            {equipment.data && equipment.data.length > 0 ? (
              <>
                <Table head={[{ label: "Item" }, { label: "Spec" }, { label: "Qty", align: "right" }]} caption="Equipment in the standard build">
                  {equipment.data.map((e) => (
                    <tr key={e.line_id}>
                      <td className="font-semibold text-heading">{e.name}</td>
                      <td className="text-[12px] text-[#6B7280]">{e.spec_md?.replace(/[#*_`]/g, "") ?? "—"}</td>
                      <td className="text-right tabular-nums">
                        {e.quantity.toLocaleString()} {e.unit ?? ""}
                      </td>
                    </tr>
                  ))}
                </Table>
                <p className="mt-2 text-[12px] text-[#6B7280]">
                  Swap any line for a different grade on the enquiry. Pricing comes with the bill of quantities, once
                  the survey is in.
                </p>
              </>
            ) : (
              <Muted>The equipment list is drawn up for your site and comes with the bill of quantities.</Muted>
            )}
          </Card>

          {pkgs.length > 1 && (
            <Card title="Build sizes">
              <div className="grid grid-cols-3 gap-2">
                {pkgs.map((p) => (
                  <div key={p.package_id} className="rounded-control border border-line p-3">
                    <div className="text-[13px] font-semibold text-heading">{p.tier_name}</div>
                    <div className="mt-1 text-[12px] text-[#6B7280]">
                      {[p.space_label, p.capacity_label, p.lead_time_days ? `about ${p.lead_time_days} days` : null]
                        .filter(Boolean)
                        .join(" · ") || "Scoped on enquiry"}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="How it runs">
            <ol className="grid grid-cols-6 gap-2">
              {steps.map((s, i) => (
                <li key={s.label} className="min-w-0">
                  <div className={`h-1 rounded-full ${i < steps.length - 1 ? "bg-primary" : "bg-line"}`} />
                  <div className="mt-2 text-[12px] font-semibold text-heading">{s.label}</div>
                  <div className="text-[11px] text-[#6B7280]">{s.when}</div>
                </li>
              ))}
            </ol>
          </Card>

          <aside className="rounded-card border border-line bg-[#FAFBFC] p-4">
            <h3 className="text-[14px] font-[650] text-heading">How it is paid</h3>
            <p className="mt-1.5 text-[13px] leading-5 text-[#374151]">
              Same as a bulk order: 30% from your wallet locks the production slot, 70% before shipment, after QC
              passes and before the bill of lading. Octopus is the seller, the contract is under Hong Kong law, and
              there is no escrow: you pay Octopus from your wallet balance.
            </p>
          </aside>
        </div>
      </div>
      </div>
    </Shell>
  );
}

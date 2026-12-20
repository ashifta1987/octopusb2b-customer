import { PROJECT_PAGE as PAGE_SIZE } from "@/lib/catalogue-page";
import { Shell, preloadShell } from "@/components/shell/Shell";
import {
  ButtonLink,
  CatalogueSwitcher,
  Chip,
  EmptyState,
  FilterTabs,
  LoadFailed,
  Pager,
  buttonClass,
  firstParam,
  pageParam,
  withParams,
} from "@/components/catalogue/parts";
import { createClient } from "@/lib/supabase/server";
import { TURNKEY_CARD_COLUMNS, type TurnkeyCard } from "@/lib/types";
import Image from "next/image";
import { publicMediaUrl } from "@/lib/media";
import { getTurnkeyFacets } from "@/lib/public-data";
import Link from "next/link";

export const dynamic = "force-dynamic";


const PATH = "/turnkey";

const SORTS = {
  rank: { label: "Most asked for" },
  fastest: { label: "Fastest to open" },
  footprint: { label: "Smallest footprint" },
} as const;
type SortKey = keyof typeof SORTS;

type Search = { [key: string]: string | string[] | undefined };

/** Strip characters that carry meaning in a PostgREST `or=` filter. */
function cleanSearch(q: string) {
  return q.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export default async function TurnkeyCatalogue({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  preloadShell();
  const sp = await searchParams;
  const category = firstParam(sp.category) ?? "";
  const q = cleanSearch(firstParam(sp.q) ?? "");
  const sortParam = firstParam(sp.sort) ?? "rank";
  const sort: SortKey = sortParam in SORTS ? (sortParam as SortKey) : "rank";
  const page = pageParam(sp.page);

  const supabase = await createClient();


  let list = supabase
    .from("turnkey_projects")
    .select(TURNKEY_CARD_COLUMNS, { count: "exact" });
  if (category) list = list.eq("category", category);
  if (q) list = list.or(`title.ilike.*${q}*,short_reason.ilike.*${q}*,category.ilike.*${q}*`);
  if (sort === "fastest") list = list.order("lead_time_days", { ascending: true, nullsFirst: false });
  if (sort === "footprint") list = list.order("floor_area_m2", { ascending: true, nullsFirst: false });
  list = list.order("sort_rank", { ascending: true }).order("project_id", { ascending: true });

  const from = (page - 1) * PAGE_SIZE;
  // The tab counts are the same for every visitor, so they come from the
  // shared cache. Reading them per request meant pulling the category of
  // every project on every page load.
  const [facets, res] = await Promise.all([
    getTurnkeyFacets(),
    list.range(from, from + PAGE_SIZE - 1).returns<TurnkeyCard[]>(),
  ]);

  if (res.error) console.error("[turnkey] turnkey_projects query failed:", res.error.message);

  const { categories, total: allCount } = facets;

  const projects = res.data ?? [];
  const total = res.count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const keep = { category, q, sort: sort === "rank" ? undefined : sort };
  const hrefFor = (p: number) => withParams(PATH, { ...keep, page: p > 1 ? p : undefined });

  return (
    <Shell>
      <div data-catalogue-title="turnkey" className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Business setup</h1>
        <div className="grow" />
        <ButtonLink href="/turnkey-projects">My projects</ButtonLink>
        <ButtonLink href="/turnkey-projects/new" primary>
          Start a project
        </ButtonLink>
      </div>
      <div className="mt-3">
        <CatalogueSwitcher active="turnkey" />
      </div>
      <p className="mt-1.5 text-[13px] text-[#6B7280]">
        {allCount > 0 && <>{allCount.toLocaleString()} </>}project concepts. Explore layouts, equipment and installation needs, then request a tailored proposal.
      </p>

      <FilterTabs
        tabs={[
          {
            label: "All projects",
            href: withParams(PATH, { q, sort: keep.sort }),
            count: allCount,
            on: !category,
          },
          ...categories.map(([name, n]) => ({
            label: name,
            href: withParams(PATH, { category: name, q, sort: keep.sort }),
            count: n,
            on: category === name,
          })),
        ]}
      />

      <form action={PATH} className="mt-3.5 flex flex-wrap items-center gap-2">
        {category && <input type="hidden" name="category" value={category} />}
        <label htmlFor="tq" className="sr-only">
          Search projects
        </label>
        <input
          id="tq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search projects"
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <label htmlFor="ts" className="text-[12px] text-[#6B7280]">
          Sort
        </label>
        <select
          id="ts"
          name="sort"
          defaultValue={sort}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <option key={k} value={k}>
              {SORTS[k].label}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
        {(q || category) && (
          <Link href={PATH} className="text-[12px] font-semibold text-primary">
            Clear all
          </Link>
        )}
      </form>

      <p className="mt-2 text-[12px] text-[#6B7280]">
        {projects.length} of {total.toLocaleString()} projects · every project is priced on your own
        layout, power and water, after the survey
      </p>

      {res.error ? (
        <LoadFailed what="The turnkey catalogue" />
      ) : projects.length === 0 ? (
        <EmptyState
          title={q ? `No project matches “${q}”.` : "No projects in this category yet."}
          body="Send us your floor plan and what you want to open — we will scope it with you."
          action={{ label: "Start a project", href: "/turnkey-projects/new" }}
        />
      ) : (
        <div className="cc-grid cc-turnkey-grid mt-4">
          {projects.map((p) => (
            <TurnkeyCardView key={p.project_id} p={p} />
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3.5 pb-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-wrap items-center gap-3 rounded-card border border-line bg-white p-4">
          <div className="min-w-0 grow">
            <div className="text-[13px] font-[650] text-heading">Building something not on this list?</div>
            <div className="text-[13px] text-[#6B7280]">
              Send your floor plan and what you want to open. We survey, draw the layout and come back with a
              bill of quantities.
            </div>
          </div>
          <ButtonLink href="/turnkey-projects/new" primary>
            Start a project
          </ButtonLink>
        </div>
        <Pager page={page} pages={pages} hrefFor={hrefFor} />
      </div>
    </Shell>
  );
}

function TurnkeyCardView({ p }: { p: TurnkeyCard }) {
  const href = `${PATH}/${encodeURIComponent(p.project_id)}`;
  const hero = publicMediaUrl(p.hero_image_path);
  const summary = p.short_reason?.trim() || "";
  const equipment = /^main equipment\s*:\s*/i;
  return (
    <article className="cc-card cc-project">
      <Link href={href} prefetch={false} className="cc-main">
        <div className="cc-photo">
          {hero ? <Image src={hero} alt={p.hero_image_alt ?? p.title} width={640} height={400}
            sizes="(max-width: 600px) 32vw, (max-width: 1000px) 45vw, 420px" /> : p.category}
        </div>
        <div className="cc-project-name">
          <span className="cc-category">{p.category}</span>
          <h2>{p.title}</h2>
          {p.is_starter_pick && <Chip tone="green">Starter pick</Chip>}
        </div>
        {summary && <div className="cc-summary">
          <b>{equipment.test(summary) ? "Main equipment" : "Project overview"}</b>
          <p>{summary.replace(equipment,"")}</p>
        </div>}
        <div className="cc-flags">
          <span>Price on enquiry</span>
          {!!p.floor_area_m2 && <span>{p.floor_area_m2.toLocaleString()} m²</span>}
          {!!p.lead_time_days && <span>About {p.lead_time_days} days</span>}
        </div>
        <strong className="cc-open">View project <span aria-hidden>↗</span></strong>
      </Link>
      <Link className="cc-start" href={withParams("/turnkey-projects/new",{project_id:p.project_id})}>Start project</Link>
    </article>
  );
}

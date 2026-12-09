import { Shell } from "@/components/shell/Shell";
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
import { groupCategories, storedForLabel } from "@/lib/turnkey-categories";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;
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
  const sp = await searchParams;
  const category = firstParam(sp.category) ?? "";
  const q = cleanSearch(firstParam(sp.q) ?? "");
  const sortParam = firstParam(sp.sort) ?? "rank";
  const sort: SortKey = sortParam in SORTS ? (sortParam as SortKey) : "rank";
  const page = pageParam(sp.page);

  const supabase = await createClient();

  // Tab headings fold the overlapping stored categories together, so a tab
  // filters on every stored value under it rather than one exact string.
  const facets = await getTurnkeyFacets();
  const groups = groupCategories(facets.categories);

  let list = supabase
    .from("turnkey_projects")
    .select(TURNKEY_CARD_COLUMNS, { count: "exact" });
  if (category) list = list.in("category", storedForLabel(category, groups));
  if (q) list = list.or(`title.ilike.*${q}*,short_reason.ilike.*${q}*,category.ilike.*${q}*`);
  if (sort === "fastest") list = list.order("lead_time_days", { ascending: true, nullsFirst: false });
  if (sort === "footprint") list = list.order("floor_area_m2", { ascending: true, nullsFirst: false });
  list = list.order("sort_rank", { ascending: true }).order("project_id", { ascending: true });

  const from = (page - 1) * PAGE_SIZE;
  // The tab counts are the same for every visitor, so they come from the
  // shared cache. Reading them per request meant pulling the category of
  // every project on every page load.
  const res = await list.range(from, from + PAGE_SIZE - 1).returns<TurnkeyCard[]>();

  if (res.error) console.error("[turnkey] turnkey_projects query failed:", res.error.message);

  const allCount = facets.total;

  const projects = res.data ?? [];
  const total = res.count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const keep = { category, q, sort: sort === "rank" ? undefined : sort };
  const hrefFor = (p: number) => withParams(PATH, { ...keep, page: p > 1 ? p : undefined });

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Turnkey catalogue</h1>
        <div className="grow" />
        <ButtonLink href="/turnkey-projects">My projects</ButtonLink>
        <ButtonLink href="/turnkey-projects/new" primary>
          Start an enquiry
        </ButtonLink>
      </div>
      <div className="mt-3">
        <CatalogueSwitcher active="turnkey" />
      </div>
      <p className="mt-1.5 text-[13px] text-[#6B7280]">
        {allCount > 0 && <>{allCount.toLocaleString()} </>}turnkey project options you can order as one job:
        layout, equipment, bill of quantities, production, consolidated shipment and installation. One
        quote, one contract, one invoice. These are the designs we can build — ask us for the sites already
        installed in a line you are weighing up.
      </p>

      <FilterTabs
        tabs={[
          {
            label: "All projects",
            href: withParams(PATH, { q, sort: keep.sort }),
            count: allCount,
            on: !category,
          },
          ...groups.map((g) => ({
            label: g.label,
            href: withParams(PATH, { category: g.label, q, sort: keep.sort }),
            count: g.count,
            on: category.toLowerCase() === g.label.toLowerCase(),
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
          placeholder="Search a business type or equipment"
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
          action={{ label: "Start an enquiry", href: "/turnkey-projects/new" }}
        />
      ) : (
        <div className="mt-4 grid grid-cols-4 gap-3.5">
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
            Start an enquiry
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
  const meta = [p.category, p.floor_area_m2 ? `${p.floor_area_m2.toLocaleString()} sqm` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="flex flex-col overflow-hidden rounded-card border border-line bg-white">
      {hero ? (
        <Image
          src={hero}
          alt={p.hero_image_alt ?? p.title}
          width={480}
          height={360}
          sizes="(max-width: 900px) 50vw, 300px"
          className="aspect-[4/3] w-full bg-[#F1F3F7] object-cover"
        />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center bg-[#F1F3F7] px-3 text-center text-[12px] text-[#6B7280]">
          {p.category}
        </div>
      )}
      <div className="flex grow flex-col px-3.5 py-3">
        {p.is_starter_pick && <Chip tone="green">Starter pick</Chip>}
        <h3 className={`${p.is_starter_pick ? "mt-2" : ""} line-clamp-2 text-[13px] leading-[18px] font-[650]`}>
          <Link href={href} className="text-heading hover:text-primary">
            {p.title}
          </Link>
        </h3>
        <div className="mt-[3px] text-[11px] text-[#6B7280]">{meta}</div>
        {p.short_reason && (
          <div className="mt-1.5 line-clamp-2 text-[11px] text-[#6B7280]">{p.short_reason}</div>
        )}
        <div className="grow" />
        {/* Turnkey is never "from USD …". Terms and lead time vary by supplier. */}
        <div className="mt-2.5 text-[13px] font-[650] text-heading">Price on enquiry</div>
        <div className="mt-0.5 text-[11px] text-[#6B7280]">
          {p.lead_time_days ? `About ${p.lead_time_days} days` : "Lead time quoted per project"}
        </div>
        <div className="mt-2.5 flex gap-[7px]">
          <Link
            href={withParams("/turnkey-projects/new", { project_id: p.project_id })}
            className="grow rounded-control border border-[#CBD2DC] bg-white px-2.5 py-1.5 text-center text-[12px] font-semibold text-[#374151] hover:bg-[#F8F9FB]"
          >
            Enquire
          </Link>
          <Link href={href} className="px-2 py-1.5 text-[12px] font-semibold text-primary">
            View
          </Link>
        </div>
      </div>
    </article>
  );
}

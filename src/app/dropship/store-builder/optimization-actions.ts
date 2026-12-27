"use server";
import { getViewer } from "@/lib/viewer";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readDraft, type Draft } from "@/lib/store-builder";
import { photoAllowed } from "@/lib/store-marketing";
import { readPosts } from "@/lib/promotion-calendar";
import {
  approvedChange,
  validTarget,
  publishedMatch,
  type Target,
  type Snapshot,
  type Item,
  type Approval,
} from "@/lib/optimization-edit";
import { designHistory, changeVersion } from "./history/actions";
import {
  suggestCopy,
  requestSearchText,
  requestSeries,
} from "./content-actions";
import { suggestDesign } from "./hosted-actions";
import { readSuggestion } from "@/lib/store-seo";
import { readCampaign } from "@/lib/store-campaign";
import { plain } from "@/lib/studio-content";

const changed =
  "The account, saved version or eligible products changed. Reload Store Builder before trying again.";
const calendarMissing =
  "Choose a season with a saved campaign for this product. You can create one in Promote → Campaign planner.";
type Result = { error: string } | { snapshot: Snapshot };
type Rpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{
  error: unknown;
  data: { version?: number; revision?: number; posts?: unknown } | null;
}>;
async function load(t: Target) {
  if (!validTarget(t)) throw Error();
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1 || t.scope !== user.id + ":" + orgIds[0])
    throw Error();
  const { saved, off } = await savedStore(supabase);
  if (off || saved?.can_edit !== true || saved.revision !== t.revision)
    throw Error();
  const draft = readDraft(saved.draft);
  const ids = draft.productIds;
  if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
    throw Error();
  const rows = await builderRows(supabase, saved, new Set(ids));
  const items: Item[] = ids.map((id) => {
    const entry = rows?.find(
      (r) => r.status.eligible && r.row.product_id === id && r.offer?.id === id,
    );
    const p = entry?.offer;
    if (!entry || !p || !photoAllowed(p.image) || !draft.prices[id])
      throw Error();
    return {
      id,
      title: p.title,
      image: p.image,
      description: p.description,
      category: entry.row.category ?? "",
      priceCents: draft.prices[id],
    };
  });
  const item = publishedMatch(saved.published, t.title, items);
  if (!item) throw Error();
  const rpc: Rpc = (name, args) =>
    (supabase as unknown as { rpc: Rpc }).rpc(name, args);
  const snapshot: Snapshot = { target: t, draft, item, version: 0, posts: [] };
  if (t.tactic === "social") {
    const { data, error } = await rpc("ds_studio_calendar", {
      p_product: item.id,
      p_season: t.season,
      p_version: 0,
      p_posts: null,
    });
    if (error || !data || !Number.isSafeInteger(data.version)) throw Error();
    if (data.version) {
      const posts = readPosts(data.posts);
      if (!posts) throw Error();
      snapshot.version = data.version;
      snapshot.posts = posts;
    }
  }
  return { snapshot, rpc };
}
export async function previewOptimization(t: Target): Promise<Result> {
  try {
    const { snapshot } = await load(t);
    if (
      t.tactic === "social" &&
      !snapshot.posts.some((p) => p.channel !== "homepage")
    )
      return { error: calendarMissing };
    if (t.tactic !== "social" && !snapshot.draft.design)
      return {
        error:
          "Save a theme in the website editor before changing this design.",
      };
    return { snapshot };
  } catch {
    return { error: changed };
  }
}
export async function generateOptimization(
  t: Target,
  slot: number,
  version: number,
): Promise<{ text: string } | { error: string }> {
  try {
    const { snapshot: s } = await load(t);
    if (
      version !== s.version ||
      !Number.isInteger(slot) ||
      (t.tactic !== "social" && slot !== 0)
    )
      return { error: changed };
    let text: string | undefined;
    if (t.tactic === "social") {
      const post = s.posts[slot];
      if (!post || post.channel === "homepage")
        return { error: calendarMissing };
      const r = await requestSeries(
        s.item.id,
        0,
        0,
        t.season,
        7,
        "Write a short caption about one verified everyday use. Invite a question about the product.",
      );
      if ("error" in r)
        return { error: r.error || "Campaign suggestion unavailable." };
      if (Array.isArray(r.series)) text = readCampaign(r.series[slot])?.caption;
    } else if (t.tactic === "search") {
      const r = await requestSearchText(s.item.id);
      if ("error" in r)
        return { error: r.error || "Search suggestion unavailable." };
      text = readSuggestion(r.seo)?.description;
    } else if (t.tactic === "intro") {
      const r = await suggestDesign(
        s.draft.name,
        s.draft.country,
        "Write a short catalogue introduction as the headline. Use one plain sentence. Do not add offers or product claims.",
      );
      if (!r.ok) return { error: r.message };
      text = r.headline;
    } else if (t.tactic === "use" || t.tactic === "scan") {
      const r = await suggestCopy(
        s.item.id,
        t.tactic === "use" ? "Practical" : "Simple",
      );
      if ("error" in r) return { error: r.error };
      text = r.description;
    }
    if (!text || !plain(text, 800))
      return {
        error: "No valid suggestion returned. Edit the proposed text instead.",
      };
    const current = (await load(t)).snapshot;
    if (
      current.version !== s.version ||
      JSON.stringify(current.item) !== JSON.stringify(s.item)
    )
      return { error: changed };
    return { text };
  } catch {
    return {
      error:
        "The AI suggestion could not be verified. Keep your existing text or reload.",
    };
  }
}
type Saved =
  { error: string } | { revision: number; draft: Draft; version: number };
export async function approveOptimization(a: Approval): Promise<Saved> {
  try {
    if (a?.approved !== true)
      return { error: "Review the change and confirm your approval." };
    const { snapshot: s, rpc } = await load(a.target);
    const next = approvedChange(s, a);
    if (!next) return { error: changed };
    const revision = s.target.revision;
    if (s.target.tactic === "social") {
      const { error, data } = await rpc("ds_studio_calendar", {
        p_product: s.item.id,
        p_season: s.target.season,
        p_version: s.version,
        p_posts: next.posts,
      });
      if (error || data?.version !== s.version + 1)
        return {
          error:
            "The campaign could not be saved. Reopen the preview to check its version.",
        };
      return { revision, version: data.version, draft: s.draft };
    }
    const { error, data } = await rpc("ds_store_save", {
      p_draft: next.draft,
      p_revision: revision,
    });
    if (error || data?.revision !== revision + 1)
      return {
        error:
          "Could not confirm the draft save. Reload and check design history.",
      };
    return { revision: data.revision, version: 0, draft: next.draft };
  } catch {
    return {
      error:
        "Could not confirm the change. Reload to check your saved version and My Products.",
    };
  }
}
export async function rollbackOptimization(
  t: Target,
  confirmed: boolean,
): Promise<Saved> {
  try {
    if (confirmed !== true || !validTarget(t) || t.tactic === "social")
      return { error: changed };
    const { data } = await designHistory();
    const old = data?.past.find((v) => v.revision === t.revision);
    if (
      !data ||
      data.scope !== t.scope ||
      data.current.revision !== t.revision + 1 ||
      !old
    )
      return { error: changed };
    const result = await changeVersion({
      op: "restore",
      revision: data.current.revision,
      scope: data.scope,
      target: old.revision,
      previous: old.label,
      label: "",
    });
    if (result.revision !== t.revision + 2)
      return { error: result.error || changed };
    const { snapshot } = await load({ ...t, revision: result.revision });
    return { draft: snapshot.draft, revision: result.revision, version: 0 };
  } catch {
    return {
      error: "Could not confirm the restore. Reload and check design history.",
    };
  }
}

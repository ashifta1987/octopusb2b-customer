"use server";
import { getViewer } from "@/lib/viewer";
import { prepareCampaign } from "./campaign-actions";
import { preparePromotion } from "./promotion-actions";
import { requestSeries } from "./content-actions";
import {
  isSeason,
  readPosts,
  schedule,
  day,
  type Season,
  type Post,
} from "@/lib/promotion-calendar";
import { photoAllowed } from "@/lib/store-marketing";
import { validId } from "@/lib/studio-content";
import type { Draft } from "@/lib/store-builder";
import type { HostedItem } from "@/lib/hosted-store";
import type { Selection } from "@/lib/store-campaign";

export type Context = {
  draft: Draft;
  product: string;
  seen: Pick<HostedItem, "title" | "priceCents" | "image">;
  selection?: Selection;
  season: Season;
};
type Operation =
  | { op: "load" }
  | { op: "save"; owner: string; version: number; posts: Post[] }
  | { op: "check"; owner: string }
  | {
      op: "generate";
      owner: string;
      start: string;
      days: number;
      brief: string;
    };
type Result =
  | { error: string }
  | { owner: string; version?: number; posts?: Post[]; checkedAt: string };
export async function planner(ctx: Context, input: Operation): Promise<Result> {
  try {
    const { draft, product, seen, selection, season } = ctx;
    if (
      !validId(product) ||
      !isSeason(season) ||
      !seen?.image ||
      !photoAllowed(seen.image)
    )
      return { error: "Check your selected product and photo." };
    const { user, orgIds, supabase } = await getViewer();
    if (!user || orgIds.length !== 1)
      return { error: "Sign in with one merchant account." };
    const owner = user.id + ":" + orgIds[0];
    if (input.op !== "load" && input.owner !== owner)
      return { error: "Account changed. Reload the planner." };
    const check = () =>
      selection
        ? prepareCampaign(draft, product, seen, selection)
        : preparePromotion(draft, product, undefined, seen);
    const checked = await check();
    if ("error" in checked) return checked;
    const { checkedAt } = checked;
    if (input.op === "check") return { owner, checkedAt };
    if (input.op === "generate") {
      if (!day(input.start) || ![7, 14, 28].includes(input.days))
        return { error: "Choose your dates." };
      const r = await requestSeries(
        product,
        selection?.slot ?? 0,
        selection?.version ?? 0,
        season,
        input.days,
        input.brief,
      );
      if ("error" in r)
        return { error: r.error || "Could not generate a plan." };
      const posts = schedule(input.start, input.days, r.series);
      if (!posts)
        return {
          error: "The generated copy needs review. Try another direction.",
        };
      const after = await check();
      if ("error" in after) return after;
      return { owner, posts, checkedAt: after.checkedAt };
    }
    if (input.op !== "save" && input.op !== "load") throw Error();
    const save = input.op === "save";
    const posts = save ? readPosts(input.posts) : null;
    if (
      save &&
      (!posts || !Number.isSafeInteger(input.version) || input.version < 0)
    )
      return { error: "Review dates and captions before saving." };
    const client = supabase as unknown as {
      rpc: (
        n: string,
        p: Record<string, unknown>,
      ) => Promise<{
        data: { version: number; posts?: unknown };
        error: unknown;
      }>;
    };
    const { data, error } = await client.rpc("ds_studio_calendar", {
      p_product: product,
      p_season: season,
      p_version: save ? input.version : 0,
      p_posts: posts,
    });
    if (
      error ||
      !Number.isSafeInteger(data?.version) ||
      data.version < 0 ||
      (save && data.version !== input.version + 1)
    )
      throw Error();
    const saved = !save && data.version ? readPosts(data.posts) : undefined;
    if (!save && data.version && !saved)
      return {
        error: "Unable to validate this calendar. No changes were made.",
      };
    return { owner, checkedAt, version: data.version, posts: saved };
  } catch {
    return {
      error:
        "Could not confirm the calendar. Reload to check for another edit.",
    };
  }
}

"use server";

import { builderRows, savedStore } from "@/lib/builder-catalogue";
import { addImport } from "@/components/catalogue/import-action";
import { currentKyc } from "@/lib/current-kyc";
import { adminLink } from "@/lib/shopify-links";
import { readDsChannels } from "@/lib/untyped";
import { getViewer } from "@/lib/viewer";
import { readDraft, selectedOffers, storeError, type Draft } from "@/lib/store-builder";
import { listingFor, shopPrice, shopifyProblem } from "@/lib/store-shopify";

type Failed = { ok: false; message: string; conflict: boolean };

/** The ds_store_* functions find the company, role and stock themselves, so nothing about them is sent from the browser. */
async function call(name: "ds_store_save", args: object, fallback: string): Promise<{ ok: true; data: Record<string, unknown> } | Failed> {
  const { supabase, user } = await getViewer();
  if (!user) return { ok: false, conflict: false, message: "Sign in again to continue." };
  const client = supabase as unknown as { rpc(name: string, args: object): PromiseLike<{ data: Record<string, unknown> | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc(name, args);
  if (!error && data) return { ok: true, data };
  if (error) console.error("[store-builder]", name, error.message);
  return { ok: false, conflict: /^STORE_CHANGED/.test(error?.message ?? ""), message: storeError(error?.message ?? "", fallback) };
}

export async function saveDraft(draft: Draft, revision: number): Promise<{ ok: true; revision: number } | Failed> {
  const r = await call("ds_store_save", { p_draft: draft, p_revision: revision }, "Your changes could not be saved.");
  return r.ok ? { ok: true, revision: Number(r.data.revision) } : r;
}

type Obj = Record<string, unknown>;
export type ShopItem = { id: string; priceMinor: number; linked: boolean };
export type ShopReview =
  | { state: "ready"; shop: string; adminUrl: string; currency: string; exponent: number; items: ShopItem[] }
  | { state: "none" | "several" | "unverified" | "other" | "no-rate" | "failed" };
export type ShopSent = { ok: false; message: string } | { ok: true; queued: string[]; already: number; blocked: { id: string; reason: string }[] };

/** The one connected Shopify store and the saved prices in its currency. Reads only. */
async function shopifyStore(ids: string[]) {
  const { supabase, user, orgIds } = await getViewer();
  if (!user || orgIds.length !== 1 || !ids.length || ids.length > 100) return { review: { state: "failed" } as ShopReview };
  const db = supabase as unknown as { rpc(name: string, args?: object): PromiseLike<{ data: Obj | null; error: { message: string } | null }> };
  const [channels, saved, pricing, company] = await Promise.all([
    db.rpc("ds_channels_page"), db.rpc("ds_store_get"), db.rpc("ds_pricing_get"),
    supabase.from("organizations").select("kyc_status,kyc_valid_until,archived_at").eq("id", orgIds[0]).maybeSingle()
      .returns<{ kyc_status: string; kyc_valid_until: string | null; archived_at: string | null } | null>(),
  ]);
  if (channels.error || saved.error || pricing.error || !saved.data || !pricing.data || company.error) return { review: { state: "failed" } as ShopReview };
  const active = readDsChannels(channels.data as never).connections.filter(c => c.status === "active");
  if (active.length !== 1) return { review: { state: active.length ? "several" : "none" } as ShopReview };
  const adminUrl = adminLink(active[0]);
  if (!adminUrl) return { review: { state: "other" } as ShopReview };
  if (currentKyc(company.data) !== "verified") return { review: { state: "unverified" } as ShopReview };

  const picks = selectedOffers(saved.data.my_products);
  if (ids.some(id => !picks.has(id))) return { review: { state: "failed" } as ShopReview };
  const draft = readDraft(saved.data.draft);
  const currency = String(pricing.data.currency ?? ""), exponent = Number(pricing.data.currency_exponent), rate = Number((pricing.data.fx as Obj | null)?.rate);
  if (!currency || !Number.isInteger(exponent) || !(rate > 0)) return { review: { state: "no-rate" } as ShopReview };
  const items: ShopItem[] = [];
  for (const id of new Set(ids)) {
    const priceMinor = draft.productIds.includes(id) ? shopPrice(draft.prices[id] ?? 0, rate, exponent) : null;
    if (priceMinor == null) return { review: { state: "failed" } as ShopReview };
    const listing = await db.rpc("ds_listing_get", { p_product_id: id });
    if (listing.error) return { review: { state: "failed" } as ShopReview };
    items.push({ id, priceMinor, linked: !!listing.data?.link });
  }
  return { db, review: { state: "ready", shop: active[0].shop!, adminUrl, currency, exponent, items } as ShopReview };
}

export async function reviewShopify(ids: string[]): Promise<ShopReview> {
  return (await shopifyStore(ids)).review;
}

/**
 * Sends the reviewed products as drafts. `seen` is what the merchant was shown: a different store or price stops it.
 * Products already in Shopify are skipped, because sending one again as a draft would take it off sale.
 */
export async function sendToShopify(seen: { shop: string; currency: string; items: ShopItem[] }, key: string): Promise<ShopSent> {
  const { db, review } = await shopifyStore(seen.items.map(i => i.id));
  if (!db || review.state !== "ready") return { ok: false, message: "Your Shopify store could not be checked. Nothing was sent." };
  if (review.shop !== seen.shop || review.currency !== seen.currency || JSON.stringify(review.items) !== JSON.stringify(seen.items))
    return { ok: false, message: "Your store or prices changed. Check them again before sending." };
  const fresh = review.items.filter(i => !i.linked);
  if (!fresh.length) return { ok: false, message: "These products are already in Shopify." };
  const refuse = (message: string): ShopSent => {
    console.error("[store-builder] shopify", message);
    return { ok: false, message: shopifyProblem(message) };
  };

  const blocked: { id: string; reason: string }[] = [], ready: string[] = [];
  for (const { id, priceMinor } of fresh) {
    const state = await db.rpc("ds_listing_get", { p_product_id: id });
    if (state.error) return refuse(state.error.message);
    if (!state.data) { blocked.push({ id, reason: shopifyProblem("NOT_AVAILABLE") }); continue; }
    const saved = await db.rpc("ds_listing_save", { p_product_id: id, p_listing: listingFor(state.data, priceMinor) });
    if (saved.error) return refuse(saved.error.message);
    if (saved.data?.ok !== true) blocked.push({ id, reason: shopifyProblem(String(saved.data?.code ?? "")) }); else ready.push(id);
  }
  if (!ready.length) return { ok: true, queued: [], already: 0, blocked };
  const sent = await db.rpc("ds_push_enqueue", { p_product_ids: ready, p_options: { publish_as: "draft" }, p_confirm_below_min: [], p_request_key: key });
  if (sent.error) return refuse(sent.error.message);
  for (const b of (sent.data?.blocked ?? []) as Obj[]) blocked.push({ id: String(b.product_id), reason: shopifyProblem(String(b.code ?? b.error_code ?? "")) });
  return { ok: true, queued: ready.filter(id => !blocked.some(b => b.id === id)), already: Number(sent.data?.already_queued ?? 0), blocked };
}

// The client appends to the latest draft through its existing revision-aware save queue.
export async function prepareStoreProduct(id: string): Promise<string | null> {
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1 || typeof id !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))
    return "Check your account and product access.";
  const before = await savedStore(supabase);
  if (!before.saved?.can_edit) return "You need permission to edit this store.";
  const form = new FormData();
  form.set("product", id);
  const result = await addImport("", form);
  if (result === "access") return "Check your verification and dropshipping access.";
  const { saved } = await savedStore(supabase);
  const row = saved?.can_edit ? (await builderRows(supabase, saved, new Set([id])))?.[0] : null;
  if (!row?.status.eligible) {
    const reason = row?.status.label || "Check the listing, photo and available stock";
    return (result === "added" ? "Saved to My Products. " : "") + "Not added to the store. " + reason + ".";
  }
  return null;
}

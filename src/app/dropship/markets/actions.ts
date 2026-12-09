"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Save the merchant's selling countries.
 *
 * `set_dropship_markets` has always allowed a merchant to set their own
 * countries — it only refuses when an account manager has locked them — but
 * the portal never offered the control, so every merchant sat on whatever
 * staff had assigned (all of them: AE). This is that control.
 *
 * The backend is the authority on what is supported and whether the account
 * is locked; this action does not re-implement either check, it just turns
 * the backend's errors into something a buyer can read.
 */
export async function saveMarkets(_prev: FormState, form: FormData): Promise<FormState> {
  const countries = form
    .getAll("country")
    .map((c) => String(c).trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));

  if (countries.length === 0) {
    return { ok: false, message: "Choose at least one country to sell to." };
  }

  const supabase = await createClient();
  const { error } = await rpc(supabase, "set_dropship_markets", { p_countries: countries });

  if (error) {
    const raw = error.message ?? "";
    if (raw.includes("MARKETS_LOCKED")) {
      return {
        ok: false,
        message: "Your account manager has locked your selling countries. Ask them to change them for you.",
      };
    }
    if (raw.includes("MARKET_UNSUPPORTED")) {
      const code = raw.match(/\b([A-Z]{2})\b is not in/)?.[1];
      return {
        ok: false,
        message: code
          ? `${code} is not one of the countries Octopus ships to yet. Ask us to open it.`
          : "One of those countries is not one Octopus ships to yet.",
      };
    }
    if (raw.includes("MARKETS_EMPTY")) {
      return { ok: false, message: "Choose at least one country to sell to." };
    }
    if (raw.includes("FORBIDDEN")) {
      return { ok: false, message: "Dropshipping is not switched on for your account yet." };
    }
    console.error("[markets] set_dropship_markets failed:", raw);
    return { ok: false, message: "That did not save. Try again, or ask Support." };
  }

  // The catalogue, the product pages and the dashboard all read the markets.
  revalidatePath("/dropship/markets");
  revalidatePath("/dropship-catalogue");
  revalidatePath("/");

  return { ok: true, message: `Saved. You now sell to ${countries.length} ${countries.length === 1 ? "country" : "countries"}.` };
}

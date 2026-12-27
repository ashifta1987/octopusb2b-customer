"use server";
import { getViewer } from "@/lib/viewer";
import { readStats, type Stats } from "@/lib/store-traffic";
export async function loadInsights(
  days: number,
): Promise<Stats | { error: string }> {
  try {
    if (![7, 30, 90].includes(days)) throw Error();
    const { user, supabase, orgIds } = await getViewer();
    if (!user || orgIds.length !== 1)
      return {
        error: "Sign in to one merchant account to view its analytics.",
      };
    const client = supabase as unknown as {
      rpc: (
        name: string,
        input: object,
      ) => Promise<{ error: unknown; data: unknown }>;
    };
    const { data, error } = await client.rpc("ds_studio_insights", {
      p_days: days,
    });
    if (error) throw Error();
    const state = (data as { status?: string })?.status;
    if (state === "unpublished")
      return {
        error:
          "Publish a catalogue to start measuring public traffic. Private previews are excluded.",
      };
    if (state === "unavailable")
      return {
        error:
          "No active public catalogue. Check your published selection and availability in My Products.",
      };
    const stats = readStats(data, days);
    if (stats) return stats;
  } catch {}
  return { error: "Analytics unavailable. Check store access and try again." };
}

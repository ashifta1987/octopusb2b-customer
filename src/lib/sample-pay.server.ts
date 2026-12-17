import { appUrl } from "@/lib/hosts";
import type { OnlineCheckout } from "@/lib/pay-online";

// An enabled provider row alone cannot establish that HQ can start a session.
export async function samplePaymentReady(request = fetch): Promise<boolean> {
  if (process.env.SAMPLE_HOSTED_PAYMENTS_ENABLED !== "true") return false;
  try {
    const response = await request(appUrl("hq", "/api/v1/payments/sample-checkout"), {
      method: "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    });
    return response.status === 200 && (await response.json())?.available === true;
  } catch {
    return false;
  }
}

/**
 * Asks HQ to open an online checkout for one of the merchant's unpaid sample
 * orders. HQ holds the provider credentials; we pass the merchant's own
 * session token so HQ can verify the order is theirs.
 */
export async function startSampleOnlineCheckout(accessToken: string, storeOrderId: string, returnUrl: string): Promise<OnlineCheckout> {
  if (process.env.SAMPLE_HOSTED_PAYMENTS_ENABLED !== "true") return {ok:false,code:"unavailable",message:"Hosted checkout is disabled during sandbox testing."};
  try {
    const r = await fetch(appUrl("hq", "/api/v1/payments/sample-checkout"), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ storeOrderId, returnUrl }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await r.json().catch(() => ({}))) as {
      redirectUrl?: string; error?: string; code?: string; paid?: boolean; surchargeCents?: number;
      hosted?: Extract<OnlineCheckout, { ok: true }>["hosted"];
    };
    if (r.ok && j.redirectUrl) return { ok: true, redirectUrl: j.redirectUrl, surchargeCents: j.surchargeCents ?? 0, hosted: j.hosted ?? null };
    return { ok: false, code: j.paid ? "paid" : j.code ?? "failed", message: j.error ?? "Online checkout could not be started. Nothing was charged." };
  } catch {
    return { ok: false, code: "failed", message: "Online checkout could not be started. Nothing was charged." };
  }
}


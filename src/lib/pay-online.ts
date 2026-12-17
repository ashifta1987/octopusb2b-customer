"use client";

/**
 * Hands a merchant to the payment provider's hosted page.
 *
 * The server (HQ) creates the provider session and tells us how to open it:
 * either a plain URL, or — for Airwallex — the intent + client_secret for
 * its Hosted Payment Page, opened with the provider's own SDK so the card
 * form never runs on our pages. Nothing here moves money; the provider's
 * webhook settles the order.
 */
export type OnlineCheckout = {
  ok: true;
  redirectUrl: string;
  surchargeCents?: number;
  hosted?: { kind: "airwallex-hpp"; env: "sandbox" | "prod"; intentId: string; clientSecret: string; currency: string } | null;
} | { ok: false; code?: string; message: string };

export async function goToHostedPayment(c: Extract<OnlineCheckout, { ok: true }>, opts: { successUrl: string; cancelUrl: string; country?: string; email?: string | null }) {
  if (c.hosted?.kind === "airwallex-hpp") {
    const { init } = await import("@airwallex/components-sdk");
    const { payments } = await init({ env: c.hosted.env, enabledElements: ["payments"] });
    if (!payments) throw new Error("payments element unavailable");
    await payments.redirectToCheckout({
      env: c.hosted.env,
      mode: "payment",
      intent_id: c.hosted.intentId,
      client_secret: c.hosted.clientSecret,
      currency: c.hosted.currency,
      ...(opts.country ? { country_code: opts.country } : {}),
      ...(opts.email ? { shopper_email: opts.email } : {}),
      successUrl: opts.successUrl,
      cancelUrl: opts.cancelUrl,
      methods: ["card"],
      appearance: { variables: { colorBrand: "#0B3A75" } },
    });
    return;
  }
  window.location.assign(c.redirectUrl);
}

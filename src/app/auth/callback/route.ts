import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Google and the email sign-in link both land here.
 *
 * The redirect back must be built from the host the BROWSER asked for, not
 * from request.url. Behind Vercel's proxy request.url carries the internal
 * deployment host, so `new URL(request.url).origin` can be
 * octopusb2b-customer-xxxx.vercel.app even when the visitor is on
 * app.hostoctopus.com. The session cookie is set for the host they are
 * actually on, so redirecting to the other one lands them on an origin where
 * their brand-new cookie does not apply — they arrive signed out, which looks
 * exactly like "Google sign-in is broken".
 *
 * x-forwarded-host is what the browser asked for. It is set by Vercel's proxy,
 * not by the client, so it can be trusted here; it is only ever used to build
 * a redirect back to this same site, never to reach anything else.
 */
function siteOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host");
  if (!host) return url.origin;
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/** Only our own paths, so ?next= cannot send anyone to another site. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = siteOrigin(request);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    console.error("[auth/callback] code exchange failed:", error.message);
    return NextResponse.redirect(`${origin}/sign-in?error=${encodeURIComponent(error.message)}`);
  }

  // Supabase sends these when it refuses the request, e.g. a redirect URL that
  // is not on the project's allow-list. Surfacing it beats a bare "auth".
  const err = searchParams.get("error_description") ?? searchParams.get("error");
  if (err) console.error("[auth/callback] provider returned an error:", err);
  return NextResponse.redirect(`${origin}/sign-in?error=${encodeURIComponent(err ?? "no_code")}`);
}

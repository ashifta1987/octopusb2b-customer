import { recordBrowser } from "@/lib/record-browser";
import {workspace} from "@/lib/customer-workspace";
import { destination, signInRetry } from "@/lib/account-security";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { openAccount } from "@/app/account/open-account";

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

/**
 * Signing in is all it takes to use the app, so a user who arrives without an
 * organisation is given one here.
 *
 * It has to happen somewhere, because every customer-facing table is scoped
 * to an organisation in its RLS policy — without one the app is a set of
 * empty screens. Doing it on the way in means nobody is ever stopped by a
 * company form; the registered name and tax number are collected in Settings,
 * before the first order, which is where they matter.
 *
 * Never blocks the sign-in. If it fails the person still lands signed in, and
 * the fallback state on each screen offers the same one click.
 */
async function ensureAccount(supabase: Awaited<ReturnType<typeof createClient>>) {
  try {
    const { data, error } = await rpc(supabase, "my_org_ids");
    if (error) {
      console.error("[auth/callback] my_org_ids failed:", error.message);
      return;
    }
    if ((data ?? []).length > 0) return;
    const direct=await workspace(supabase,"invitations");
    if(direct.data?.length || direct.error)return "/account/invitations";
    const invites = await rpc(supabase, "ds_team_invites_for_me");
    if (Array.isArray(invites.data) && invites.data.length) return "/account/invitations";
    const result = await openAccount();
    if (result && !result.ok) console.error("[auth/callback] could not open an account:", result.message);
  } catch (e) {
    console.error("[auth/callback] account setup threw:", e instanceof Error ? e.message : e);
  }
}

/** Only our own paths, so ?next= cannot send anyone to another site. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/octo";
  // Dashboard sign-in links use the same home as a fresh login.
  if (/^\/dashboard\/?(?:[?#]|$)/.test(raw)) return "/octo";
  return raw;
}

/** Checks shared by every sign-in method once a session exists. */
async function finish(supabase: Awaited<ReturnType<typeof createClient>>, origin: string, next: string) {
  const {data:level,error:levelError}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if(levelError || (level.nextLevel==="aal2" && level.currentLevel!=="aal2")){
    return NextResponse.redirect(origin+"/verify-account?next="+encodeURIComponent(next));
  }
  if(!await recordBrowser())console.error("[security] Sign-in history unavailable");
  const invitation = await ensureAccount(supabase);
  return NextResponse.redirect(`${origin}${invitation ?? next}`);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = siteOrigin(request);
  const code = searchParams.get("code");
  const next = destination(safeNext(searchParams.get("next")));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return finish(supabase, origin, next);
    console.error("[auth/callback] code exchange failed:", error.message);
    return NextResponse.redirect(signInRetry(origin, next, error.message));
  }

  // An emailed code is checked in the browser, which then comes here with its session. The session is verified, not assumed.
  if (searchParams.get("verified") === "1") {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) return finish(supabase, origin, next);
  }

  // Supabase sends these when it refuses the request, e.g. a redirect URL that
  // is not on the project's allow-list. Surfacing it beats a bare "auth".
  const err = searchParams.get("error_description") ?? searchParams.get("error");
  if (err) console.error("[auth/callback] provider returned an error:", err);
  return NextResponse.redirect(signInRetry(origin, next, err));
}

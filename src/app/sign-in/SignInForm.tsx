"use client";
import { useEffect, useState } from "react";
import { priceCheckerReturn } from "@/lib/price-checker-return";
import type { entryContext } from "./entry";
import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

/** The four-colour Google mark. Google's branding rules require the real
 *  logo on a "Continue with Google" button, not a generic icon or none. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.6c0-1.6-.1-3.2-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z"
      />
      <path fill="#FBBC05" d="M10.4 28.7a14.6 14.6 0 010-9.4l-7.8-6.1a24 24 0 000 21.6l7.8-6.1z" />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.3-8.7 2.3-6.4 0-11.7-3.7-13.6-8.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

const googleButton =
  "flex w-full items-center justify-center gap-2.5 min-h-12! rounded-lg border border-slate-300 bg-white px-4 py-[11px] text-[14px] font-semibold text-[#374151] " +
  "hover:bg-[#F8F9FB] enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60";

export function SignInForm({entry, googleOnly=false, resume=null}: {entry: ReturnType<typeof entryContext>; googleOnly?: boolean; resume?: string | null}) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | "code" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [redirectTo, setRedirectTo] = useState<string | undefined>();

  /* /auth/callback sends people back here with ?error=… when a sign-in cannot
     be completed — most often because the redirect URL is not on the Supabase
     project's allow-list. Without this the page looked identical to a fresh
     visit, so a failed Google sign-in gave no clue at all.

     ?next=… is carried through to the callback, which validates it, so someone
     sent here from a page they wanted lands back on it rather than the
     dashboard. Read from window.location rather than useSearchParams: that
     hook would force this whole page behind a Suspense boundary. */
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const e = p.get("error");
    if (e === "no_code" || /expired|otp_expired/i.test(e ?? "")) {
      setError(
        "This link is invalid or expired. Request a new link and open only the latest email in this browser.",
      );
    } else if (/code verifier|code challenge|pkce/i.test(e ?? "")) {
      if (!resume) setError(googleOnly
        ? "This sign-in expired. Continue with Google in this tab to return to your selection."
        : "Start again in this browser. For email sign-in, open only the newest link.");
    } else if (e) {
      setError("Sign-in failed. Please try again or contact support if the problem continues.");
    }
    const next = priceCheckerReturn(p.get("next"), window.location.hash);
    setRedirectTo(
      `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
    );
  }, [googleOnly, resume]);

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setBusy(null);
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function google() {
    setError(null);
    setBusy("google");
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });

      if (error) {
        setError(error.message);
        setBusy(null);
      }
    } catch {
      setBusy(null);
      setError("Could not open Google. Check your connection and try again.");
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy("email");
    setError(null);
    const address = email.trim();
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) setError(error.message);
      else setSentTo(address);
    } catch {
      setError("Could not request a link. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  /* The link only works in the browser that asked for it. The code works anywhere, so someone who reads
     email on a phone can finish signing in here. The callback then runs the usual account and MFA checks. */
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo || !redirectTo) return;
    setBusy("code");
    setError(null);
    try {
      const { error } = await createClient().auth.verifyOtp({ email: sentTo, token: code.trim(), type: "email" });
      if (!error) {
        const url = new URL(redirectTo);
        url.searchParams.set("verified", "1");
        window.location.assign(url.href);
        return;
      }
      setError("That code is wrong or has expired. Use the code from the newest email, or request another.");
    } catch {
      setError("Could not check the code. Check your connection and try again.");
    }
    setBusy(null);
  }

  return (
    <section aria-labelledby="sign-in-title" data-service={entry?.kind} className="entry-panel">
      <div className="entry-brand">
        <a href="https://www.hostoctopus.com/" aria-label="Octopus B2B homepage">
        <Image
          src="/octopus-b2b-logo.jpg"
          alt="Octopus B2B — Global Sourcing, Simplified"
          width={1280}
          height={338}
          preload
          unoptimized
          className="h-auto w-44 max-w-full"
        />
        </a>
        {entry && <span>{entry.label}</span>}
      </div>
      <div className="entry-body">
        {entry && <div className="entry-context">
          <div className="entry-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
              <path d={entry.kind === "sourcing" ? "M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4" : entry.kind === "turnkey" ? "M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8M7 9h10" : "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"}/>
            </svg>
          </div>
          <h2>{entry.title}</h2>
          {entry.detail && <strong>{entry.detail}</strong>}
          <p>{entry.copy}</p>
        </div>}
        <div className="entry-action">
          <h1 id="sign-in-title">{sentTo ? "Check your email" : entry ? "Sign in to continue" : "Sign in"}</h1>
          {!sentTo && <p className="mb-5 mt-1 text-sm text-slate-600">{resume
            ? "You’re already signed in here. Resume checkout or choose another Google account."
            : googleOnly ? "Use your Google account. Nothing is submitted automatically." : "New here? Signing in creates a free account."}</p>}
      <div className="space-y-5 wrap-anywhere">
        {resume && !busy && (
          <a className="flex min-h-12 w-full items-center justify-center rounded-full bg-navy px-4 py-3 font-semibold text-white" href={resume}>
            Resume sample checkout
          </a>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-control border border-[#F4C7CD] bg-[#FDF2F3] px-3.5 py-2.5 text-[13px] text-red-800"
          >
            {error}
          </p>
        )}

        {sentTo ? (
          /* Naming the address is the point: a typo is the usual reason a link
           never arrives, and the old screen gave no way to notice or retry. */
          <div role="status">
            <div className="rounded-card border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3.5 text-[13.5px] leading-5 text-[#166534]">
              <strong className="font-semibold">Check your inbox.</strong> A sign-in link is on its way to{" "}
              <span className="font-semibold break-all">{sentTo}</span>. Open the newest link in this browser
              on this device.
            </div>
            <form onSubmit={verifyCode} aria-busy={busy === "code"} className="mt-4">
              <label htmlFor="email-code" className="mb-1.5 block text-[14px] font-semibold text-heading">
                Reading email on another device?
              </label>
              <p id="email-code-help" className="mb-2 text-[13px] leading-5 text-slate-600">If the email shows a code, enter it here instead of opening the link.</p>
              <input
                id="email-code"
                aria-describedby="email-code-help"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,10}"
                title="The code is 6 to 10 digits"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="w-full rounded-control border border-[#CBD2DC] px-3 min-h-12 py-2.5 text-base tracking-[.2em] focus:border-primary"
              />
              <button
                type="submit"
                disabled={busy !== null}
                className="mt-3 flex w-full items-center justify-center min-h-12! rounded-full bg-navy px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy === "code" ? "Checking…" : "Sign in with code"}
              </button>
            </form>
            <button
              type="button"
              onClick={() => { setSentTo(null); setCode(""); setError(null); }}
              className="mt-2 min-h-11 cursor-pointer text-sm font-semibold text-primary hover:text-primary-hover"
            >
              Use a different address
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={google}
              disabled={busy !== null || !redirectTo}
              className={googleButton}
            >
              {busy === "google" ? (
                "Opening Google…"
              ) : (
                <>
                  <GoogleMark />
                  Continue with Google
                </>
              )}
            </button>

            {!googleOnly && <><div className="my-5 flex items-center gap-3 text-[12px] text-slate-600">
              <span className="h-px flex-1 bg-line" />
              or use email
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={magicLink} aria-busy={busy === "email"}>
              <label htmlFor="email" className="mb-1.5 block text-[14px] font-semibold text-heading">
                Email address
              </label>
              <input
                id="email"
                type="email"
                disabled={busy !== null || !redirectTo}
                required
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-control border border-[#CBD2DC] px-3 min-h-12 py-2.5 text-base focus:border-primary"
              />
              <button
                type="submit"
                disabled={busy !== null || !redirectTo}
                className="mt-4 flex w-full items-center justify-center min-h-12! rounded-full bg-navy px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy === "email" ? "Sending…" : "Email me a sign-in link"}
              </button>
            </form></>}
          </>
        )}

        <p className="text-center text-[13px] leading-5 text-slate-600">
          By continuing, you agree to our{" "}
          <Link href="https://www.hostoctopus.com/legal/terms" className="font-semibold text-primary underline underline-offset-2">
            Terms
          </Link>
          .
        </p>
      </div>
        </div>
      </div>
      <a className="entry-back" href={entry?.back ?? "https://www.hostoctopus.com/"}>
        <span aria-hidden="true">←</span> {entry?.backLabel ?? "Back to website"}
      </a>
    </section>
  );
}

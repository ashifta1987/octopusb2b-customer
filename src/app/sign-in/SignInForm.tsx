"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

/** The four-colour Google mark. Google's branding rules require the real
 *  logo on a "Continue with Google" button, not a generic icon or none. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.2-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z" />
      <path fill="#FBBC05" d="M10.4 28.7a14.6 14.6 0 010-9.4l-7.8-6.1a24 24 0 000 21.6l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.3-8.7 2.3-6.4 0-11.7-3.7-13.6-8.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

const pill =
  "flex w-full items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-white px-4 py-[11px] text-[14px] font-semibold text-[#374151] " +
  "hover:bg-[#F8F9FB] disabled:cursor-not-allowed disabled:opacity-60";

export function SignInForm() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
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
      setError("This link is invalid or expired. Request a new link and open only the latest email in this browser.");
    } else if (/code verifier|code challenge|pkce/i.test(e ?? "")) {
      setError("We could not verify this sign-in. Start again here and finish in the same browser on this device. For email, use only the newest link.");
    } else if (e) {
      setError("Sign-in failed. Please try again or contact support if the problem continues.");
    }
    const next = p.get("next");
    setRedirectTo(
      `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
    );
  }, []);

  async function google() {
    setError(null);
    setBusy("google");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    // On success the browser leaves for Google, so busy is never cleared.
    if (error) {
      setError(error.message);
      setBusy(null);
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy("email");
    setError(null);
    const address = email.trim();
    const { error } = await createClient().auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: redirectTo },
    });
    setBusy(null);
    if (error) setError(error.message);
    else setSentTo(address);
  }

  return (
    <div className="w-full max-w-[480px] rounded-2xl border border-line border-t-4 border-t-navy bg-white p-6 sm:p-8">
      <h1 className="text-[28px] leading-9 font-bold text-heading">Sign in or create your account</h1>
      <p className="mt-2 text-[14px] leading-[21px] text-[#6B7280]">
        Any Google account works, personal or work. New here? The same button creates your free
        account.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-control border border-[#F4C7CD] bg-[#FDF2F3] px-3.5 py-2.5 text-[13px] text-danger"
        >
          {error}
        </p>
      )}

      {sentTo ? (
        /* Naming the address is the point: a typo is the usual reason a link
           never arrives, and the old screen gave no way to notice or retry. */
        <div className="mt-6" role="status">
          <div className="rounded-card border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3.5 text-[13.5px] leading-5 text-[#166534]">
            <strong className="font-semibold">Check your inbox.</strong> A sign-in link is on its
            way to <span className="font-semibold break-all">{sentTo}</span>. Open the newest link in this browser on this device.
          </div>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="mt-3 text-[13px] font-semibold text-primary hover:text-primary-hover"
          >
            Use a different address
          </button>
        </div>
      ) : (
        <>
          <button type="button" onClick={google} disabled={busy !== null} className={`mt-6 ${pill}`}>
            {busy === "google" ? (
              "Opening Google…"
            ) : (
              <>
                <GoogleMark />
                Continue with Google
              </>
            )}
          </button>

          <div className="my-[18px] flex items-center gap-3 text-[12px] text-[#9AA3AF]">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={magicLink}>
            <label htmlFor="email" className="mb-1.5 block text-[14px] font-semibold text-heading">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full rounded-control border border-[#CBD2DC] px-3 py-2.5 text-[14px] outline-none focus:border-primary"
            />
            <button type="submit" disabled={busy !== null} className="mt-2.5 flex w-full items-center justify-center rounded-full bg-navy px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
              {busy === "email" ? "Sending…" : "Continue with email"}
            </button>
          </form>
        </>
      )}

      <p className="mt-4 text-[12px] leading-[18px] text-[#6B7280]">
        By continuing you agree to our{" "}
        <Link href="/terms" className="font-medium text-primary hover:text-primary-hover">
          Terms
        </Link>
        . We only use your Google name, email and photo.
      </p>

      <div className="mt-[18px] flex gap-2.5 rounded-card bg-[#DBEAFE] px-3.5 py-3 text-[13.5px] leading-5 text-[#1D4ED8]">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          className="mt-0.5 shrink-0"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
        <span>
          You do not need a company to browse, price, pool, sample or dropship. Company name and tax
          number are asked for once, before your first order, because they go on the invoice and
          the customs paperwork.
        </span>
      </div>
    </div>
  );
}

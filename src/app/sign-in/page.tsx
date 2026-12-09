"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* /auth/callback redirects here with ?error=… when a sign-in cannot be
     completed — most often because the redirect URL is not on the Supabase
     project's allow-list. Without this the page looked identical to a fresh
     visit, so a failed Google sign-in gave no clue at all. Read from
     window.location rather than useSearchParams: this page is prerendered and
     useSearchParams would force it behind a Suspense boundary. */
  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("error");
    if (e) setError(e === "no_code" ? "That sign-in link has expired. Please try again." : e);
  }, []);

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  async function google() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) setError(error.message);
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy p-6">
      <div className="w-full max-w-[400px] rounded-card bg-white p-8">
        <div className="mb-1 text-center text-[18px] font-bold text-navy">
          OCTOPUS<span className="text-primary">B2B</span>
        </div>
        <p className="mb-6 text-center text-[12.5px] text-[#6B7280]">
          Global sourcing, simplified.
        </p>

        <button
          onClick={google}
          className="mb-4 w-full rounded-control border border-line px-4 py-2.5 text-[13.5px] font-semibold text-heading hover:border-primary"
        >
          Continue with Google
        </button>

        <div className="mb-4 flex items-center gap-3 text-[11px] text-[#9AA1AE]">
          <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
        </div>

        {sent ? (
          <p className="rounded-control bg-[#DCFCE7] p-3 text-center text-[13px] text-[#166534]">
            Check your inbox for the sign-in link.
          </p>
        ) : (
          <form onSubmit={magicLink}>
            <label htmlFor="email" className="mb-1.5 block text-[12px] font-semibold text-heading">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="mb-3 w-full rounded-control border border-line px-3 py-2.5 text-[13.5px] outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-control bg-primary px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              {busy ? "Sending…" : "Email me a sign-in link"}
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-[12px] text-danger">{error}</p>}

        <p className="mt-5 text-center text-[11.5px] leading-relaxed text-[#6B7280]">
          Anyone can sign up with a personal email — a company is not required.
          You can browse the catalogues without an account.
        </p>
      </div>
    </div>
  );
}

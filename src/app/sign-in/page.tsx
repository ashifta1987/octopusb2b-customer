import {headers} from 'next/headers';
import {rehearsalEnabled,zayadPath} from '@/lib/zayad-preview';
import { entryContext } from "./entry";
import type { Metadata } from "next";
import { getUser } from "@/lib/viewer";
import { isSampleCheckout, verifiedSampleReturn } from "@/lib/sample-route";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = {
  title: "Sign in — Octopus B2B",
  description: "Sign in to Octopus B2B, or create a free account with Google or an email link.",
};

export default async function SignInPage({searchParams}: {searchParams: Promise<{provider?:string; next?:string; error?:string}>}) {
  const {provider, next, error} = await searchParams;
  if(next===zayadPath&&!provider&&rehearsalEnabled(process.env,(await headers()).get('host'))){
    return <main className="mx-auto flex min-h-dvh max-w-lg items-center px-4 py-8">
      <section className="w-full space-y-4 rounded-2xl border border-line bg-white p-6 sm:p-8">
        <p className="text-sm font-semibold text-blue-800">OctopusB2B · Zayad sandbox</p>
        <h1 className="text-2xl font-bold">Demo merchant sign-in</h1>
        <p className="text-sm text-slate-600">Use the staging account and password. Live checkout is off.</p>
        {error&&<p role="alert" className="text-sm text-red-800">Could not sign in. Check your staging credentials.</p>}
        <form method="post" action="/api/merchant-sandbox/demo-session" className="space-y-4">
          <label className="block text-sm font-semibold">Demo email
            <input type="email" name="email" required autoComplete="username" className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-3 text-base"/></label>
          <label className="block text-sm font-semibold">Staging password
            <input type="password" autoComplete="current-password" name="password" required maxLength={256} className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-3 text-base"/></label>
          <button className="w-full rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white">Sign in to sandbox</button>
        </form>
        <a className="block text-sm underline" href="/sign-in">Other sign-in options</a>
      </section>
    </main>;
  }
  const sample = typeof next === "string" && isSampleCheckout(next.split("?")[0]);
  // A second tab can finish Google sign-in while this tab holds a stale callback.
  // Offer a normal GET to the validated selection. Checkout still enforces Google and MFA.
  const selection = error === "pkce" ? verifiedSampleReturn(next) : null;
  const resume = selection && await getUser() ? selection : null;
  const request = typeof next === "string" && ["/rfq", "/turnkey-projects/new"].includes(next.split("?")[0]);
  return (
    <main className="flex min-h-dvh items-center justify-center entry-page bg-page px-4 py-6 sm:p-8">
      <SignInForm entry={entryContext(next)} googleOnly={sample || request || provider==="google"} resume={resume} />
    </main>
  );
}

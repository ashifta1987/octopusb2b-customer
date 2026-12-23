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

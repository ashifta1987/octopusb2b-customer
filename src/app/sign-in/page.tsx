import type { Metadata } from "next";
import { isSampleCheckout } from "@/lib/sample-route";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = {
  title: "Sign in — Octopus B2B",
  description: "Sign in to Octopus B2B, or create a free account with Google or an email link.",
};

export default async function SignInPage({searchParams}: {searchParams: Promise<{provider?:string; next?:string}>}) {
  const {provider, next} = await searchParams;
  const sample = typeof next === "string" && isSampleCheckout(next.split("?")[0]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#eff5fb] px-4 py-6 sm:p-8">
      <SignInForm googleOnly={sample || provider==="google"} sample={sample} />
    </main>
  );
}

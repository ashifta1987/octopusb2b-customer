import type { Metadata } from "next";
import { Sidebar } from "@/components/shell/Sidebar";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = {
  title: "Sign in — Octopus B2B",
  description: "Sign in to Octopus B2B, or create a free account with any Google address.",
};

/**
 * The sign-in screen keeps the app's own sidebar, as the design board has it.
 * That puts the Octopus B2B logo on the page, and it leaves the catalogues one
 * click away — which the copy promises and a floating card on an empty navy
 * field did not deliver.
 */
export default function SignInPage() {
  return (
    <div className="flex min-h-screen bg-white">
      <Sidebar />
      <main className="customer-content bg-page flex min-w-0 flex-1 items-center justify-center px-6 py-10">
        <SignInForm />
      </main>
    </div>
  );
}

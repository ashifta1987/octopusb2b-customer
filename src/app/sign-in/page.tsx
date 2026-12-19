import type { Metadata } from "next";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = {
  title: "Sign in — Octopus B2B",
  description: "Sign in to Octopus B2B, or create a free account with Google or an email link.",
};

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-linear-to-br from-blue-50 via-page to-blue-100 px-4 py-6 sm:p-8">
      <SignInForm />
    </main>
  );
}

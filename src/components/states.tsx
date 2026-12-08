import Link from "next/link";
import { ButtonLink, EmptyState } from "@/components/catalogue/parts";

/** Signed out: one sentence, one action. Never an error. */
export function SignInState({ what }: { what: string }) {
  return (
    <EmptyState
      title={`Sign in to see ${what}.`}
      body="A personal email is enough — you do not need a company to sign up."
      action={{ label: "Sign in", href: "/sign-in" }}
    />
  );
}

/** Signed in with no organisation: BRIEF §4 — a short state, not an error. */
export function NoCompanyState({ what }: { what: string }) {
  return (
    <div className="mt-4 rounded-card border border-line bg-white p-4">
      <p className="text-[13px] font-semibold text-heading">
        {what} belong to a company account. Join your company or create one to continue.
      </p>
      <div className="mt-3 flex gap-2">
        <ButtonLink href="/settings" primary>
          Join or create a company
        </ButtonLink>
        <Link href="/catalogue" className="inline-flex h-9 items-center px-2 text-[13px] font-semibold text-primary">
          Keep browsing
        </Link>
      </div>
    </div>
  );
}

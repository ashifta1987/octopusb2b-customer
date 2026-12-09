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
        <ButtonLink href="/settings#company" primary>
          Join or create a company
        </ButtonLink>
        <Link href="/catalogue" className="inline-flex h-9 items-center px-2 text-[13px] font-semibold text-primary">
          Keep browsing
        </Link>
      </div>
    </div>
  );
}

/**
 * Dropship pages, signed in with no organisation. Dropship is switched on for
 * every organisation; dropship_merchant_org() is null only when the user has
 * no organisation at all. So the action is "join or create a company" —
 * never "dropship needs to be enabled".
 */
export function DropshipNoCompanyState() {
  return (
    <div className="mt-4 rounded-card border border-line bg-white p-4">
      <p className="text-[13px] font-semibold text-heading">
        Dropship stock and prices are shown to company accounts. Join or create a company to see them.
      </p>
      <div className="mt-3 flex gap-2">
        <ButtonLink href="/settings#company" primary>
          Join or create a company
        </ButtonLink>
        <Link href="/catalogue" className="inline-flex h-9 items-center px-2 text-[13px] font-semibold text-primary">
          Browse the sourcing catalogue
        </Link>
      </div>
    </div>
  );
}

/** Sign-in or no-company state for org-scoped screens, or null when the viewer may proceed. */
export function gateState(user: unknown, orgIds: string[], what: string, plural: string) {
  if (!user) return <SignInState what={what} />;
  if (orgIds.length === 0) return <NoCompanyState what={plural} />;
  return null;
}

import Link from "next/link";
import { ButtonLink, EmptyState } from "@/components/catalogue/parts";
import { ActionForm } from "@/components/forms";
import { openDropshipAccount } from "@/app/dropship/open-account";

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
 * Dropship pages, signed in with no organisation.
 *
 * Dropship does not require a company: one click opens a personal account.
 * It is still an organisation underneath, because every dropship row in the
 * database is scoped to one — but the person is not asked for a registered
 * name, country, phone and business type to get in. Those are asked for in
 * Settings before the first order, where they are genuinely needed.
 */
export function DropshipNoCompanyState() {
  return (
    <div className="mt-4 rounded-card border border-line bg-white p-4">
      <p className="text-[13px] font-semibold text-heading">
        Open your dropship account to see stock and prices.
      </p>
      <p className="mt-1 max-w-[560px] text-[13px] leading-5 text-[#6B7280]">
        No company needed — a personal account is enough. You can add a registered company name and
        tax number later in Settings; they are only asked for before your first order, because they
        go on the invoice and the customs paperwork.
      </p>
      <ActionForm action={openDropshipAccount} submit="Open my dropship account">
        <span className="sr-only">This opens a personal dropship account in your name.</span>
      </ActionForm>
      <div className="mt-3 flex gap-2 border-t border-line pt-3">
        <Link href="/settings#company" className="text-[13px] font-semibold text-primary">
          Set up a company account instead
        </Link>
        <span className="text-[13px] text-[#9AA3AF]">·</span>
        <Link href="/catalogue" className="text-[13px] font-semibold text-primary">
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

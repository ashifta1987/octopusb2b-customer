import {QuickActions} from "./QuickActions";
import {LiveBell} from "./LiveBell";
import Link from "next/link";
import { signOut } from "@/app/auth/actions";

export function TopBar({
  signInHref = "/sign-in",
  uid,
  compactMobile,
  badge,
  email,
  role,
  avatar,
  name,
}: {
  signInHref?: string;
  uid?:string;
  compactMobile?: boolean;
  badge?: { label: string; code: string } | null;
  email?: string | null;
  role?: string;
  avatar?: string | null;
  name?: string | null;
}) {
  const initials = (name ?? email)?.slice(0, 2).toUpperCase() ?? "—";
  const logout = (
    <form action={signOut}>
      <button
        type="submit"
        className="rounded-button border border-line px-2.5 py-1.5 text-[12px] font-semibold text-[#374151] hover:bg-[#F8F9FB]"
      >
        Sign out
      </button>
    </form>
  );
  return (
    <header data-compact={uid && email && compactMobile ? "" : undefined} className={uid
      ? "customer-header flex flex-wrap items-center gap-2 pl-16 lg:pl-5 lg:gap-2 xl:gap-4 border-b border-line bg-white pr-3 py-2.5"
      : "flex min-h-16 items-center gap-1 border-b border-line bg-white py-2 pl-16 pr-2 sm:gap-4 sm:pl-20 sm:pr-5"}>
      {uid ? <Link href="/octo" prefetch={false} aria-label="Octopus B2B home" className="hidden min-h-12 w-36 shrink-0 items-center lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/octopus-b2b-logo.jpg" alt="Octopus B2B" className="h-auto w-full" />
      </Link> : (
        <Link href="/octo" aria-label="Octopus B2B home" className="flex min-h-12 w-36 min-w-0 items-center sm:w-40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/octopus-b2b-logo.jpg" alt="Octopus B2B" className="guest-logo h-auto w-full" />
        </Link>
      )}

      <Link
        href="/search"
        aria-label="Search"
        className={uid
          ? "portal-search flex min-w-0 w-full order-last lg:order-none lg:flex-1 items-center gap-2 rounded-full border border-line bg-page px-2.5 py-2"
          : "ml-auto flex size-12 shrink-0 items-center justify-center gap-2 rounded-lg sm:h-11 sm:w-auto sm:max-w-3xl sm:flex-1 sm:border sm:border-line sm:bg-slate-50 sm:px-3"}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9AA1AE" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
        <span className={`flex-1 truncate text-[13px] text-[#6B7280] ${uid ? "" : "hidden sm:block"}`}>
          Search pages, products and orders…
        </span>
        {uid && <><kbd className="rounded-[5px] border border-[#D7D9E0] px-1.5 text-[11px] text-[#6B7280]">Ctrl</kbd>
        <kbd className="rounded-[5px] border border-[#D7D9E0] px-1.5 text-[11px] text-[#6B7280]">K</kbd></>}
      </Link>
      {uid && badge && (
        <span className="portal-badge inline-flex max-w-full items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <span className="whitespace-nowrap">{badge.label}</span>
          <strong className="break-all">{badge.code}</strong>
        </span>
      )}

      <QuickActions signedIn={!!uid}>
        <summary className="cursor-pointer list-none whitespace-nowrap rounded-full bg-primary px-3 py-2 text-sm font-semibold text-white">+ New ▾</summary>
        <div className="absolute right-0 top-full z-40 mt-1 w-52 max-h-[70dvh] overflow-y-auto rounded-md border border-blue-200 bg-white p-1 shadow-md">
          {[["/rfq","Request a quote"],["/sample","Order a sample"],["/brand/new","Brand project"],["/dropship/new","Dropship request"],["/turnkey-projects/new","Turnkey enquiry"],["/warehouse/shipment","Request shipment"],["/support/new","Support ticket"]].map(([href,label])=><Link key={href} prefetch={false} className="flex min-h-11 items-center rounded-md px-3 py-2 text-sm text-heading hover:bg-blue-50" href={href}>{label}</Link>)}
        </div>
      </QuickActions>

      <Link href="/cart" aria-label="Quote cart" className={uid ? "text-[#6B7280]" : "hidden size-12 place-items-center text-navy sm:grid"}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 4h2l2.4 11.2a2 2 0 002 1.6h7.7a2 2 0 002-1.6L21 7H6" />
          <circle cx="10" cy="20" r="1" /><circle cx="17" cy="20" r="1" />
        </svg>
      </Link>

      {uid && <LiveBell key={uid} uid={uid} />}

      {compactMobile && uid && email && (
        <>
          <button type="button" aria-label="My account" popoverTarget="mobile-account" className="grid place-items-center sm:hidden">
            <span className="grid size-9 place-items-center rounded-full bg-blue-50 text-sm font-bold uppercase text-blue-900">{initials}</span>
          </button>
          <div id="mobile-account" popover="auto" className="fixed inset-auto top-16 right-2 m-0 w-60 max-w-[94vw] rounded-xl border border-line bg-white p-4 text-sm text-navy shadow-lg sm:hidden">
            <strong className="block break-words">{name || email}</strong>
            {badge && <p className="my-2 break-words text-xs text-slate-600">{badge.label} · {badge.code}</p>}
            {logout}
          </div>
        </>
      )}
      <div className="portal-identity ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
        {email ? (
          <>
            {avatar ? (
              /* Google's CDN refuses hotlinks that carry a referrer, so it is
                 stripped. A plain img, not next/image: this is a third-party
                 avatar, there is nothing to optimise, and routing it through the
                 image optimiser would bill every page view for it. */
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatar}
                alt=""
                referrerPolicy="no-referrer"
                width={30}
                height={30}
                className="h-[30px] w-[30px] shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#E8F0FE] text-[11px] font-bold text-[#1A4FA8]">
                {initials}
              </span>
            )}
            <span className="hidden sm:block text-[12px] leading-tight">
              <span className="block max-w-36 truncate font-semibold text-heading">{name ?? email}</span>
              <span className="block text-[11px] text-[#6B7280]">{role ?? "My account"}</span>
            </span>
            {logout}
          </>
        ) : (
          <Link
            href={signInHref}
            className="rounded-button inline-flex min-h-12 items-center justify-center bg-primary px-3 sm:min-w-28 sm:px-6 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

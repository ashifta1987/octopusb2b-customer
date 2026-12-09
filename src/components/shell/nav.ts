/** `badge` names a live count in NavCounts — never a literal number. */
export type NavItem = { href: string; label: string; badge?: "requests" | "quotes" };
export type NavGroup = { group: string | null; items: NavItem[] };

/** Sidebar structure — matches the customer design exactly. */
export const NAV: NavGroup[] = [
  { group: null, items: [{ href: "/", label: "Dashboard" }] },
  {
    group: "CATALOGUE",
    items: [
      { href: "/catalogue", label: "Sourcing catalogue" },
      { href: "/dropship-catalogue", label: "Dropship catalogue" },
      { href: "/turnkey", label: "Turnkey catalogue" },
    ],
  },
  {
    group: "BUYING",
    items: [
      { href: "/requests", label: "Requests", badge: "requests" },
      { href: "/quotes", label: "Quotes", badge: "quotes" },
      { href: "/orders", label: "Orders" },
    ],
  },
  {
    group: "MY BUSINESS",
    items: [
      { href: "/dropship", label: "My dropship store" },
      { href: "/dropship/markets", label: "Selling countries" },
      { href: "/warehouse", label: "My stock (3PL)" },
      { href: "/turnkey-projects", label: "My turnkey projects" },
      { href: "/shipments", label: "My shipments" },
      { href: "/integrations", label: "My sales channels" },
    ],
  },
  {
    group: "SERVICES",
    items: [
      { href: "/pools", label: "MOQ pools" },
      { href: "/brand", label: "Make My Brand" },
      { href: "/visit-china", label: "Visit China" },
    ],
  },
  {
    group: "ACCOUNTS",
    items: [
      { href: "/wallet", label: "Wallet" },
      { href: "/invoices", label: "Invoices" },
      { href: "/plan", label: "Plan" },
      { href: "/support", label: "Support" },
    ],
  },
];

/** Which tab a route belongs to. The active tab must always match the page. */
export const SECTION: Record<string, { label: string; href: string }> = {
  "/": { label: "Dashboard", href: "/" },
  "/search": { label: "Dashboard", href: "/" },
  "/notifications": { label: "Dashboard", href: "/" },
  "/catalogue": { label: "Sourcing", href: "/catalogue" },
  "/product": { label: "Sourcing", href: "/catalogue" },
  "/cart": { label: "Sourcing", href: "/catalogue" },
  "/dropship-catalogue": { label: "Dropship", href: "/dropship-catalogue" },
  "/turnkey": { label: "Turnkey", href: "/turnkey" },
  "/requests": { label: "Requests", href: "/requests" },
  "/rfq": { label: "Requests", href: "/requests" },
  "/quotes": { label: "Quotes", href: "/quotes" },
  "/orders": { label: "Orders", href: "/orders" },
  "/shipments": { label: "My shipments", href: "/shipments" },
  "/wallet": { label: "Wallet", href: "/wallet" },
  "/pay": { label: "Wallet", href: "/wallet" },
  "/invoices": { label: "Invoices", href: "/invoices" },
  "/documents": { label: "Documents", href: "/documents" },
  "/plan": { label: "Plan", href: "/plan" },
  "/pools": { label: "MOQ pools", href: "/pools" },
  "/dropship": { label: "My store", href: "/dropship" },
  "/dropship/markets": { label: "My store", href: "/dropship" },
  "/warehouse": { label: "My stock", href: "/warehouse" },
  "/turnkey-projects": { label: "My projects", href: "/turnkey-projects" },
  "/brand": { label: "Make My Brand", href: "/brand" },
  "/integrations": { label: "My channels", href: "/integrations" },
  "/visit-china": { label: "Visit China", href: "/visit-china" },
  "/settings": { label: "Settings", href: "/settings" },
  "/support": { label: "Support", href: "/support" },
  "/help": { label: "Support", href: "/support" },
  "/terms": { label: "Settings", href: "/settings" },
  "/style": { label: "Buttons", href: "/style/buttons" },
};

/** Five pinned tabs; a page outside them opens as a sixth. */
export const PINNED = [
  { label: "Dashboard", href: "/" },
  { label: "Sourcing", href: "/catalogue" },
  { label: "Quotes", href: "/quotes" },
  { label: "Orders", href: "/orders" },
  { label: "Wallet", href: "/wallet" },
];

export function sectionFor(pathname: string) {
  const exact = SECTION[pathname];
  if (exact) return exact;
  const base = "/" + (pathname.split("/")[1] ?? "");
  return SECTION[base] ?? SECTION["/"];
}

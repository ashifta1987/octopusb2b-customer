export type NavItem = { href: string; label: string; badge?: string };
export type NavGroup = { group: string | null; items: NavItem[] };

/** Sidebar structure — matches the customer design exactly. */
export const NAV: NavGroup[] = [
  { group: null, items: [{ href: "/octo", label: "Ask Octo" }, { href: "/dashboard", label: "Dashboard" }] },
  {
    group: "CATALOGUE",
    items: [
      { href: "/products", label: "Sourcing catalogue" },
      { href: "/dropship-catalogue", label: "Dropship catalogue" },
      { href: "/turnkey", label: "Turnkey catalogue" },
    ],
  },
  {
    group: "BUYING",
    items: [
      { href: "/requests", label: "Requests" },
      { href: "/quotes", label: "Quotes" },
      { href: "/orders", label: "Orders" },
    ],
  },
  {
    group: "MY BUSINESS",
    items: [
      { href: "/dropship", label: "My dropship store" },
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
  "/": { label: "Ask Octo", href: "/octo" },
  "/search": { label: "Dashboard", href: "/dashboard" },
  "/notifications": { label: "Dashboard", href: "/dashboard" },
  "/products": { label: "Sourcing", href: "/products" },
  "/dashboard": { label: "Dashboard", href: "/dashboard" },
  "/cart": { label: "Sourcing", href: "/products" },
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
  "/dropship": { label: "My dropship store", href: "/dropship" },
  "/warehouse": { label: "My stock", href: "/warehouse" },
  "/turnkey-projects": { label: "My turnkey projects", href: "/turnkey-projects" },
  "/brand": { label: "Make My Brand", href: "/brand" },
  "/integrations": { label: "My sales channels", href: "/integrations" },
  "/visit-china": { label: "Visit China", href: "/visit-china" },
  "/verification": { label: "Business verification", href: "/verification" },
  "/settings": { label: "Settings", href: "/settings" },
  "/octo": { label: "Ask Octo", href: "/octo" },
  "/support": { label: "Support", href: "/support" },
  "/help": { label: "Support", href: "/support" },
  "/terms": { label: "Settings", href: "/settings" },
  "/style": { label: "Buttons", href: "/style/buttons" },
};

/** Pinned tabs followed by the current page when needed. */
export const PINNED = [
  SECTION["/octo"],
  { label: "Dashboard", href: "/dashboard" },
  { label: "Sourcing", href: "/products" },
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

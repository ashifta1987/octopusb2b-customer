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
      { href: "/documents", label: "Documents" },
      { href: "/settings", label: "Settings" },
      { href: "/plan", label: "Plan" },
      { href: "/support", label: "Support" },
    ],
  },
];

/** Which tab a route belongs to. The active tab must always match the page. */
export const SECTION: Record<string, { label: string; href: string }> = {
  "/": { label: "Ask Octo", href: "/octo" },
  "/search": { label: "Search", href: "/search" },
  "/notifications": { label: "Notifications", href: "/notifications" },
  "/products": { label: "Sourcing", href: "/products" },
  "/dashboard": { label: "Dashboard", href: "/dashboard" },
  "/cart": { label: "Quote cart", href: "/cart" },
  "/dropship-catalogue": { label: "Dropship", href: "/dropship-catalogue" },
  "/turnkey": { label: "Turnkey", href: "/turnkey" },
  "/requests": { label: "Requests", href: "/requests" },
  "/rfq": { label: "New RFQ", href: "/rfq" },
  "/quotes": { label: "Quotes", href: "/quotes" },
  "/orders": { label: "Orders", href: "/orders" },
  "/shipments": { label: "My shipments", href: "/shipments" },
  "/wallet": { label: "Wallet", href: "/wallet" },
  "/pay": { label: "Payment help", href: "/pay" },
  "/invoices": { label: "Invoices", href: "/invoices" },
  "/documents": { label: "Documents", href: "/documents" },
  "/plan": { label: "Plan", href: "/plan" },
  "/pools": { label: "MOQ pools", href: "/pools" },
  "/dropship": { label: "My store", href: "/dropship" },
  "/warehouse": { label: "My stock", href: "/warehouse" },
  "/turnkey-projects": { label: "My projects", href: "/turnkey-projects" },
  "/brand": { label: "Make My Brand", href: "/brand" },
  "/integrations": { label: "My channels", href: "/integrations" },
  "/visit-china": { label: "Visit China", href: "/visit-china" },
  "/settings": { label: "Settings", href: "/settings" },
  "/octo": { label: "Ask Octo", href: "/octo" },
  "/support": { label: "Support", href: "/support" },
  "/help": { label: "Help", href: "/help" },
  "/terms": { label: "Terms", href: "/terms" },
  "/shipping": { label: "Shipping guide", href: "/shipping" },
  "/refund": { label: "Refund", href: "/refund" },
  "/account/invitations": { label: "Invitations", href: "/account/invitations" },
  "/sign-in": { label: "Sign in", href: "/sign-in" },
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

// Resolve by a complete path segment so catalogue and workspace names cannot overlap.
const parentMenu: Record<string, string> = {
  "/cart": "/products", "/rfq": "/requests", "/pay": "/wallet",
  "/refund": "/wallet", "/shipping": "/shipments", "/help": "/support",
  "/terms": "/settings", "/account/invitations": "/settings",
};
export function menuFor(pathname: string) {
  const href = sectionFor(pathname).href;
  return parentMenu[href] ?? href;
}

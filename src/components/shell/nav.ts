export type NavItem = { href: string; label: string; badge?: string };
export type NavGroup = { group: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  { group: "Home", items: [
    { href: "/octo", label: "Ask Octo" },
    { href: "/dashboard", label: "Dashboard" },
  ] },
  { group: "Catalogues", items: [
    { href: "/sourcing", label: "Product sourcing" },
    { href: "/dropshipping", label: "Dropshipping" },
    { href: "/turnkey", label: "Business setup" },
  ] },
  { group: "Sourcing", items: [
    { href: "/cart", label: "Quote cart" },
    { href: "/requests", label: "Quote requests" },
    { href: "/quotes", label: "Quotes" },
    { href: "/sample", label: "Samples" },
    { href: "/pools", label: "Group buying" },
  ] },
  { group: "Commerce", items: [
    { href: "/orders", label: "Orders" },
    { href: "/orders/approvals", label: "Approvals & limits" },
    { href: "/dropship", label: "My Stores" },
    { href: "/dropship/stores", label: "AI Store Builder" },
    { href: "/dropship/pushed?tab=import", label: "My Products" },
    { href: "/dropship/connected-sites", label: "Connected websites" },
    { href: "/integrations", label: "Shopify" },
  ] },
  { group: "Manufacturing", items: [
    { href: "/brand/new", label: "Build your brand" },
    { href: "/brand", label: "Brand projects" },
    { href: "/turnkey-projects", label: "My setup projects" },
    { href: "/visit-china", label: "Visit China" },
  ] },
  { group: "Logistics", items: [
    { href: "/warehouse", label: "Warehouse" },
    { href: "/warehouse/shipment", label: "Request shipment" },
    { href: "/shipping", label: "Shipping" },
    { href: "/shipments", label: "Tracking" },
  ] },
  { group: "Finance", items: [
    { href: "/wallet", label: "Wallet" },
    { href: "/pay", label: "Payments" },
    { href: "/invoices", label: "Invoices" },
    { href: "/refund", label: "Refunds" },
  ] },
  { group: "Account", items: [
    { href: "/settings", label: "Settings" },
    { href: "/verification", label: "Account verification" },
    { href: "/settings/team", label: "Team" },
    { href: "/settings/security", label: "Security" },
    { href: "/plan", label: "Subscription" },
  ] },
  { group: "Support", items: [
    { href: "/support", label: "Support requests" },
    { href: "/help", label: "Help and FAQs" },
    { href: "/documents", label: "Documents" },
    { href: "/notifications", label: "Notifications" },
    { href: "/performance", label: "Performance" },
  ] },
];
const keywords: Record<string,string> = {
  "/verification": "kyc identity",
  "/wallet": "balance top up statement",
  "/pay": "payment due",
  "/shipments": "shipping calculator freight rates tracking",
  "/warehouse": "inbound stock inventory",
  "/requests": "rfq history",
  "/settings/team": "members invite invitations",
  "/dropship": "dropship stores overview",
  "/dropship/stores": "build my store with ai hosted studio website design",
  "/dropship/pushed?tab=import": "inventory listings import pricing",
  "/dropship/connected-sites": "independent website connected sites chatgpt claude gemini grok",
  "/turnkey": "turnkey projects",
  "/turnkey-projects": "turnkey enquiries",
  "/plan": "billing plan",
  "/support": "tickets help",
  "/cart": "rfq",
  "/sample": "samples",
};

export function matchesPage(item: NavItem, group: string | null, query: string) {
  const text = [item.label,group,item.href.replace(/[/-]/g," "),keywords[item.href]].join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => text.includes(word));
}

const modules = NAV.flatMap(g => g.items).sort((a,b)=>b.href.length-a.href.length);
export const SECTION: Record<string,{label:string;href:string}> = Object.fromEntries(modules.map(m=>[m.href,m]));
export const PINNED = ["/octo","/dashboard","/sourcing","/quotes","/orders","/wallet"].map(p=>SECTION[p]);
export function sectionFor(path:string) {
  const aliases:Record<string,string> = {"/dropship/pushed":"/dropship/pushed?tab=import","/dropship/store-builder":"/dropship/stores","/rfq":"/requests","/products":"/sourcing","/dropship-catalogue":"/dropshipping","/account/invitations":"/settings/team","/terms":"/settings","/verify-account":"/settings/security"};
  const first = Object.keys(aliases).find(k=>path===k||path.startsWith(k+"/"));
  if(first)return SECTION[aliases[first]];
  if(path==="/search")return {href:path,label:"Search"};
  return modules.find(m=>path===m.href||path.startsWith(m.href+"/")) ?? SECTION["/octo"];
}

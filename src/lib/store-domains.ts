import { isHostedStorePath, validHandle } from "./hosted-store.ts";

// Validate a DNS name, never accept a URL, credentials, IP literal or wildcard.
export function domainName(value: string) {
  const name = value.trim().toLowerCase().replace(/\.$/, "");
  if (!name || name.length > 253 || !/^[a-z0-9.-]+$/.test(name)) return null;
  const parts = name.split(".");
  if (parts.length < 2 || !/^[a-z]{2,63}$/.test(parts.at(-1)!) ||
      parts.some(p => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))) return null;
  const reserved = ["localhost","internal","local","invalid","test","example","onion","arpa","octopusb2b.com","hostoctopus.com","vercel.app"];
  return reserved.some(s => name === s || name.endsWith("." + s)) ? null : name;
}

// Only enable on a dedicated catalogue deployment after ownership and TLS checks.
// Missing setting = normal portal. An invalid or unknown mapping never serves the portal.
export function domainRoute(config: string | undefined, host: string, path: string, method: string) {
  if (config === undefined) return null;
  if (method !== "GET" && method !== "HEAD") return false;
  const name = domainName(host);
  if (!name) return false;
  try {
    const bindings: unknown = JSON.parse(config);
    if (!Array.isArray(bindings) || !bindings.length) return false;
    const routes = new Map<string,string>();
    for (const row of bindings) {
      if (typeof row?.domain !== "string" || row.domain !== domainName(row.domain) ||
          !validHandle(row.handle) || routes.has(row.domain)) return false;
      routes.set(row.domain, row.handle.toLowerCase());
    }
    const handle = routes.get(name);
    if (!handle) return false;
    const root = "/s/" + handle;
    if (path === "/") return root;
    if (!path.startsWith(root + "/") && path !== root) return false;
    if (isHostedStorePath(path)) return path;
    const media = path.slice(root.length);
    return media.startsWith("/media/") && media.endsWith(".webp") && validHandle(media.slice(7,-5)) ? path : false;
  } catch { return false; }
}

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { domainName, domainRoute } from "@/lib/store-domains";
import { isHostedStorePath } from "@/lib/hosted-store";
import { connectedSiteReturn, guestWebsite } from "@/lib/guest-website";
import { destination } from "@/lib/account-security";
import { checkoutReturn, isSampleCheckout } from "@/lib/sample-route";
import { customerBookmark, legacyRedirect } from "@/lib/mother-links";

/** Refreshes the Supabase session on every request.
 *
 *  A Server Component cannot write cookies, so when an access token expires
 *  the refreshed one has nowhere to go and the user is silently signed out.
 *  Middleware runs before the page, so it CAN write the new cookies back to
 *  the browser. Without this file the session dies after about an hour and
 *  every page falls back to its signed-out state.
 *
 * Verified factors require a second step before portal access. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const bindings = process.env.STORE_DOMAIN_ROUTES ?? (process.env.STORE_CATALOGUE_ONLY === "on" ? "" : undefined);
  const host = request.headers.get("host")?.replace(/:\d+$/, "") || "";
  const route = domainRoute(bindings, host, pathname, request.method);
  if (route === false) return new NextResponse(null, {status:404,headers:{"Cache-Control":"no-store"}});
  if (route) {
    const headers = new Headers(request.headers);
    headers.delete("cookie");
    headers.delete("authorization");
    // Only use the exact allowlisted hostname. Drop the entire incoming query.
    if (route !== pathname) return NextResponse.redirect(new URL(route, "https://" + domainName(host)),
      {status:307,headers:{"Cache-Control":"no-store"}});
    return NextResponse.next({request:{headers}});
  }
  // Never serve the signed-in portal on merchant domains. Domain ownership
  // and the host-to-website binding are checked again in the public page.
  const merchantHost=domainName(host);
  if(merchantHost && merchantHost!=="zayad.ygasoap.com"){
    if(!["GET","HEAD"].includes(request.method)||!/^\/(?:p\/(?:[1-9]|1[0-9]|20)|pages\/(?:about|faq|shipping|contact))?$/.test(pathname))
      return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
    const dest=request.nextUrl.clone();
    dest.pathname="/shop/domain"+(pathname==="/"?"":pathname);dest.search="";
    const safe=new Headers(request.headers);
    safe.delete("cookie");safe.delete("authorization");
    return NextResponse.rewrite(dest,{request:{headers:safe},headers:{"Cache-Control":"private, no-store"}});
  }
  if(/^\/shop\/[a-z0-9-]{3,60}(?:\/p\/(?:[1-9]|1[0-9]|20)|\/pages\/(?:about|faq|shipping|contact))?$/.test(pathname))
    return ["GET","HEAD"].includes(request.method)?NextResponse.next():new NextResponse(null,{status:405});
  if (pathname.endsWith(".webp") && (pathname.startsWith("/s/") || pathname.startsWith("/api/studio-media/"))) return NextResponse.next();
  // Public merchant sites are read-only and use an anonymous database projection.
  if (["GET","HEAD"].includes(request.method) && isHostedStorePath(pathname)) return NextResponse.next();
  if (request.method === "GET" || request.method === "HEAD") {
    // Retired onboarding links must not carry product or private-stock parameters into a new workflow.
    if (pathname === "/dropship/new" || pathname === "/dropship/stores") {
      const start = pathname === "/dropship/stores" && request.nextUrl.searchParams.get("start") === "1";
      return NextResponse.redirect(new URL(start ? "/dropship/connected-sites/build" : "/dropshipping", request.url), 307);
    }
    const canonical=pathname.replace(/^\/products(?=\/|$)/,"/sourcing").replace(/^\/dropship-catalogue(?=\/|$)/,"/dropshipping");
    if(canonical!==pathname){
      const url=request.nextUrl.clone();
      url.pathname=canonical;
      return NextResponse.redirect(url,307);
    }
  }
  const bookmark = customerBookmark(request.method, request.nextUrl.hostname, pathname, search);
  if (bookmark) return NextResponse.redirect(bookmark, 307);
  const target = legacyRedirect(request.method, pathname, search);
  if (target) return NextResponse.redirect(new URL(target, request.url), 307);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Touching the user is what triggers the refresh and the Set-Cookie above.
  const {data:{user}}=await supabase.auth.getUser();
  const path=request.nextUrl.pathname;
  const query = request.nextUrl.searchParams;
  // Preserve the exact builder destination before the guest homepage redirect.
  const siteReturn = connectedSiteReturn(path, query, request.method);
  const builderEntry = path === "/dropship/connected-sites/build" && ["GET","HEAD"].includes(request.method);
  const previewEntry = process.env.VERCEL_ENV==="preview" && request.method==="GET" &&
      (path==="/dropship/stores" || path==="/dropship/store-builder") && !query.has("mcp");
  if (!user && (siteReturn || builderEntry || previewEntry)) {
    const login=new URL("/sign-in",request.url);
    login.searchParams.set("from","website");
    login.searchParams.set("next",siteReturn ?? (builderEntry ? path : path==="/dropship/store-builder"||query.get("start")==="1"?"/dropship/stores?start=1":"/dropship/stores"));
    const gate=NextResponse.redirect(login,303);
    gate.headers.set("Cache-Control","private, no-store");
    for (const cookie of response.cookies.getAll()) gate.cookies.set(cookie);
    return gate;
  }
  const guest = !user && guestWebsite(path, query, request.method);
  if (guest) {
    const redirect = NextResponse.redirect(guest, 307);
    redirect.headers.set("Cache-Control", "private, no-store");
    redirect.headers.set("Referrer-Policy", "no-referrer");
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  // Website sign-in works for returning customers too. The destination route
  // still enforces Google/MFA as appropriate for its own workflow.
  if (user && path === "/sign-in" && query.get("from") === "website" && !query.has("error") &&
      ["GET","HEAD"].includes(request.method)) {
    const target = new URL(destination(query.get("next")), request.url);
    if (target.origin === new URL(request.url).origin && !/^\/(sign-in|auth|api)(\/|$)/.test(target.pathname)) {
      const redirect = NextResponse.redirect(target, 303);
      redirect.headers.set("Cache-Control", "private, no-store");
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }
  // Keep a buyer on the requested workflow after authentication. Never forward auth or tracking parameters.
  {
    const fields = new Map<string,string[]>([
      ["/rfq", ["product","title","qty","targetUsd","country","city","term","category","notes"]],
      ["/brand/new", ["product"]], ["/pools", ["product","tab"]], ["/dropship/new", ["product","private"]],
      ["/documents", ["type"]],
      ["/integrations", []], ["/support", []], ["/shipments", []], ["/visit-china", []],
      ["/turnkey-projects/new", ["project_id"]],
      ["/warehouse", []], ["/sample", ["product"]], ["/wallet", []],
    ]);
    if (path === "/support/new" && ["qc","certification","factory-audit","pool"].includes(request.nextUrl.searchParams.get("topic") ?? "")) {
      fields.set(path, ["topic","product"]);
    }
    if (path === "/support/new" && request.nextUrl.searchParams.has("sample")) fields.set(path, ["sample","item"]);
    const trade = /^\/dropshipping\/[\w-]{1,128}$/.test(path) && request.nextUrl.searchParams.get("access")==="trade";
    const sample = isSampleCheckout(path);
    if (trade) fields.set(path, ["country"]);
    if (sample) fields.set(path, []);
    const allowed = fields.get(path);
    const googleRequired = allowed && !["/documents","/wallet","/warehouse","/support","/integrations","/shipments","/visit-china"].includes(path);
    let verified = !!user;
    if (user && googleRequired) {
      const {data} = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      verified = !!user.identities?.some(identity=>identity.provider==="google") &&
        !!data?.currentAuthenticationMethods?.some(method=>typeof method==="string" ? method==="oauth" : method.method==="oauth");
    }
    if (allowed && !verified) {
      if (!["GET","HEAD"].includes(request.method)) return new NextResponse(null,{status:403});
      const args = new URLSearchParams();
      for (const key of allowed) {
        const value = request.nextUrl.searchParams.get(key);
        if (value && value.length <= 350) args.set(key,value);
      }
      const signIn = request.nextUrl.clone();
      signIn.pathname = "/sign-in";
      signIn.search = "";
      if (googleRequired) signIn.searchParams.set("provider","google");
      signIn.searchParams.set("next", sample ? checkoutReturn(path, request.nextUrl.searchParams) : path + (args.size ? "?" + args.toString() : ""));
      const gate = NextResponse.redirect(signIn,303);
      gate.headers.set("Cache-Control","private, no-store");
      gate.headers.set("Referrer-Policy","no-referrer");
      for (const cookie of response.cookies.getAll()) gate.cookies.set(cookie);
      return gate;
    }
  }
  // A receipt must be removed from the URL before the MFA redirect. The start handler only sets an HttpOnly cookie.
  if(user && path!=="/integrations/shopify/start" && path!=="/verify-account" && path!=="/auth/callback" && user.factors?.some(f=>f.status==="verified")){
    const {data}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if(data?.currentLevel!=="aal2"){
      const url=request.nextUrl.clone();
      url.pathname="/verify-account";
      url.search="";
      if(request.method==="GET")url.searchParams.set("next",path+request.nextUrl.search);
      const verify=NextResponse.redirect(url,303);
      for(const cookie of response.cookies.getAll())verify.cookies.set(cookie);
      return verify;
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/s/:handle/media/:path*",
    "/api/studio-media/:path*",
    "/((?!_next/static|_next/image|favicon.ico|shopify-guide\\.mp4$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};



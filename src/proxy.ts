import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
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
  if (request.method === "GET" || request.method === "HEAD") {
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
  // Keep a buyer on the requested workflow after authentication. Never forward auth or tracking parameters.
  if (!user && (request.method === "GET" || request.method === "HEAD")) {
    const fields = new Map<string,string[]>([
      ["/rfq", ["product","title","qty","targetUsd","country","city","term","category","notes"]],
      ["/brand/new", ["product"]], ["/pools", ["product","tab"]], ["/dropship/new", ["product","private"]],
      ["/documents", ["type"]], ["/dropshipping", ["q"]], ["/dropship-catalogue", []],
      ["/turnkey-projects/new", ["project_id"]],
      ["/warehouse", []], ["/sample", ["product"]], ["/wallet", []],
    ]);
    if (path === "/support/new" && ["qc","certification","factory-audit","pool"].includes(request.nextUrl.searchParams.get("topic") ?? "")) {
      fields.set(path, ["topic","product"]);
    }
    if (/^\/dropshipping\/[\w-]{1,128}$/.test(path)) fields.set(path, ["country"]);
    const allowed = fields.get(path);
    if (allowed) {
      const args = new URLSearchParams();
      for (const key of allowed) {
        const value = request.nextUrl.searchParams.get(key);
        if (value && value.length <= 350) args.set(key,value);
      }
      const signIn = request.nextUrl.clone();
      signIn.pathname = "/sign-in";
      signIn.search = "";
      signIn.searchParams.set("next", path + (args.size ? "?" + args.toString() : ""));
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
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};

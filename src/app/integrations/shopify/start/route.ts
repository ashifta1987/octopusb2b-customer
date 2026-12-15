import { NextRequest, NextResponse } from 'next/server';

// Keep the short-lived receipt out of sign-in links, markup and OAuth callbacks.
export function GET(request: NextRequest) {
  const shop = request.nextUrl.searchParams.get('shop')?.toLowerCase() ?? '';
  const receipt = request.nextUrl.searchParams.get('receipt') ?? '';
  const valid = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) && shop.length <= 255 && !!receipt && receipt.length <= 1024;
  const res = NextResponse.redirect(new URL(valid ? '/integrations/shopify' : '/integrations/shopify?failed=1',request.nextUrl),303);
  res.headers.set('Cache-Control','private, no-store');
  res.headers.set('Referrer-Policy','no-referrer');
  if (valid) res.cookies.set('__Host-shopify-link', JSON.stringify({shop,receipt}), {
    httpOnly:true, secure:true, sameSite:'lax', path:'/', maxAge:900,
  });
  return res;
}

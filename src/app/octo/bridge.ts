// `host` is the Mother (HQ) host for this environment — callers take it from lib/hosts.ts (appHost("hq", env)).
// The mother app reads Supabase SSR cookies. Delegate only the short-lived
// access token, never the browser's cookie header or its refresh credentials.
export function requestForOcto(
  env: string | undefined,
  url: string | undefined,
  session: { access_token: string; expires_at?: number },
  id: string | null,
  message: string,
  host: string,
) {
  const production = env === "production";
  const ref = production ? "qrawnqpxvtjmgncxmffu" : "ydbxqrizjxpduqbgnwxg";
  if (url?.replace(/\/$/, "") !== "https://" + ref + ".supabase.co")
    throw Error("Wrong environment");
  const encoded = Buffer.from(
    JSON.stringify({
      access_token: session.access_token,
      expires_at: session.expires_at,
      refresh_token: "",
    }),
  ).toString("base64url");
  return new Request("https://" + host + "/api/assistant/reply", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(65000),
    headers: {
      "Content-Type": "application/json",
      Cookie: "sb-" + ref + "-auth-token=base64-" + encoded,
    },
    body: JSON.stringify({
      message,
      session_id: id,
      channel: "page",
      page: "/octo",
    }),
  });
}

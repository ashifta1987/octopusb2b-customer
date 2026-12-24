/**
 * Runs the store builder on this computer with no live database, account or carrier call.
 *   1. In the main app's repo: node supabase/tests/dropship-stores.test.mjs --serve   (the store functions, in memory)
 *   2. Here: node qa/store-builder-local.cjs   then open http://localhost:4325/start
 * It answers the portal's own requests with the two products on the live dropshipping catalogue on 24 Dec 2026.
 * Delivery prices were copied that day: cable from the website, soap dispenser (UAE only) from the staging connector.
 */
const http = require("node:http");
const path = require("node:path");
const PORTAL = 4324, STUB = 4325, STORES = "http://127.0.0.1:4326/", api = "http://127.0.0.1:" + STUB;

if (process.env.STORE_BUILDER_HOOK) {
  // Loaded inside Next: send the HQ price request to the stand-in instead of the internet.
  const real = globalThis.fetch;
  globalThis.fetch = (input, init) => /\/api\/v1\/shipping-trial\/batch$/.test(String(input?.url ?? input)) ? real(api + "/rates", init) : real(input, init);
} else {
  const uid = "00000000-0000-4000-8000-000000000001";
  const user = { id: uid, email: "preview@example.invalid", role: "authenticated", aud: "authenticated", app_metadata: {}, user_metadata: { full_name: "Local preview" }, identities: [], created_at: "2026-12-24T00:00:00Z" };
  const cable = "20da11fe-2bae-4e40-becb-48dc5790bbe7", soap = "652ac5a5-272d-48ec-be57-e8c40b98fa54";
  const media = "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/";
  const row = { stock_status: "in_stock", only_for_you: false, min_order_qty: 1, processing_cents: 25, has_battery: false, restricted_flags: {}, variants: [], routes: [], specs: {}, model_no: "" };
  const rows = [
    { ...row, product_id: soap, title: "Press type dishwashing Liquid storage box for cross border kitchen cleaning.", category: "Kitchen utensils", goods_cents: 20, weight_g: 350, dimensions_cm: { l: 24, w: 10.5, h: 9.8 }, images: [media + "d1fc1408-d835-4b8b-9e94-849fcf190b56.png"],
      description: "Press a sponge against the top tray to dispense dish soap. The separate side compartment keeps a scrubber within reach at the sink." },
    { ...row, product_id: cable, title: "USB-A to USB-C Braided Charging Cable, 1m, Aluminium Shell", category: "Cables & wires", goods_cents: 88, weight_g: 28, dimensions_cm: { l: 11, w: 11, h: 3 }, images: [media + "f5cca33a-bade-49b6-a249-b35b776f201e.jpg"],
      description: "48-strand nylon-braided USB-A to USB-C charge and data cable. Aluminium alloy connector housings with stepped strain-relief heads. 3.8mm outer diameter, copper conductors. Colours: black, grey, purple." },
  ];
  const rates = { [cable + "AE"]: ["OCT-SAV", 484, 5, 25], [cable + "GB"]: ["OCT-LGT", 295, 6, 15], [soap + "AE"]: ["OCT-STD", 832, null, null] };
  const stock = { [soap]: 5, [cable]: 50 };
  let shopify = true;
  const imported = new Set(), linked = new Set();
  const answers = {
    user: () => user, my_org_ids: () => [uid], is_staff: () => false, issue_shipping_trial: () => "local",
    customer_lists_v1: () => ({ saved: [], recent: [], revision: 0 }),
    organizations: () => [{ kyc_status: "verified", kyc_valid_until: null, buyer_code: "LOCAL", account_type: "company", archived_at: null }],
    org_members: () => [{ member_role: "owner" }],
    customer_catalogue_v1: a => ({ rows: a.p_page > 1 ? [] : rows, total: rows.length, page: 1, categories: [] }),
    public_offer_statuses: a => a.p_ids.filter(id => id in stock).map(id => ({ product_id: id, own_units: stock[id], qc_passed: null, ready_to_ship: true, samples_available: true })),
    // A stand-in Shopify store in AED. Open /shopify-off or /shopify-on on the stand-in's port to disconnect or connect it.
    ds_channels_page: () => ({ connections: shopify ? [{ id: uid, platform: "shopify", shop: "izzan-mart-test.myshopify.com", status: "active" }] : [] }),
    ds_pricing_get: () => ({ currency: "AED", currency_exponent: 2, fx: { rate: 3.6725 } }),
    ds_import_add: a => { a.p_product_ids.forEach(id => imported.add(id)); return { ok: true, added: a.p_product_ids.length }; },
    ds_listing_get: a => imported.has(a.p_product_id) ? { title: "x", image_urls: [], link: linked.has(a.p_product_id) ? { id: uid } : null, variants: [{ variant_id: uid, include: true, stock_status: "in_stock" }] } : null,
    ds_listing_save: a => { console.log("[stand-in] listing", a.p_product_id, a.p_listing.publish_as, a.p_listing.variants[0].price_minor); return { ok: true }; },
    ds_push_enqueue: a => {
      const sent = a.p_product_ids.filter(id => id !== soap); sent.forEach(id => linked.add(id));
      return { ok: true, queued: sent.length, already_queued: 0, blocked: a.p_product_ids.includes(soap) ? [{ product_id: soap, code: "BELOW_MIN" }] : [] };
    },
    rates: a => ({ results: a.parcels.map(({ id, parcel }) => {
      const r = rates[id + parcel.country];
      return { id, status: r ? 200 : 404, options: r ? [{ serviceCode: r[0], priceMinor: r[1], currency: "USD", source: "live", daysMin: r[2], daysMax: r[3] }] : [] };
    }) }),
  };
  http.createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    const key = req.url.split("?")[0].split("/").pop();
    if (key === "start") {
      const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
      const token = [{ typ: "JWT" }, { sub: uid, aal: "aal1", exp }, "local"].map(v => Buffer.from(JSON.stringify(v)).toString("base64url")).join(".");
      const session = "base64-" + Buffer.from(JSON.stringify({ access_token: token, refresh_token: "local", token_type: "bearer", expires_in: 30 * 86400, expires_at: exp, user })).toString("base64url");
      res.writeHead(302, { "Set-Cookie": "sb-127-auth-token=" + session + "; Path=/; SameSite=Lax", Location: "http://localhost:" + PORTAL + "/dropship/store-builder?country=AE" });
      return res.end();
    }
    if (key === "shopify-on" || key === "shopify-off") { shopify = key === "shopify-on"; return res.end(key); }
    if (key.startsWith("ds_store_")) {
      const r = await fetch(STORES + key, { method: "POST", body }).catch(() => null);
      res.writeHead(r?.status ?? 503, { "Content-Type": "application/json" });
      return res.end(r ? await r.text() : JSON.stringify({ message: "The local store database is not running." }));
    }
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*", "Access-Control-Allow-Methods": "*" });
    res.end(JSON.stringify(answers[key]?.(body ? JSON.parse(body) : {}) ?? []));
  }).listen(STUB, "127.0.0.1");

  const root = path.join(__dirname, "..");
  const child = require("node:child_process").spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", String(PORTAL)], {
    cwd: root, stdio: "inherit",
    env: { ...process.env, STORE_BUILDER_HOOK: "1", NODE_OPTIONS: "--require " + JSON.stringify(__filename), PORTAL_LOCAL_TEST: "1", NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-preview", NEXT_PUBLIC_SITE_URL: "http://localhost:" + PORTAL },
  });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
  child.on("exit", code => process.exit(code ?? 0));
}

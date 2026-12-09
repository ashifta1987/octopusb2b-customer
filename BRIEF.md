# Octopus B2B — Customer Portal: build brief

Paste this whole file to Antigravity as the project brief. It is the single source of truth.

---

## 0. Links and access

| What | Where |
|---|---|
| **Repository** | https://github.com/ashifta1987/octopusb2b-customer (private) |
| **Live app** | https://octopusb2b-customer.vercel.app |
| **Vercel project** | `octopusb2b-customer`, team `sanford1` (`prj_fIjFBylGtqK3W6d6wzXS8qAGxtO9`) |
| **Supabase (mother DB)** | `qrawnqpxvtjmgncxmffu` · https://qrawnqpxvtjmgncxmffu.supabase.co · region ap-south-1 |
| **Design — 54 screens** | `design/` in this repo — the HTML of every screen. See `design/README.md`. |
| **Model policy** | `MODELS.md` — which Antigravity model for which stage |
| **Types** | `src/lib/database.types.ts` — 363 tables, 1,198 function signatures |

Environment (already set in Vercel for production, preview and development):

```
NEXT_PUBLIC_SUPABASE_URL=https://qrawnqpxvtjmgncxmffu.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_FDDsjC-h7UxhWu0EGa2ymQ_JJzkqDac
```

---

## 1. The one rule

**The backend already exists and is complete.** 363 tables, 217 applied migrations, 1,198
functions, RLS on everything, real data. Your job is the front end.

Do not create a database. Do not create tables. Do not write migrations. Do not invent an API
or a `/api` route that duplicates one. **Never add a service-role key** — it bypasses every
security policy; needing it means you took a wrong turn.

If a screen needs data you cannot find, **stop and add it to `GAPS.md`**. Reporting a gap is
correct. Inventing a schema is not.

---

## 2. Stack

Next.js 16 (App Router) · TypeScript · Tailwind v4 · `@supabase/supabase-js` + `@supabase/ssr`.
Server Components for reads, Server Actions for writes. No Redux, Zustand or React Query.

> Next.js **must stay ≥ 16.4**. CVE-2025-66478's advisory range reaches into 16.3.

---

## 3. Backend contract — three patterns

Using the wrong one is the main way this build goes wrong.

### A. Public table read — RLS already filters it

> **Never `select("*")`.** These tables use **column-level grants**: `anon` can read only 33 of
> `products`' 58 columns, 7 of 10 on `product_media`, 9 of 10 on `categories`. The withheld ones
> are deliberate white-label protection — `supplier_id`, `markup_pct`, `sell_price_mode`,
> `factory_model`, `sku`, `item_id`, and the HS and moderation internals. Name every column you
> select; a `*` fails for signed-out visitors.

| Table | RLS enforces | Live rows |
|---|---|---|
| `products` | live, not archived, supplier live | **271** |
| `product_media`, `product_specs`, `price_tiers` | visible products only | 340 / 452 / 336 |
| `categories` | active | 45 |
| `turnkey_projects` | not archived · **PK is `project_id`; no `id`, no `slug`** | **300** |
| `pools` | open → completed | 3 rows exist but **0 are visible to anon today** |
| `terms_versions` | published or superseded | 4 |

### B. Org-scoped table read — signed in

RLS restricts rows to the user's organisations via `my_org_ids()`.
**Do not add your own org filter — RLS already did, and a second filter hides rows.**

`orders` · `quotes` · `rfqs` · `rfq_lines` · `documents` · `addresses` · `notifications` ·
`tickets` · `shipments` · `proforma_invoices` · `pool_pledges` · `organizations` ·
`org_members` · `profiles` · `quote_list_items`

> **The quote cart is a direct read.** There is no `quote_list_get()`, and `shop_cart_lines()`
> covers only `shop_cart_items` (Buy now), not the quote list. Reading `quote_list_items`
> directly is correct and safe: RLS scopes it with `org_id IN my_org_ids()`, and `authenticated`
> is granted every column except `added_by`. Join the product in one trip:
> `.select("id, seq, quantity, notes, target_price_minor, customisation, saved_for_later, products(title, slug, image_url, unit, moq, incoterm)")`.
> Writes still go through `quote_list_add/update/update_details/remove/submit`.

### C. Functions — everything else, and every write

> **The dropship catalogue needs a sign-in.** `get_dropship_catalogue`, `get_dropship_product`
> and `get_dropship_variant_stock` are **not executable by `anon`**. Only the sourcing and
> turnkey catalogues can be browsed signed out. Show a sign-in prompt on dropship, and do not
> promise "browse all three catalogues signed out" anywhere.

| Area | Functions |
|---|---|
| Dropship catalogue | `get_dropship_catalogue`, `get_dropship_product`, `get_dropship_variant_stock`, `get_dropship_countries`, `get_dropship_quote`, `get_dropship_order_quote` |
| Quote list (the "cart") | read `quote_list_items` directly; write with `quote_list_add`, `quote_list_update`, `quote_list_update_details`, `quote_list_remove`, `quote_list_submit` |
| ~~Buy now cart~~ | **Not used.** `shop_cart_*` and `shop_cart_items` are the fixed-price "Buy now" path. **Octopus has no Buy now.** Do not call any `shop_cart_*` function. |
| Quote list / RFQ | `quote_list_add`, `quote_list_update`, `quote_list_update_details`, `quote_list_remove`, `quote_list_submit`, `shop_submit_rfq`, `submit_rfq` |
| Browsing | `shop_record_view`, `shop_personal_picks` |
| Orders | `create_dropship_store_order`, `ds_orders_page`, `ds_order_detail_events`, `ds_order_cancel`, `cancel_store_order`, `order_transition_allowed`, `order_incoterm_code` |
| Payment | `create_payment_checkout`, `pay_service_proforma`, `submit_bank_transfer`, `confirm_bank_transfer`, `get_customer_credit_status` |
| Wallet | `my_wallet_balance`, `my_wallet_summary`, `my_wallet_credit`, `request_topup` |

| Samples | `create_dropship_sample_order`, `list_my_dropship_sample_orders` |
| MOQ pools | `join_pool`, `confirm_pool_deposit`, `pool_unit_price` |
| Shipping | `get_shipment_carriers`, `get_shipment_rates`, `quote_carrier_rates`, `create_b2b_shipment`, `get_public_dropship_tracking` |
| Dropship store | `ds_dashboard`, `ds_listing_get/save`, `ds_pricing_save`, `ds_packing_get/save`, `ds_channels_page`, `ds_channel_settings_save`, `ds_import_add/list`, `list_my_dropship_requests`, `create_dropship_product_request`, `request_dropship_access`, `get_my_dropship_access_state`, `get_my_dropship_onboarding_state` |
| 3PL stock | `wh_portal_inventory`, `wh_portal_invoices`, `wh_portal_returns`, `wh_portal_proof`, `wh_portal_support` |
| Visit China | `tk_request_trip`, `tk_trip_estimate`, `tk_confirm_trip`, `tk_cancel_trip`, `tk_complete_trip`, `tk_add_trip_passport`, `tk_delete_trip_passport`, `tk_passport_can_upload`, `tk_passport_file_visible`, `tk_passport_retention_days` |
| Make My Brand | `create_brand_project`, `brand_project_history` |
| Claims | `ds10_claim_open`, `ds10_reweigh_dispute` |
| Account | `my_org_id`, `my_org_ids`, `my_account_team`, `my_active_sessions`, `my_notifications`, `submit_kyc`, `save_company_interests`, `save_company_bank_account` |
| Support | `create_ticket`, `request_service` |
| Octo | `start_assistant_session`, `log_assistant_open`, `assistant_feedback_set`, `set_assistant_opt_out` |
| UI state | `save_workspace_tabs`, `save_ui_prefs`, `save_view` — **already exist, do not build your own** |

> **`request_topup(p_amount, p_method, p_reference)` takes CENTS.** The function inserts
> `p_amount` straight into `wallet_topups.amount_cents`, and rejects anything below `100`
> — a US$ 1.00 floor. Set `TOPUP_AMOUNT_UNIT = "minor"`. There is no currency argument:
> it uses `current_platform_currency()`. It also needs the `wallet_enabled` setting on and
> the user to be in an organisation, or it raises `WALLET_DISABLED` / `NO_ORG`. `p_method`
> is stored without validation — use `bank_transfer`, to match `submit_bank_transfer`.
>
> **`confirm_topup` must never appear in this app.** It requires `can('wallet','approve')`
> plus step-up auth, or `service_role`. A customer calling it only ever gets `FORBIDDEN`.
> Crediting a wallet is a back-office or payment-webhook action, not a customer one.

### Typing

The schema is large enough that supabase-js's select-string inference returns `never`.
Name the shape with `Pick<Row<"table">, …>` in `src/lib/types.ts` and pass it to
`.returns<T>()`. See `ProductCard`. Full type safety is kept — a wrong column still fails to
compile. Regenerate types after any backend change: `npm run types`.

---


## 3b. Answers to the five things the build had to guess (9 Dec)

**Storage buckets** — all private unless noted:
`turnkey-passports` (passports) · `brand-logos` (Make My Brand artwork) · `kyc` ·
`documents` · `request-files` · `tickets` · `transfer-slips` · `turnkey-drawings` ·
`turnkey-documents` · `turnkey-inspections` · `ds-claims` · `wh-*` (warehouse).
Public: `product-media`, `dropship-media`, `site-media`, `banners`.

**Creating a company exists.** `complete_onboarding(p_full_name, p_company, p_country,
p_phone, p_business_type, p_city)` — callable by any signed-in user. It writes the profile,
and if the user has no organisation it creates one, makes them `owner`, and opens the wallet
and receivable accounts. Returns the org id. **This is the "join or create a company" action.**
Called again by a user who already has an organisation, it updates that organisation instead.

**`create_brand_project(p jsonb)`** — the payload:
```jsonc
{
  "product_id": "uuid",        // or "product_link": "https://…" — one is required
  "brand_name": "string",      // required, max 120 chars
  "artwork_route": "send_ready" | "design_for_me" | "logo_only",   // required
  "logo_paths": ["<org_id>/filename.png"],   // EVERY path must start with the org id
  "needed_by": "2026-02-01"    // optional date, may not be in the past
}
```
Upload logos to the `brand-logos` bucket under `<org_id>/`. A path that doesn't start with
the org id raises `BAD_LOGO_PATH`.

**`wh_create_asn` is not a JSON blob** — it takes eight typed arguments:
`(p_org uuid, p_warehouse text, p_expected_date date, p_cartons int, p_pallets int,
p_lines jsonb, p_note text, p_source text default 'client')`.
For a customer booking an inbound: pass their own `p_org`, leave `p_warehouse` null to use
their preferred warehouse, and leave `p_source` at its default. Lines are:
```jsonc
[{ "sku_id": "<wh_client_skus.id>", "qty": 120 }]
```
`sku_id` must be an **active** `wh_client_skus` row belonging to that org, and `qty` must be
a positive integer of at most 7 digits. Wrong SKU raises `UNKNOWN_SKU`, bad quantity
`INVALID_QTY`.

**Accepting a quote** is `approve_quote(p_quote, p_terms_version)`. It creates an order and a
proforma, so it stays unwired until the order-payment gap is closed.

**Passport storage path — confirmed.** `turnkey-passports/<project_id>/<trip_id>/<filename>`.
The storage policy calls `tk_passport_can_upload(foldername[1], foldername[2])`, so the first
two folders must be the project id and the trip id, in that order. Upload is refused unless the
trip is `requested` or `confirmed`, the project is `open`, and the caller is the project's
customer. Reads go through `tk_passport_file_visible(name)`, which matches the stored
`file_path` — so register with `tk_add_trip_passport` using the exact same path you uploaded.

**The 24 direct reads are all safe — none need removing.** Every table has RLS enabled with a
policy. The five views carry their protection differently:

| View | How it is protected |
|---|---|
| `assistant_session_mine_view` | `security_invoker = true` **and** filters `org_id IN my_org_ids()` |
| `pool_pledge_mine_view` | `security_invoker = true`, so `pool_pledges`' own RLS applies |
| `pool_public_view` | runs as owner **by design** — shows pledge activity to everyone but reveals `buyer_code` only when the row is yours |
| `pool_public_events` | runs as owner by design — rewrites `BUYER-123` to "A buyer" |
| `quote_factory` | runs as owner but filters itself: `rfq_in_my_org(q.rfq_id) OR can('requests','view')`, and exposes only verified / country / province, never the supplier's name |

> **Caution:** the last three run as their owner, so their `WHERE` clause is the *only* thing
> protecting them. Changing one silently removes that protection. Do not edit these views.

## 3c. The untyped-JSON keys — read from the function source, not guessed

**`my_wallet_summary()`** → `available_cents`, `on_hold_cents`, `pending_transfers_cents`,
and per hold: `held`, `partially_released`, `reference`.
**"Committed" is `on_hold_cents`.**

**`ds_dashboard()`** → `wallet` { `wallet_cents`, `available_cents`, `held_cents`,
`waiting_cents`, `waiting_orders`, `to_pay` } · `store` { `shop_domain`, `status`,
`last_sync_at`, `needs_reconnect` } · `plan` { `plan_trial`, `grace`, `grace_ends_at` } ·
`recent_orders` · `attention` [ { `kind`, `message`, `href`, `count` } ] ·
`sync` { `failed_pushes`, `push_failed`, `rate_unmapped`, `rate_name` } ·
`low`, `margin`, `cost_up`, `last_order_at`, `dropship_status`.

**`wh_portal_inventory()`** → `skus` [ { `sku`, `name`, `barcode`, `on_hand`, `reserved`,
`available`, `incoming`, `days_cover`, `shipped_30d`, `image_path`, `weight_g`,
`has_battery`, `has_liquid`, `status`, `warehouse`, `warehouse_code` } ] · `totals` ·
`by_warehouse`. Incoming statuses: `submitted`, `booked`, `arrived`, `checking`, `pending`.

**`ds_order_detail_events()`** → `kind`, `title`, `body`, `amount_cents`.

**`ds_channels_page()`** → `connections` [ { `platform`, `shop`, `store_url`, `status`,
`connected_at`, `last_sync_at`, `last_error`, `sync_stock`, `sync_prices`, `send_tracking`,
`cancel_on_store_cancel`, `settings` } ] · `waitlist` · `stores_used` · `stores_limit` ·
`plan_name` · `billing_enabled`.

**`tk_trip_estimate()`** → `lines` [ { `code`, `label`, `qty`, `unit_cents`, `total_cents` } ] ·
`list_cents` · `days` · `travellers` · `included_travellers`.
Line codes: `visit_china`, `extra_traveller`, `visa_letter`, `car_driver`, `airport_pickup`,
`hotel_help`.

**`tk_request_trip()`** → `trip`, `code`, `seq`, `project_id`, `start_on`, `end_on`, `days`,
`travellers`, `visa_letters`, `car_days`, `airport_pickups`, `hotel_help`, `list_cents`,
`requested`.

**`my_account_team()`** → `team` [ { `staff_user_id`, `name`, `title`, `email`, `phone`,
`office`, `hours`, `out_of_office`, `assigned_at` } ].

### Two value lists that were guessed

**Business type** (`complete_onboarding`, free text, no constraint). The values already in use
are **`Manufacturer`**, **`Retailer / e-commerce`**, **`Owner / director`**. Use those so the
back office sees one vocabulary; add others only with Ashif's say-so.

**`save_company_interests(p_services text[])`** takes exactly:
`sourcing`, `dropship`, `3pl`, `pools`, `brand`, `turnkey`.

### 3d. The last small guesses

| Guess | Answer |
|---|---|
| USD where no currency column | **Correct.** `current_platform_currency()` returns `USD`. |
| Octo channel `"portal"` | **Wrong — it is `drawer`.** That is the only value in `assistant_sessions.channel`. |
| Ticket priority | Must be one of `urgent` (2h), `high` (8h), `normal` (24h), `low` (48h) — they come from `sla_policies`. An unknown value silently falls back to a 24h SLA. |
| Ticket category | Free text, no constraint. Pick a short list and keep it stable. |
| Per-hold list in `my_wallet_summary` | **It does not exist.** The function returns exactly four keys: `reference`, `available_cents`, `on_hold_cents`, `pending_transfers_cents`. Nothing was missing. |
| `company_interests` direct read | **Approved.** RLS on, one policy, 12 columns granted to `authenticated`. Pre-tick the saved services. |

**Note on `on_hold_cents`:** it is `wallet_holds` (status `open`) **plus** `escrow_holds`
(`held`, `partially_released`, `disputed`). So "Committed" silently includes escrow. Once the
escrow path is retired, that sum should be revisited.

**Two cannot be answered yet, and that is the honest answer:**

- **`store_orders.shipping_address` keys.** `store_orders` has **zero rows**, and
  `ds_order_intake_core` only names `name`, `phone` and `country` directly — the rest comes
  from the channel payload. The shape is not knowable until a real store order exists. Keep
  rendering it defensively: a missing key shows "—", never a wrong value.
- **Which dropship order statuses allow Cancel.** Same reason — nothing to exercise it against.
  Show Cancel and let `ds_order_cancel` refuse; surface its error rather than pre-judging.

## 4. Authentication

Supabase Auth — **Google** and **email magic link**. Any individual may sign up with a
personal Gmail address; **a company is not required**. This is deliberate.

A user may belong to zero, one or several organisations (`my_org_ids()`).

- **No organisation:** browse all three catalogues, open products, use Octo, read Terms and
  Help. Cannot order, submit an RFQ, hold a wallet balance or see documents. Those screens
  show a short "join or create a company" state — **not an error**.
- **One or more:** full portal. Several → organisation switcher in the top bar.

Cookie sessions via `@supabase/ssr` so Server Components see the user. Never localStorage.

---

## 5. UI/UX design system

> **The 54 screen layouts are in `design/` in this repo.** This section gives the rules;
> those files give the pixels. **Read the file for a screen before you build it** — it carries
> the exact spacing, wording, table columns, chip states and link targets. Match the look, not
> the markup: they are inline-styled artboards, you write Tailwind using the tokens below.
> The sample rows inside them are mock data for the picture; the real data comes from §3.

### Type

> **Logo:** `public/octopus-b2b-logo.jpg` — the real wordmark, on a white panel inside the navy
> sidebar. Never render the brand as text.
**Inter**, 400–700, everywhere — matching the 54 design boards.
> Note: hostoctopus.com currently renders in Rubik. Ashif chose Inter for this app on 9 Dec, so the two differ until the main site is updated. Base 13px / 20px line height. H1 19px/28px weight 700.
Section heading 14–15px weight 650. Small print 11–12px.

### Colour

| Token | Hex | Use |
|---|---|---|
| Navy | `#1A1947` | sidebar, tab strip, save bar |
| Navy active | `#262559` | current sidebar item |
| Sidebar text / group | `#D6D6E6` / `#8A89B0` | nav labels / group captions |
| Heading | `#1A174A` | h1–h3, strong values |
| Body | `#374151` | paragraphs, table cells |
| Muted | `#6B7280` | captions, help text |
| Primary | `#2563EB` | primary buttons, links, active tab |
| Primary hover | `#1D4ED8` | |
| Page | `#F5F7FA` | app background |
| Card | `#FFFFFF` | surfaces |
| Line | `#E4E7EC` | card borders, rules |
| Control border | `#CBD2DC` | inputs, secondary buttons |
| Danger | `#E0263C` | destructive |

### Status chips — soft fill, strong text, fully rounded

green `#DCFCE7`/`#166534` · amber `#FEF9C3`/`#854D0E` · red `#FEE2E2`/`#B91C1C` ·
blue `#DBEAFE`/`#1D4ED8` · grey `#F1F3F7`/`#3F3F46`

Each chip carries a 6px dot in the text colour before the label.

### Shape and motion
Radii: **cards 10 · controls 8 · buttons 6 · chips full**.
Card shadow: none at rest; `0 1px 3px rgba(26,23,74,.12)` for a raised/active surface.
Transitions 150 ms on background, border and colour. `tbody tr:hover` → `#FAFBFD`.
`:focus-visible` → 2px `#2563EB` ring, 2px offset. `::selection` → `#DBEAFE` on `#1D4ED8`.

### Buttons — 9 intents × 4 appearances
Solid / soft / outline / ghost. Heights 30 / 36 / 40. Lucide icons at 16px.
The **Buttons** artboard is the reference sheet — build it as a live page at `/style/buttons`.

### Layout
Content max-width 760px for forms, full width for tables and catalogues.
Page padding 18px 24px. Card padding 16px. Grid gap 16px. Two-column form = content + 320px aside.

### Shell — three fixed parts on every screen except sign-in

**Sidebar** — 248px, navy, logo on a white rounded panel at top, 16px line icon per item,
8px radius on items, active item `#262559` with a 3px `#4A90E2` left bar. Groups:

- **CATALOGUE** — Sourcing catalogue · Dropship catalogue · Turnkey catalogue
- **BUYING** — Requests (4) · Quotes (3) · Orders
- **MY BUSINESS** — My dropship store · My stock (3PL) · My turnkey projects · My shipments · My sales channels
- **SERVICES** — MOQ pools · Make My Brand · Visit China
- **ACCOUNTS** — Wallet · Invoices · Plan · Support

> "My" marks pages holding the customer's own records. MOQ pools stays bare because most rows
> are other buyers' pools; Make My Brand and Visit China are service names.

**Top bar** — white, 1px bottom rule: portal label · command search (full width, opens
`/search`, ⌘K hint) · "+ New" primary · cart with count · bell with count · user chip.

**Tab strip** — navy, browser-style, icon per tab, 9px top radius. Active tab is a white card
with a 3px `#2563EB` inset top edge; inactive tabs are `rgba(255,255,255,.09)` with a
`rgba(255,255,255,.14)` border. **The active tab is derived from the route** via `sectionFor()`,
never a fixed list, so tab and page can never disagree. Five pinned tabs; a page outside them
opens as a sixth. Persist with `save_workspace_tabs()`.

### Patterns
- **Catalogue switcher** — a 3-column grid segmented control (equal thirds, never wraps),
  `#EDF0F4` track with 4px padding, active cell white with a soft shadow. Sits directly under
  the page heading, above the intro prose.
- **Catalogue grid** — minimum 4 cards per row, minimum 6 rows. Square image, 2-line title
  clamp, chips row, price and Incoterm on the baseline.
- **Index tables** — 11px uppercase `#6B7280` headers on `#FAFBFC`, 12px row padding,
  1px `#EEF0F4` row rule, row hover, right-aligned action column.
- **Save bar** — navy strip at the top of a dirty form: "Unsaved changes", Discard, Save draft.
- **Empty and no-company states** — one sentence plus one action, never a red error.
- **Errors** — `console.error` the real message server-side; show the customer a calm sentence
  and a way forward. **Never render a database error string**: it leaks column and policy names,
  and it tells the customer nothing they can act on.

---

## 6. Commercial rules the UI must state correctly

- Octopus sells **as principal**, not as agent or marketplace
- **Nothing is bought at a listed price. Every path is a request.** The six routes off a product
  are: apply for RFQ (bulk) · request private dropshipping · request an MOQ pool · order a sample ·
  request Make My Brand · request dropshipping. Catalogue prices are a starting tier, never a
  checkout price. The "cart" is a **quote list**: items are gathered and submitted as one RFQ, not
  paid for. There is no checkout button anywhere in this app.
- **Wallet prepayment only. There is no escrow.** Refundable to source, never cash.
  **Decided 9 Dec.** But read this before building any payment screen: the backend has no
  customer-callable way to pay for *goods* from the wallet without an escrow hold.
  `pay_with_protection_wallet()` creates one (its arguments mirror `create_escrow_hold_internal`).
  `pay_service_proforma(p_method => 'wallet')` charges the wallet with no hold, but it raises
  `NOT_A_SERVICE_PROFORMA` when the document has an `order_id`, so it covers service fees
  (turnkey, inspections, Visit China) and **not** order payments. `wallet_charge()` is
  service-role only. Until a `pay_order_from_wallet()` exists, **build the Pay screen against a
  stub and do not call either function.** Wallet, Top up, Invoices and Documents are unaffected
  and can be built normally.
- 30% advance / 70% before shipment; balance before the bill of lading
- **There is no platform Incoterm.** Each factory quotes its own — today **199 live products
  are EXW, 72 are FOB**. Read `products.incoterm`; show "—" when null. **Never default to FOB.**
- **There is no platform MOQ.** `products.moq` is set per product (today 1–3,000). Sourcing is
  made to order and nothing is held in stock. MOQ pools serve buyers wanting less.
- **Dropship allows 1 piece because Octopus owns the stock** in the Foshan warehouse. It is a
  stock position, not an exception to a rule.
- **Turnkey terms and lead time are per project and per supplier.** One BOQ draws from several
  suppliers — some hold ready stock, some build to order; some quote EXW, some FOB. Never label
  a BOQ subtotal, project card or quote with a single Incoterm. Lead time is an estimate
  ("About 55 days"), never a promise.
- Turnkey is **never** "from USD …" — price on enquiry
- **Visit China** is priced from `tk_services`: US$ 399/day, 2 travellers included, US$ 99/day
  each extra; visa letter US$ 49, car and driver US$ 100/day, airport pick-up US$ 39, hotel help
  free. Price with `tk_trip_estimate` — never hard-code; staff may set a different fee.
- **Passports are the most sensitive data in this app.** Private bucket, 60-second signed URLs,
  deletable on request, purged 30 days after the trip. Never render one in an `<img>` with a
  long-lived URL, never log the path, always show the retention promise beside the upload.
- An order **cannot be cancelled once the factory has started** — the action disappears, it does
  not fail on click
- DDP duty is paid by the shipping partner, inside the shipping price
- **Never tell a user Octopus cannot see data the database stores.** The merchant's retail price
  lives in `dropship_listing_variants.price_minor`, their pricing rule in `dropship_pricing_rules`,
  and what their buyer paid in the customs record (`wh_shipment_customs`, declared value). Say what
  is held and why — "we hold it because customs needs the declared value" — never "we never see it".
  A false privacy promise is worse than no promise.
- **Never name a carrier to a customer.** `whitelabel_blocked_terms` lists 4PX, YunExpress,
  Yun Express, YunTrack and their Chinese names (云途, 递四方). Say "the carrier" or "our partner
  network". Naming one tells a buyer who to go to directly.
- Hong Kong law, HKIAC arbitration

---

## 7. The 54 screens

Dashboard · Sign in · Search · Notifications · Sourcing catalogue · Dropship catalogue ·
Turnkey catalogue · Product · Dropship product · Turnkey project · Request a product · Cart ·
RFQ · Requests · Quotes · Quote · Sample · Orders · Order · Pay · Cancel order · Claim ·
**My shipments** · Shipment · Shipping guide · Wallet · Top up · Refund · Invoices · Documents ·
Plan · Cancel plan · MOQ pools · Pool · My dropship store · Dropship order · New dropship
request · My stock (3PL) · Inbound · My turnkey projects · New turnkey enquiry · **Visit China** ·
**Request a visit** · **Trip detail** · Make My Brand · New brand project · My sales channels ·
Settings · Terms · Close account · Support · Help · Octo · Buttons

---

## 8. Build order

Done already: shell, auth, dashboard, sourcing catalogue (live data).

1. Dropship catalogue · Turnkey catalogue
2. Product · Dropship product · Turnkey project
3. Cart · RFQ · Requests · Quotes · Quote
4. Orders · Order · Pay · Wallet · Top up
5. My shipments · Shipment · Invoices · Documents
6. MOQ pools · My dropship store · My stock (3PL) · My turnkey projects · Visit China · Make My Brand · My sales channels
7. Settings · Terms · Support · Help · Octo

Finish each stage working before starting the next. Report at every boundary.

---

## 9. Definition of done, every stage

- A brand-new Gmail account signs up and reaches the screen without an error
- That account **cannot** see another organisation's data — test with two accounts, deliberately
- Sidebar label, active tab and page `<h1>` all agree
- No service-role key anywhere in the repo or the environment
- No table created, no migration written
- `npm audit` clean; Next ≥ 16.4
- Anything missing is in `GAPS.md`, not invented

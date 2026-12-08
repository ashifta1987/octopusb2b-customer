# Octopus B2B Customer Portal — build brief

You are building a **satellite front end** for an existing, finished platform.
There are 50 finished UI screens and a live production database.

**The most important rule: the backend already exists and is complete.**
Do not create a database. Do not create tables. Do not write migrations.
Do not invent an API. It has ~363 tables, 217 applied migrations and 1,198
functions. If a screen needs data and you cannot find the table or function
for it, **stop and add it to `GAPS.md`**. Reporting a gap is correct;
inventing a schema is not.

## Stack

Next.js 16 (App Router), TypeScript, Tailwind v4, `@supabase/supabase-js` + `@supabase/ssr`.
Server Components for reads, Server Actions for writes. No Redux, Zustand or React Query.

## Backend

Supabase `qrawnqpxvtjmgncxmffu` (ap-south-1), `https://qrawnqpxvtjmgncxmffu.supabase.co`.

Use only `NEXT_PUBLIC_SUPABASE_ANON_KEY`. **Never use or ask for a service-role key** —
it bypasses every security policy. Needing it means you took a wrong turn.

### Three access patterns

**A — Public table read.** RLS already filters correctly for signed-out visitors.

| Table | RLS already enforces | Rows |
|---|---|---|
| `products` | live, not archived, supplier live | **271** |
| `product_media`, `product_specs`, `price_tiers` | visible products only | 340 / 452 / 336 |
| `categories` | active | 45 |
| `turnkey_projects` | not archived · PK is `project_id`, **no `id`, no `slug`** | **300** |
| `pools` | open → completed | 3 |
| `terms_versions` | published or superseded | 4 |

**B — Org-scoped table read.** Signed in. RLS restricts rows to the user's organisations
via `my_org_ids()`. **Do not add your own org filter — RLS already did, and a second
filter hides rows wrongly.**

`orders`, `quotes`, `rfqs`, `rfq_lines`, `documents`, `addresses`, `notifications`,
`tickets`, `shipments`, `proforma_invoices`, `pool_pledges`, `organizations`,
`org_members`, `profiles`

**C — Functions.** Everything else, and **every write**. All dropship (`ds_*`),
warehouse (`wh_*`), turnkey client projects (`tk_*`), wallet, cart.

### Functions by area

- **Dropship catalogue** `get_dropship_catalogue`, `get_dropship_product`, `get_dropship_variant_stock`, `get_dropship_countries`, `get_dropship_quote`, `get_dropship_order_quote`
- **Cart** `shop_cart_add`, `shop_cart_lines`, `shop_cart_update`, `shop_cart_remove`, `shop_cart_recheck`, `shop_cart_set_ship_to`, `shop_cart_save_for_later`
- **Quote list / RFQ** `quote_list_add`, `quote_list_update`, `quote_list_update_details`, `quote_list_remove`, `quote_list_submit`, `shop_submit_rfq`, `submit_rfq`
- **Browsing** `shop_record_view`, `shop_personal_picks`
- **Orders** `create_dropship_store_order`, `ds_orders_page`, `ds_order_detail_events`, `ds_order_cancel`, `cancel_store_order`, `order_transition_allowed`, `order_incoterm_code`
- **Payment** `create_payment_checkout`, `pay_service_proforma`, `submit_bank_transfer`, `confirm_bank_transfer`, `get_customer_credit_status`
- **Wallet** `my_wallet_balance`, `my_wallet_summary`, `my_wallet_credit`, `request_topup`, `confirm_topup`
- **Samples** `create_dropship_sample_order`, `list_my_dropship_sample_orders`
- **Pools** `join_pool`, `confirm_pool_deposit`, `pool_unit_price`
- **Shipping** `get_shipment_carriers`, `get_shipment_rates`, `quote_carrier_rates`, `create_b2b_shipment`, `get_public_dropship_tracking`
- **Dropship store** `ds_dashboard`, `ds_listing_get/save`, `ds_pricing_save`, `ds_packing_get/save`, `ds_channels_page`, `ds_channel_settings_save`, `ds_import_add/list`, `list_my_dropship_requests`, `create_dropship_product_request`, `request_dropship_access`, `get_my_dropship_access_state`, `get_my_dropship_onboarding_state`
- **Warehouse 3PL** `wh_portal_inventory`, `wh_portal_invoices`, `wh_portal_returns`, `wh_portal_proof`, `wh_portal_support`
- **Visit China (turnkey trips)** `tk_request_trip`, `tk_trip_estimate`, `tk_confirm_trip`, `tk_cancel_trip`, `tk_complete_trip`, `tk_add_trip_passport`, `tk_delete_trip_passport`, `tk_passport_can_upload`, `tk_passport_file_visible`, `tk_passport_retention_days`
- **Make My Brand** `create_brand_project`, `brand_project_history`
- **Claims** `ds10_claim_open`, `ds10_reweigh_dispute`
- **Account** `my_org_id`, `my_org_ids`, `my_account_team`, `my_active_sessions`, `my_notifications`, `submit_kyc`, `save_company_interests`, `save_company_bank_account`
- **Support** `create_ticket`, `request_service`
- **Octo** `start_assistant_session`, `log_assistant_open`, `assistant_feedback_set`, `set_assistant_opt_out`
- **UI state** `save_workspace_tabs`, `save_ui_prefs`, `save_view` — **already exist, do not build your own**

### Typing note

The schema is large enough that supabase-js's select-string inference returns `never`.
Name the shape with `Pick<Row<"table">, …>` in `src/lib/types.ts` and pass it to
`.returns<T>()`. See `ProductCard` for the pattern. Type safety is kept.

## Authentication

Supabase Auth — Google plus email magic link. **Any individual may sign up with a
personal Gmail address; a company is not required.** This is deliberate.

A user may belong to zero, one or several organisations (`my_org_ids()`).

- **No organisation:** browse all three catalogues, read products, use Octo, read Terms
  and Help. May not order, submit an RFQ, hold a wallet balance or see documents. Those
  screens show a short "join or create a company" state — not an error.
- **One or more:** full portal. Several → organisation switcher in the top bar.

Cookie-based sessions via `@supabase/ssr` so Server Components see the user. Never localStorage.

## Design — match the screens, do not redesign

Font **Rubik**.

| Token | Value |
|---|---|
| Sidebar / tab-strip navy | `#1A1947` |
| Sidebar active | `#262559` |
| Sidebar text / group | `#D6D6E6` / `#8A89B0` |
| Heading | `#1A174A` |
| Primary | `#2563EB`, hover `#1D4ED8` |
| Page | `#F5F7FA` |
| Card | `#FFFFFF`, radius 10, border `#E4E7EC` |
| Danger | `#E0263C` |

Chips (rounded-full): green `#DCFCE7`/`#166534` · amber `#FEF9C3`/`#854D0E` ·
red `#FEE2E2`/`#B91C1C` · blue `#DBEAFE`/`#1D4ED8` · grey `#F1F3F7`/`#3F3F46`

Radii: cards 10 · controls 8 · buttons 6 · chips full.
Motion: 150 ms transitions, row hover, visible focus ring, branded selection.

### Shell (already built — extend, don't replace)

**Sidebar** 248 px navy, logo panel, line icons, groups:
CATALOGUE (Sourcing · Dropship · Turnkey) · BUYING (Requests · Quotes · Orders) ·
SERVICES (MOQ pools · My dropship store · Warehouse 3PL · My turnkey projects ·
Make My Brand · Shipments · Integrations) · ACCOUNTS (Wallet · Invoices · Plan · Support)

**Top bar** portal switcher, command search (→ /search, ⌘K), + New, cart, notifications, user.

**Tab strip** dark navy, browser-style, icon per tab. Five pinned tabs; a page outside
them opens as a sixth. **The active tab is derived from the route** (`sectionFor()`), never
a fixed list, so tab and page can never disagree. Persist with `save_workspace_tabs()`.

## Commercial rules the UI must state correctly

- Octopus sells **as principal**, not as agent or marketplace
- **Wallet prepayment only. No escrow.** Refundable to source, never cash
- 30% advance / 70% before shipment; balance before the bill of lading
- **The Incoterm is per product, not a platform default.** Each factory quotes its own — today 199 live products are EXW and 72 are FOB. Read `products.incoterm` and show it. **Never default to FOB in the UI**; show "—" if it is null. DDP duty is paid by the shipping partner inside the shipping price.
- **Sourcing MOQ is set by the factory, per product** (`products.moq`, today 1–3,000). There is no platform minimum. Nothing is held in stock — sourcing is made to order. MOQ pools exist for buyers who want less than a factory demands.
- **Dropship is Octopus's own physical stock** in the China warehouse, so **1 piece is fine**. That is why the minimum differs: it is a stock position, not a rule.
- Turnkey is **never** "from USD …" — price on enquiry
- **Turnkey terms and lead time are per project and per supplier.** One BOQ draws equipment from several suppliers: some hold ready stock, some build to order; some quote EXW, some FOB. Never label a BOQ subtotal, a project card or a quote with a single Incoterm. Show terms per line, summarise as "per supplier, see BOQ", and write lead time as an estimate ("About 55 days"), never a promise.
- An order **cannot be cancelled once the factory has started** — the action disappears, it does not fail on click
- Hong Kong law, HKIAC arbitration
- **Visit China** is a priced turnkey service, read from `tk_services`: **US$ 399/day, 2 travellers included, US$ 99/day each extra**; visa letter US$ 49, car and driver US$ 100/day, airport pick-up US$ 39, hotel help free. Price with `tk_trip_estimate` — never hard-code these numbers; staff can set a different fee per project. Show the total as an estimate until the fee is approved.
- **Passports are the most sensitive data in this app.** Private bucket, 60-second signed URLs, deletable on request, purged 30 days after the trip. Never render a passport in an `<img>` with a long-lived URL, never log the path, and always show the retention promise next to the upload.

## The 50 screens

Dashboard · Sign in · Search · Notifications · Sourcing catalogue · Dropship catalogue ·
Turnkey catalogue · Product · Dropship product · Turnkey project · Sourcing · Cart · RFQ ·
Requests · Quotes · Quote · Sample · Orders · Order · Pay · Cancel order · Claim ·
Shipment · Shipping guide · Wallet · Top up · Refund · Invoices · Documents · Plan ·
Cancel plan · MOQ pools · Pool · My dropship store · Dropship order · New dropship request ·
Warehouse · Inbound · My turnkey projects · New turnkey enquiry · Make My Brand ·
New brand project · Integrations · Settings · Terms · Close account · Support · Help ·
Octo · Buttons · **Visit China · Request a visit · Trip detail**

Every catalogue page: **at least 4 cards per row, at least 6 rows**, and the three-way
switcher at the top.

## Build order

Already done: shell, auth, dashboard, sourcing catalogue.

1. Dropship catalogue and Turnkey catalogue
2. Product, Dropship product, Turnkey project
3. Cart, RFQ, Requests, Quotes
4. Orders, Pay, Wallet
5. Services — pools, dropship store, warehouse, turnkey projects, brand, integrations
6. Account — settings, invoices, documents, support, terms, Octo

## Done means

- A brand-new Gmail account signs up and reaches the screen without error
- That account **cannot** see another organisation's data — test with two accounts, deliberately
- Sidebar, active tab and page title always agree
- No service-role key anywhere
- No table created, no migration written
- Anything missing is in `GAPS.md`

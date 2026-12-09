# Night report — build/overnight

Branch `build/overnight`, four commits on top of `main` (adf8d3e), all pushed. Nothing merged
into main, no force-push, no history rewritten. The `ashifta1987/octopusb2b` repo was not touched.

| Commit | Stage |
|---|---|
| `0ea4810` | 1 — Dropship catalogue, Turnkey catalogue |
| `1ed8ea6` | 2 — Product, Dropship product, Turnkey project |
| `ea1bf39` | 5 — My shipments, Shipment, Invoices, Documents |
| `6ce3969` | 3 — Cart, RFQ, Requests, Quotes, Quote (UI only) |

Stage 4 (Orders, Order, Pay, Wallet, Top up) was **not started**, as instructed.

## Safety checklist

- **No database write was executed.** Every write is a Server Action that only runs when a
  user submits a form. I submitted none. The only calls I made against Supabase were
  read-only, as the anon role with the publishable key from the brief: `GET` selects to check
  columns, grants and query syntax, plus two RPC calls (`get_dropship_countries`,
  `get_dropship_catalogue`), which both returned `permission denied`.
- I did **not** call `shop_record_view`, even though the brief lists it: it is a write on every
  product view.
- No table, no migration, no service-role key, nothing changed in Supabase.
- `npm run build` passed before every commit. `npm audit`: 0 vulnerabilities. Next 16.5.1.
- I created `.env.local` locally (gitignored, **not committed**). It holds only the two public
  values from BRIEF §0, so the build could run.
- No build failed twice on the same error. Two type errors were fixed on the first retry (see
  "Typing" below).

## What I could not verify — please read first

1. **Nothing was tested signed in.** I had no test account, and signing up would mean creating
   a user in production. So every org-scoped screen (stage 5 and 3) has been type-checked and
   built, but **not run against real rows**. RLS and column grants for the `authenticated` role
   are unchecked. The two-account test from the definition of done is still to do.
2. **No visual check.** The browser agent could not attach to Chrome (remote debugging is
   off), so I have not seen any page rendered. Layout follows the design files and the tokens,
   but needs eyes. To let me do this next time: enable chrome://inspect/#remote-debugging.
3. **Four Json-returning functions were read with defensive parsers**, because the generated
   types say only `Json`: `get_dropship_catalogue.variants/routes`, `get_dropship_product`,
   `tracking_events_public`. The parsers use the column names of the underlying tables. If the
   real payload uses other keys, those fields show "—" — no wrong numbers, but empty cells.
   Check them with one signed-in read each.

## Stage by stage

### Stage 1 — finished
- `/dropship-catalogue` — `get_dropship_countries` → `get_dropship_catalogue`, search,
  ships-to, pagination. Signed-out visitors get a sign-in state (the RPC refuses anon).
- `/turnkey` — `turnkey_projects` read by `project_id`. Category tabs with real counts,
  search, sort, pagination. Always "Price on enquiry"; `starting_budget_usd` is no longer
  selected at all.
- Shared catalogue parts: a 3-column switcher (built to §5, sitting under the h1), chips with
  the 6px dot, pager, calm error and empty states.
- I also changed the sourcing page to use the shared switcher, so all three catalogues match.
- I fixed a scaffold bug: the dashboard counted `turnkey_projects` by `id`, which does not
  exist, so the count was always 0.

### Stage 2 — finished
- `/product/[slug]` — product, media, specs, price tiers, category and similar products.
  Includes a tier price calculator. Incoterm is read from the product: "—" when null, never
  FOB. A short HS code is flagged "to be confirmed". "Add to quote list" is wired to
  `quote_list_add`.
- `/dropship-catalogue/[product_id]` — `get_dropship_product`, routes and landed-cost table,
  a local margin preview, "Push to store" wired to `ds_import_add`.
- `/turnkey/[project_id]` — project, packages, equipment and sources (all empty for anon
  today), the "how it runs" steps, and the payment terms.

### Stage 5 — finished (untested signed in)
- `/shipments`, `/shipments/[code]`, `/invoices`, `/documents`. Sign-in and no-company
  states on all of them. PDF download is a marked stub: no customer download path exists.

### Stage 3 — finished as UI (untested signed in, no submit run)
- `/cart` (quote list), `/rfq`, `/requests`, `/quotes`, `/quotes/[code]`.
- **Accept quote** and **Counter-offer** are disabled stubs: no function exists for either.
- **Decline** is wired to `reject_quote`.

### Not finished
- Pages that the new screens link to but that are outside these stages will 404 for now:
  `/orders/*`, `/sample`, `/pools*`, `/brand/new`, `/dropship*`, `/turnkey-projects*`,
  `/support/new`, `/settings`, `/shipping`, `/wallet`, `/visit-china`.
- Tab persistence through `save_workspace_tabs()` (§5) and the organisation switcher (§4) were
  outside these stages.

## Decisions to check

1. **Dropship catalogue needs sign-in.** The RPC refuses anon, so I added a sign-in state rather
   than asking for a grant. The dashboard still says "browse all three catalogues signed out" —
   that line is now untrue for dropship. Either grant anon, or change the copy.
2. **Typed `rpc()` wrapper** (`src/lib/rpc.ts`). `supabase.rpc()` collapses to `never` on this
   schema, just like selects. The wrapper takes its argument and return types from the
   generated `Functions` map and adds no behaviour.
3. **`quote_list_items` is read directly** for the cart: it is the only way to list the items.
   It is RLS-scoped, but not in §3B.
4. **Extra RFQ fields go into `p_notes`.** `quote_list_submit` has no parameter for delivery
   terms, needed-by or consolidation, so they are written into the notes as plain lines.
5. **RFQ country is free text**, with suggestions from the organisation's own past RFQs. There
   is no sourcing-destination list.
6. **RFQ Incoterm choice** is "As the factory quotes" (no `p_incoterm` sent) or "DDP". I
   dropped the design's "Ex-warehouse, Foshan" from the sourcing RFQ: that is a dropship term.
7. **Dropship catalogue page size is assumed to be 24, and `p_page` 1-based.** Both unconfirmed.
8. **Requests:** RFQ rows link to `/quotes?rfq=CODE`; there is no RFQ detail screen.
9. **Invoices = documents whose `doc_type` matches invoice / credit / proforma / receipt /
   debit.** Paid / overdue state is derived from the amounts and `due_at`.
10. **Documents tabs group `doc_type` by keyword.** The real values are unknown.
11. **Shipment "Report an issue" goes to Support.** Sourcing claims are GAPS #4.
12. **Copy left out because nothing backs it:** "Octopus verified" supplier badges, "RFQ answer
    within 24 working hours", "Built before 14 times", "12 month warranty", "A document is kept
    for 7 years", turnkey revenue and payback projections.
13. **Wallet balance on the Quote page left out.** That is stage 4.
14. **`/documents` and `/rfq` added to `SECTION`** in `nav.ts`, so the active tab follows the
    route: `/documents` gets its own tab, and `/rfq` maps to Requests.

## Where BRIEF.md (or the design) turned out to be wrong

1. **§3A "public table read" is incomplete: anon has column-level grants.** `select("*")` on
   `products`, `product_media`, `categories`, `turnkey_packages` and `turnkey_equipment`
   fails with 42501. Not granted to anon on `products`: `supplier_id`, `sku`,
   `hs_code_status`, `selling_points_raw`, `specification_raw`, `factory_model` and others.
   The brief should say "name your columns" and list what is granted. The checked lists are in
   `src/lib/types.ts`.
2. **§3A row counts differ for anon today:**

   | Table | Brief | Anon sees |
   |---|---|---|
   | `product_media` | 340 | 283 |
   | `product_specs` | 452 | 421 |
   | `price_tiers` | 336 | 280 |
   | `pools` | 3 | **0** |

   `products` (271), `categories` (45), `turnkey_projects` (300) and `terms_versions` (4)
   match. Pools showing 0 to anon will matter for the MOQ pools screen.
3. **§3 Typing covers selects only.** `.rpc()` also returns `never`, and so does a select
   followed by `.not(...)`.
4. **§4 says anyone can browse all three catalogues.** Dropship requires a signed-in user.
5. **§3B/§3C have no read path for the quote list,** and no customer function to accept a
   quote or make a counter-offer.
6. **The design contradicts §6 in places:**
   - `Product.dc.html` calls FOB "Our default term for bulk sourcing". I rewrote it.
   - `RFQ.dc.html` and `Quote.dc.html` name "YunExpress", while the Shipment design promises no
     partner branding. I used "our shipping partner".
7. **The brief's §6 rules still hold in the data:** 199 EXW + 72 FOB products, MOQ 1–3,000.
8. **GAPS.md audit note "show `hs_code_status`"** cannot be done for anon: the column is not
   granted.

All new gaps are in `GAPS.md` under "Found during the overnight build".

## Suggested first steps in the morning

1. Sign in with a test account and open each Json-backed screen (dropship catalogue, dropship
   product, a shipment). Confirm the payload keys. This takes about 10 minutes and resolves
   decision 7 and verification item 3.
2. Run the two-account test on `/shipments`, `/invoices`, `/documents`, `/requests`,
   `/quotes`, `/cart`.
3. With you watching, try one write: add to quote list, then remove it.
4. Decide on dropship for anon, and on reading `quote_list_items`.

## Follow-up, 9 Dec (after main 74b79f5)

- Merged `origin/main` into this branch (brief: column grants, dropship sign-in, no carrier
  names, no Buy now, wallet decision).
- `/cart` now reads the quote list with the brief's one-trip select, plus `product_id` so the
  price tiers can still be looked up:
  `id, seq, product_id, quantity, notes, target_price_minor, customisation, saved_for_later, products(title, slug, image_url, unit, moq, incoterm)`.
  The separate products lookup is gone; a line whose product is no longer visible shows
  "Product no longer listed". Lines now show the product thumbnail.
- Dashboard copy no longer promises signed-out browsing of all three catalogues.
- Product page lists all six request paths from §6 (adds "Request private dropshipping") under
  "Other ways to request it".
- Checked all 16 routes: no `shop_cart_*` call, no checkout or Buy now button, no carrier name.
- Decisions 1 and 3 above are now settled by the brief.

---

# Night report, part 2 — stages 6 and 7 (9 Dec)

Branch `build/overnight`. Commits since part 1:

| Commit | What |
|---|---|
| `146112e`, `3f6da5f` | Wallet and Top up; top-up live in cents; `confirm_topup` removed |
| `5d07056` | Dropship: the no-organisation state says "join or create a company" |
| merges | `main`: logo, Rubik → Inter, brief table fix |
| `b1c7d5a` | Stage 6 — 15 screens |
| `9261960` | Stage 7 — 9 screens |

Pay an order was not built: `/pay` is still the stub, and no wallet or payment function is called
anywhere. `npm run build` passed before every commit. `npm audit`: 0 vulnerabilities.

## Safety

- **No write was executed.** Every new write is a Server Action that runs only on submit. I
  submitted nothing.
- The only database calls I made were anon reads of public tables: `terms_versions`, which
  confirmed the `sections` shape.
- **Not called anywhere:** `shop_cart_*`, `confirm_topup`, `confirm_pool_deposit`,
  `pay_with_protection_wallet`, `pay_service_proforma`, `wallet_charge`, `open_pool`,
  `approve_quote`, `log_assistant_open`, `shop_record_view`.
- **Passports:**
  - `tk_trip_travellers.file_path` is never selected, so the path never reaches the server
    page, the browser or a log.
  - No passport is rendered at all, and viewing and upload are stubs because the private bucket
    name is unconfirmed.
  - The retention promise uses `tk_passport_retention_days()`, never a literal.
  - Delete discards the function's return value and logs no error detail.
- **Visit China:** no fee is hard-coded.
  - The request screen prices only with `tk_trip_estimate`.
  - The landing page lists `tk_services` rows as "from" prices.
  - The trip page uses the trip's own stored cents and the approved `tk_trip_fees` amount.
- No carrier names appear in the app. Grep is clean.

## Writes shipped switched off (payload shape guessed)

`src/lib/guarded.ts`. The form is built and the call wired; the action refuses until you set
the flag.

| Function | Guessed payload | Screen |
|---|---|---|
| `wh_create_asn(p_lines)` | `[{ item_id, expected_qty, cartons }]` | `/warehouse/inbound` |
| `create_brand_project(p)` | `{ product_id \| product_link, quantity, brand_name, packaging, colours, note }` | `/brand/new` |

## Writes wired normally (typed arguments; unknown *values* listed)

- `join_pool(p_pool, p_qty)`
- `ds_order_cancel(p_id, p_reason)`
  - Shown only for `merchant_status` in `received`, `new`, `pending`, `awaiting_payment`,
    `awaiting_stock`, `on_hold`. **Guess.**
- `create_dropship_product_request`
  - `p_monthly_volume_band` values `1-50`, `50-150`, `150-300`, `300+`. **Guess.**
  - Stock owner, platform, store and packing go into `p_notes`.
- `tk_submit_enquiry` — all nine arguments are required.
  - Unknown floor area is sent as `0`.
  - "Something else" sends `p_catalogue_project = ""`.
  - Delivery terms, power and water go into `p_plan`.
- `tk_request_trip` and the read `tk_trip_estimate`.
- `tk_delete_trip_passport(p_id)`.
- `create_ticket` — `p_category` values `order`, `payment`, `sourcing`, `dropship`,
  `warehouse`, `general`. **Guess.**
- `submit_kyc` — unknown whether it creates an organisation.
- `start_assistant_session(p_channel: "portal", p_page: "/octo")` — `p_channel` value is a
  **guess**.
- `assistant_feedback_set`, `set_assistant_opt_out`.

## Untyped JSON guesses, stages 6–7 — every key

Readers are in `src/lib/untyped.ts`. Each tries the keys in order, and shows "—" or an empty
state if none match. This is the fifth set you asked me not to bury; it sits alongside the
four from part 1.

| # | Source | Field → keys tried |
|---|---|---|
| G1 | `ds_dashboard()` | products live → `products_live`, `live_products`, `listings_live`, `live_count` · orders today → `orders_today`, `today_orders` · awaiting dispatch → `awaiting_dispatch`, `to_dispatch`, `open_orders` · low stock → `low_stock`, `low_stock_count` · private units → `private_units`, `own_stock_units`, `private_stock_units` |
| G2 | `wh_portal_inventory(p_org)` | list → `items`, `stock`, `inventory`, `rows` (or a bare array) · item id → `item_id`, `id` · name → `name`, `title`, `item_name`, `product_title` · sku → `sku`, `item_sku`, `octopus_sku` · bin → `bin`, `bin_code`, `location` · on hand → `on_hand`, `qty_on_hand`, `on_hand_qty`, `qty` · reserved → `reserved`, `qty_reserved`, `reserved_qty` · available → `available`, `qty_available`, `available_qty` · days held → `days_held`, `age_days`, `days` · condition → `condition`, `status`, `stock_status` |
| G3 | `ds_order_detail_events(p_so)` | list → `events`, `items`, `timeline` · at → `created_at`, `at`, `occurred_at` · title → `title`, `label`, `kind` · body → `body`, `detail`, `description` |
| G4 | `ds_channels_page()` | channels → `channels`, `connections`, `items` · name → `name`, `label`, `platform`, `channel` · status → `status`, `state` · store → `store_url`, `shop_domain`, `store_address`, `domain` · last sync → `last_sync_at`, `synced_at`, `last_synced_at` · log → `log`, `sync_log`, `recent` · log at → `created_at`, `at` · log what → `message`, `what`, `event`, `kind` · log result → `result`, `status`, `ok` |
| G5 | `tk_trip_estimate(...)` | total → `total_cents`, `estimate_cents`, `total_minor`, `list_cents` · currency → `currency` (default USD) · days → `days` · lines → `lines`, `items`, `breakdown` · line label → `label`, `name`, `description` · line amount → `amount_cents`, `total_cents`, `cents`. **No total found → the screen says "confirmed by the trip desk", never a number.** |
| G6 | `tk_request_trip(...)` return | trip id → bare string, or `trip_id`, `id` (used only to redirect) |
| G7 | `my_account_team()` | list → `team`, `members`, `people` · name → `full_name`, `name` · role → `role`, `title` · email → `email` |
| G8 | `store_orders.shipping_address` (typed `Json`) | line 1 → `line1`, `address1`, `address_line1`, `street` · line 2 → `line2`, `address2`, `address_line2` · city → `city` · region → `region`, `state`, `province` · postcode → `postal_code`, `zip`, `postcode` |
| — | `terms_versions.sections` | **Confirmed, not a guess:** `[{ no, title, body }]` |

## Other value guesses (not JSON, but unverified)

- **Currency assumed USD**, because these tables have no currency column:
  - `store_orders.total_cents`, `processing_cents`, `shipping_cents`
  - `store_order_items` cents
  - `tk_trips` cents
- **`tk_services` row** is looked up by `code = "visit_china"`; the rates shown are that row's
  `group_code`.
- **`tk_trip_fees.status` matching:**
  - agreed fee ⇐ status matches `approv|active|accept`
  - proposed fee ⇐ status matches `propos|pending|await`
- **The trip page's line breakdown** is my arithmetic on the trip's stored rates. The total it
  shows is the stored `list_cents`, or the approved fee. The two could differ if the backend
  prices differently.
- **Status chips** for `merchant_status`, brand `status`, trip `status` and ASN `status` are
  coloured by keyword. The text is always the stored value.

## Decisions to check (stages 6–7)

1. **Direct reads of RLS-scoped tables with no list function**, chosen over untyped JSON
   functions where both exist:
   - Tables: `store_orders`, `store_order_items`, `dropship_listings`, `wh_asns`,
     `tk_client_projects`, `tk_stages`, `tk_client_quotes`, `tk_client_quote_lines`,
     `tk_trips`, `tk_trip_travellers`, `tk_trip_fees`, `tk_services`, `brand_projects`,
     `assistant_messages`, `tickets`.
   - Views: `pool_pledge_mine_view`, `pool_public_view`, `pool_public_events`,
     `assistant_session_mine_view`.
   - I preferred the typed tables over `ds_orders_page` and `wh_list_asns`, which return
     untyped JSON.
2. **A Visit China trip needs a turnkey project** (`p_project`). Users without one are sent to
   start an enquiry.
3. **Dropship pages for signed-in users with no organisation** show "join or create a
   company" (per your note that dropship is on for all 7 organisations).
4. **Copy left out because nothing backs it:**
   - response-time promises (24 h, 4 h, same day)
   - record-retention periods (7 years)
   - "Built before N times"
   - turnkey revenue and payback figures
   - the design's legal clause text (mock)
5. **The Buttons page uses inline SVGs**, because no icon package is installed.

## Correction to part 1

**`approve_quote(p_quote, p_terms_version)` exists.** In stage 3 I said there was no
customer function to accept a quote, because I searched for "accept" and missed it. It is
probably the customer accept path, and `api_approve_quote` is its API twin. It is still not
wired: accepting creates an order and a PI, which sits with the payment decision. Tell me when
to wire it.

## Where BRIEF.md was wrong or silent (stages 6–7)

- **No customer function to create or join an organisation**, though the brief's no-company
  state promises "join or create a company".
- **The brief lists no read path** for turnkey projects, trips, brand jobs, store orders or ASNs.
- **The published general terms (v1.1) contain only a "Terms being updated" placeholder.**
  `/terms` shows exactly that.
- **No customer mark-as-read for notifications**, and no customer reply for tickets or Octo.

## Still not verified (unchanged)

Nothing has been run signed in, and nothing has been looked at in a browser. Chrome remote
debugging was off. The two-account test is still to do, now across about 40 routes.

---

# Night report, part 3 — §3b answers wired (9 Dec, morning)

No write was executed. `npm run build` passed; one commit, pushed.

## Done

- **`complete_onboarding`** is the "join or create a company" action. It is on `/settings#company`,
  and every no-company state links there.
  - The form asks for full name, phone, company, country, city and kind of business.
  - `p_business_type` values `retailer`, `wholesaler`, `ecommerce`, `brand`, `hospitality`, `other`
    are **my guess** (the column is free text).
- **Passports are live**, in bucket `turnkey-passports`.
  - **Upload:** the browser uploads under the user's own session, then the app calls
    `tk_add_trip_passport`. If that call fails, the uploaded object is removed. JPG, PNG or PDF,
    10 MB maximum.
  - **View:** the server reads the path (RLS decides who may), signs a **60-second** URL and
    returns only the URL. It opens in a new tab with `opener` cut. No `<img>`.
  - **Delete:** the app reads the path, calls `tk_delete_trip_passport`, then removes that exact
    object.
  - No path is ever logged, rendered or put in an error message. Failures log a fixed string.
  - **Still a guess:** the path layout `<project_id>/<trip_id>/<traveller_id>.<ext>`. §3b names
    the bucket but not the layout. A wrong layout means the storage policy refuses the upload and
    nothing is stored. Please confirm the layout `tk_passport_file_visible` expects.
- **Both guarded forms are on**, and `src/lib/guarded.ts` is deleted.
  - **`wh_create_asn`:**
    - Arguments: own `p_org`, `p_warehouse` null, `p_source` default, `p_lines`
      `[{ sku_id, qty }]`.
    - The SKU list is active `wh_client_skus` rows, which is a new direct read.
    - Quantity is checked as 1–7 digits, and the date cannot be in the past.
  - **`create_brand_project`:**
    - Payload: exactly the §3b keys.
    - Logos go to `brand-logos/<org_id>/<random>-<name>`, and the org-id prefix is re-checked
      on the server.
    - The form fields for placement, run quantity, colours and languages are gone, because the
      payload has no keys for them.
- **`approve_quote`** is still not wired.

## Direct reads — RLS condition: NOT confirmed

I can't confirm RLS or policies with the access I have. The app only holds the anon key, there
is no Supabase CLI or database password on this machine, and no function exposes `pg_policies`.

What an anon probe showed (anon key, read-only):

| Object | Anon result | What it tells us |
|---|---|---|
| `store_orders`, `store_order_items`, `dropship_listings`, `wh_asns`, `wh_client_skus`, `tk_client_projects`, `tk_client_quotes`, `tk_client_quote_lines`, `tk_trips`, `tk_trip_travellers`, `tk_trip_fees`, `tk_services`, `brand_projects`, `assistant_messages`, `tickets` | 42501 permission denied | Anon has no grant, so signed-out visitors can't read them. Says nothing about RLS for signed-in users. |
| `pool_pledge_mine_view`, `assistant_session_mine_view` | 42501 permission denied | Same. |
| `pool_public_view`, `pool_public_events` | 200, 0 rows | Readable by anon; nothing visible today. |
| `tk_stages` | 200, **8 rows** | A lookup table (stage names). It has no `org_id`, so "org-scoped" doesn't apply. Not customer data. |

**What I need from you:** run `docs/rls-check.sql` in the Supabase SQL editor. It's read-only.
For each object it shows `rls_enabled`, the policy count and each policy's `USING` clause, and
for views the definition and `security_invoker`.

- Views matter most. RLS does not apply to a view itself, so the two `*_mine_view` views are safe
  only if they are `security_invoker` or filter by `auth.uid()` / `my_org_ids()` in the
  definition.
- I have **not removed anything**. No object showed evidence of having no policy, and taking the
  reads out would empty stage 6 on a guess.
- Send me the rows that fail and I'll take those reads out the same day.

## Guess list, updated

- **Resolved by §3b:** `wh_create_asn` lines, the `create_brand_project` payload, and the bucket
  names.
- **Still open:**
  - G1–G8 from part 2.
  - The passport path layout.
  - The `p_business_type` values.

## Part 3 follow-up (9 Dec, 11:30)

- **RLS: confirmed by you.** All 24 direct reads are safe (§3b). Nothing removed, and none of
  the views were touched.
  - Do not edit `pool_public_view`, `pool_public_events` or `quote_factory`: they run as their
    owner, so their `WHERE` clause is their only protection.
  - The pool page shows "You" or "Buyer in <country>" from `pool_public_view` and never renders
    `buyer_code`.
  - The quote page reads only `verified`, `country` and `province` from `quote_factory`.
- **Passport path: confirmed** as `<project_id>/<trip_id>/<filename>`. The code already used that
  layout, with filename `<traveller_id>.<ext>`, and registers the exact uploaded path. The upload
  control is hidden ("Uploads closed") when `tk_passport_can_upload` says no.
- **Guesses still open:**
  - G1–G8 (part 2).
  - `p_business_type` values for `complete_onboarding`.
  - The value guesses listed in part 2:
    - USD for currency-less tables
    - dropship cancellable statuses
    - volume bands
    - ticket categories
    - `p_channel = "portal"`

## Part 4 — §3c keys applied (9 Dec, 11:40)

No write was executed. Build passed; one commit, pushed.

### Which readers were wrong

| Reader | Verdict | What was wrong → what it reads now |
|---|---|---|
| `my_wallet_summary` | **Wrong** | "Committed" tried `held_minor` / `holds_minor` / `committed_minor` / `held_cents` / `holds_cents`, so it always showed "—". It now reads **`on_hold_cents`**. The "statement lines" I looked for don't exist, so that table is gone; the wallet now points to Documents for the statement. Also added `available_cents` (as a fallback for Available) and `pending_transfers_cents`. |
| `ds_dashboard` (G1) | **Wrong, all five keys** | `products_live`, `orders_today`, `awaiting_dispatch`, `low_stock` and `private_units` don't exist. It now shows products on store (from `dropship_listings`), `wallet.waiting_orders` / `waiting_cents`, `low`, `sync.failed_pushes`, the `store` block (domain, status, last sync, needs reconnect) and the `attention` list (relative links only). |
| `wh_portal_inventory` (G2) | **Wrong** | The list key is **`skus`**, not `items` / `stock` / `inventory` / `rows`, so the stock table was always empty. `bin` and `days_held` don't exist. Condition now comes from `status`, and the columns are on hand, reserved, available, **incoming**, **days of cover** and status. |
| `ds_order_detail_events` (G3) | **Partly wrong** | The payload has no timestamp, so my `created_at` / `at` / `occurred_at` were never there. `title` and `body` were right. It now also shows `amount_cents`. |
| `ds_channels_page` (G4) | **Mostly right** | `connections`, `status`, `store_url` and `last_sync_at` matched, and `platform` was matched via a fallback key. The sync log I looked for doesn't exist, so that section is removed. Added `shop`, `last_error`, the sync flags, and stores used of limit. |
| `tk_trip_estimate` (G5) | **Right** | `list_cents`, `lines[].label`, `lines[].total_cents` and `days` matched, two of them via fallback keys. Fallbacks removed. There is still no currency key, so USD is assumed. |
| `tk_request_trip` (G6) | **Wrong** | The id key is **`trip`**, not `trip_id` / `id`, so the redirect to the new trip after a request would never have happened. Fixed. |
| `my_account_team` (G7) | **Right** | `team`, `name`, `title` (via fallback) and `email` matched. Added `phone`, `office`, `hours` and `out_of_office`. |
| `store_orders.shipping_address` (G8) | Still a guess | Not covered by §3c. |

The fallback lists are gone: each reader now names one key per field.

### Value lists

- **Business type** (`complete_onboarding`): now only **Manufacturer**, **Retailer /
  e-commerce** and **Owner / director**. The server also rejects anything else. My six invented
  values are removed.
- **`save_company_interests`**: wired on `/settings#interests` with `sourcing`, `dropship`,
  `3pl`, `pools`, `brand`, `turnkey`.
  - There is no function to read back what's saved, and `company_interests` is not an approved
    direct read, so the boxes can't be pre-ticked.
  - The form says saving replaces the list, and requires at least one tick so a blank save
    can't wipe it.
  - If you approve reading `company_interests` (`service` where `org_id` in the user's orgs),
    I'll pre-tick the boxes.

### Still unconfirmed

- G8 shipping-address keys.
- The `my_wallet_summary` per-hold list container key.
- USD assumed where there is no currency key or column.
- Dropship cancellable statuses, volume bands, ticket categories, and `p_channel = "portal"`.

## Part 5 — §3d applied (9 Dec, 11:45)

No write was executed. Build passed; one commit, pushed.

- **Octo:** `p_channel` is now `drawer` (I had guessed `portal`, which was wrong).
- **Tickets:**
  - The form now asks how urgent, using only `urgent`, `high`, `normal` (the default) and `low`,
    with the 2h / 8h / 24h / 48h response shown. The server rejects anything else, so an unknown
    value can't silently get 24h.
  - The categories are a fixed list in `src/lib/tickets.ts` (`order`, `payment`, `sourcing`,
    `dropship`, `warehouse`, `general`), also checked on the server. Add to the list; don't rename.
  - The ticket list shows priority.
- **Wallet:**
  - The reader takes exactly the four keys. `reference` is now shown as "Wallet reference".
  - No per-hold list — confirmed that nothing is missing.
  - The code and GAPS.md both note that `on_hold_cents` includes escrow.
- **USD** confirmed; no change needed.
- **`company_interests`** is read and the six boxes are pre-ticked from it.
- **Dropship orders:**
  - Cancel is offered on every order that isn't already cancelled. My guessed status list is
    deleted.
  - If `ds_order_cancel` refuses, the customer sees its refusal: a business code like
    `ORDER_NOT_CANCELLABLE` becomes "Order not cancellable", and a message in the function's
    JSON is shown as is. A raw database error is still never shown.
- **Shipping address:** reads the confirmed `name`, `phone` and `country`. The address lines
  stay best-effort, and a missing key is simply not shown.

**Open guesses now:** only the two that §3d says can't be answered until `store_orders` has
rows — the address line keys and the cancellable statuses. Both now fail safe.

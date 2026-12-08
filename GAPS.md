# Backend gaps

Screens in the design that have **no backend function yet**. Build the UI as designed,
wire it to a clearly-marked stub, and add to this list. **Do not create tables for these.**

| # | Screen | What is missing | Notes |
|---|---|---|---|
| 1 | Close account | no function at all | — |
| 2 | Refund request (customer) | `issue_payment_refund` is staff-only | no customer-initiated path |
| 3 | Cancel a **sourcing** order | only dropship can cancel | `ds_order_cancel`, `cancel_store_order` are dropship |
| 4 | Claims on **sourcing** orders | `ds10_claim_open` is dropship-only | — |
| 5 | Accept terms | `publish_terms` is staff-only | no customer accept |
| 6 | Global search | no backing function | only `wh_stock_item_search` exists |
| 7 | Octo customer replies | session functions exist | reply path is `staff_assistant_reply` |
| 8 | Customer plan / subscription | plan functions are dropship SaaS | not a general customer plan |

## Added 9 Dec

**Visit China** was missing from the design entirely — the backend has had it all along
(`tk_trips`, `tk_trip_travellers`, `tk_trip_fees`, 18 `tk_*` trip functions, and a priced
`visit_china` row in `tk_services`). Three screens now exist: Visit China, Request a visit,
Trip detail.

## Audit notes, 9 Dec

- `products.hs_code` is 4 digits on some products (e.g. 3307). Most destinations want 6–8.
  The backend tracks this (`hs_code_status`, `ds_hs_short_codes_report`), so the product page
  should show the status beside a short code rather than presenting it as final. Not yet built.
- Turnkey BOQ lines have no per-line supplier or Incoterm column in the data model, so the
  "terms per supplier" wording in the UI has nothing to read from yet.

## Decided 9 Dec

- **Wallet only, no escrow.** Confirmed by Ashif.
- **Quote cart reads `quote_list_items` directly.** No function needed; RLS and column grants
  already do the work.

## Blocking: paying for goods from the wallet

There is no customer-callable function that charges the wallet for an **order** without creating
an escrow hold:

| Function | Charges wallet | Escrow hold | Works for orders |
|---|---|---|---|
| `pay_with_protection_wallet` | yes | **yes** | yes |
| `pay_service_proforma(method => 'wallet')` | yes | no | **no** — raises `NOT_A_SERVICE_PROFORMA` if `order_id` is set |
| `wallet_charge` | yes | no | service-role only, not callable from the app |
| `create_payment_checkout` | no — external provider | no | yes |

**Needed in the mother app:** a `pay_order_from_wallet(p_order, p_amount, p_idempotency_key)`
that mirrors `pay_service_proforma`'s wallet branch but accepts an order proforma. Until then the
Pay screen is a stub.

## Open product questions

- **Escrow vs wallet.** The design is wallet-only, no escrow. The database still has
  `escrow_holds`, `escrow_hold_approvals`, `get_store_order_escrow_info()`,
  `open_escrow_dispute()` and `pay_with_protection_wallet()`. These disagree.
  Blocks the payment screens.
- **Turnkey read path.** `turnkey_projects` holds 300 live rows and is publicly readable.
  Its primary key is `project_id`, not `id`, and there is no `slug` column.

## Found during the overnight build (build/overnight branch)

Format: screen · what is missing · what the UI does instead.

### Stage 1 — catalogues

- **Dropship catalogue · RPC refuses anon.** `get_dropship_catalogue` and
  `get_dropship_countries` return `42501 permission denied` for the anon role. Signed-out
  visitors see a "sign in to see dropship stock" state. The dashboard copy "You can browse all
  three catalogues signed out" is therefore wrong for dropship. Either grant the read to anon,
  or change the copy. *Product decision.*
- **Dropship catalogue · `variants` / `routes` are untyped Json.** The card needs a goods price
  and units on hand. `src/lib/dropship.ts` reads only `price_cents` and `stock_qty` from each
  variant and shows "Price on the product page" if they are absent. **The shape has not been
  checked against a signed-in response** — verify in the morning with a real account
  (read-only). `cost_cents` is never read.
- **Dropship catalogue · `p_page` base unknown.** Code passes 1 for the first page. If the
  function is 0-based, page 1 will show the second page. Page size assumed 24 (the design's
  "24 of 212 / Page 1 of 9").
- **Dropship catalogue · design filters with no backing parameter.** The tabs "On your store",
  "Your own stock", "New this month", "Low stock", "Out of stock"; the chips "Under US$ 5",
  "No battery or liquid"; and the Sort select. `get_dropship_catalogue` only takes
  `p_country, p_category, p_search, p_page`. Built: "All ready to ship", search, Ships-to.
- **Dropship catalogue · `images[]` may be storage paths.** Only full `https://` URLs are
  rendered; anything else shows the placeholder.
- **Turnkey catalogue · `hero_image_path` has no known bucket.** Values look like
  `turnkey/catalogue/1-robotic-cafe.jpg`; not found in `product-media`. Cards show the
  category in the picture slot, as the design's placeholder does.
- **Turnkey catalogue · data is thin.** On all 300 rows `lead_time_days`, `floor_area_m2` and
  `starting_budget_usd` are null today, so cards say "Lead time quoted per project". The
  design's chips ("Octopus Verified Factory", "Flagship", "Fleet", "New") have no column;
  only `is_starter_pick` is shown ("Starter pick"). "Installation included" filter has no column.
- **Turnkey catalogue · 26 overlapping categories.** e.g. "Construction & building" and
  "Construction & building materials"; "Light industry", "Light industry & manufacturing",
  "Light industry & factory". The tabs list them as stored. Data clean-up, not a front-end fix.

### Stage 2 — product pages

- **Anon has column-level grants, not table grants.** `select("*")` on `products`,
  `product_media`, `categories`, `turnkey_packages`, `turnkey_equipment` returns `42501` for
  signed-out visitors. Every select in `src/lib/types.ts` names only granted columns.
  Not granted to anon on `products`: `supplier_id`, `sku`, `hs_code_status`,
  `selling_points_raw`, `specification_raw`, `factory_model`, among others.
- **Product · HS status.** The audit note above asks for `hs_code_status` beside a short code.
  That column is not granted to anon. The page shows "Short code — to be confirmed for your
  destination" when `hs_code` has fewer than 6 digits, without reading the status column.
- **Product · design content with no column.** "In the box", "Certifications held",
  "Sample: Free", the factory number ("OCT-1132"), "Factory video", "RFQ response within 24
  working hours", and the numbered selling points (`selling_points_raw` is not granted).
  Not built. The seller panel shows only what the brief confirms: Octopus as principal,
  wallet, no escrow, origin country.
- **Product · `shop_record_view` not called.** It is a write on every page view. Left out
  so that no write ran overnight. Add it in the morning if wanted.
- **Dropship product · `get_dropship_product` returns untyped Json.** Same reader approach as
  the catalogue (`readDropshipProduct` in `src/lib/dropship.ts`): keys are the column names
  of `dropship_products` / `dropship_variants` / `dropship_routes`. UNCONFIRMED.
  "Processing" fee column, "Reserved", "Sold, 30 days", "Your retail", "Recent orders for
  this product", "Stock runs out in about N days", "Unpublish" and "Push update to store"
  are not built: they need a store listing context (stage 6, `ds_listing_get`,
  `ds_orders_page`) or a field that is not in the product payload.
- **Dropship product · margin preview is local only.** Saving the rule is `ds_pricing_save`
  (stage 6).
- **Turnkey project · no detail data today.** For anon, `turnkey_packages`,
  `turnkey_equipment` and `turnkey_project_sources` return 0 rows, and `overview_md`,
  `highlights`, `four_tests`, `earn`, `best_markets` are empty on the rows checked. The page
  reads them all and shows calm placeholders. The design's "Built before 14 times", "What
  your site needs" (power, water, drainage, ceiling, ventilation) and the "Save" button have
  no column or function.
- **Turnkey project · revenue and payback.** `turnkey_packages.monthly_revenue_*` and
  `payback_months_*` exist but are not shown: they are projections, and showing them is a
  product decision.

### Stage 5 — shipments, invoices, documents

- **Org-scoped reads are untested.** No signed-in test session was available overnight, so
  the column grants and RLS for the `authenticated` role on `shipments`, `documents`,
  `orders` and `organizations` were not exercised. The selects name explicit columns. Check
  with two accounts in the morning, as the brief's definition of done requires.
- **My shipments · no route columns.** `shipments` has no origin, destination or mode
  (sea/air), so the design's "Foshan → Jebel Ali" and "Sea · DDP" cannot be shown. The list
  shows code, `service_code`, status, ETA and order. The design's "2 on the water" chip is not
  built.
- **Shipment · tracking is `tracking_events_public(p_shipment)` → Json.** The shape is not
  typed; the reader accepts `tracking_events` column names. UNCONFIRMED. I did not read
  `tracking_events` directly: it is not in the brief's list of tables to read, and the
  public function is the one that applies customer-safe labels.
- **Shipment · "What is in this shipment" (cartons, CBM, gross weight, part 1 of 2) and
  "Share tracking"** have no backing column or customer function. Not built.
  (`get_public_dropship_tracking(p_token)` exists for dropship tokens only.)
- **Shipment · "Report an issue"** links to Support (`/support/new?shipment=`): sourcing
  claims are gap #4 above.
- **Documents and Invoices · no download path.** `documents.pdf_path` exists, but no bucket
  name or signing function for customers was found. The PDF link is a greyed-out stub.
  "Download all as ZIP", "Export CSV", "Download selected" and "Export list" are not built.
- **Documents and Invoices · `doc_type` values unknown.** There is no enum. Tabs are grouped
  by keyword (`src/lib/documents.ts`); invoices are the documents whose type matches
  invoice / credit / proforma / receipt / debit. Confirm the real values.
- **Invoices · status is derived.** Paid / Part paid / Overdue / Unpaid is computed from
  `amount_cents`, `paid_cents` and `due_at`, falling back to `documents.status`. 3PL invoices
  come from `wh_portal_invoices(p_org)` and are not merged in yet.
- **Invoices · billing details.** `organizations` has no tax number or address column (only
  `registration_no`, `city`, `country`), so the design's "TRN … Jebel Ali Free Zone" line shows
  only what exists.
- **Documents · "A document is kept for 7 years"** was left out: no retention rule was found to
  back the promise.

### Stage 3 — cart, RFQ, requests, quotes (UI only; no write was run)

- ~~**Quote cart · no read function.**~~ Resolved 9 Dec: direct read of `quote_list_items` is
  correct (BRIEF §3B). `/cart` now uses the brief's one-trip select with `products(...)` joined.
- **Quote cart · `quote_list_submit` takes only destination, city and notes.** The design's
  "Delivery terms", "Needed by" and "Consolidate into one shipment" have no parameters. They
  are written into `p_notes` as plain lines. "Empty cart" has no bulk function; not built.
- **Quote cart vs shop cart.** `shop_cart_*` (samples, stock, pools, brand, services, with
  deposits) is a different cart from the quote list. The top-bar cart icon and the design's
  "Quote cart" are the quote list. The shop cart has no screen yet and touches payment
  (stage 4 territory).
- **RFQ · no attachments, no drafts.** Neither `shop_submit_rfq` nor `submit_rfq` takes files,
  and there is no RFQ draft function. The save bar's "Save draft" is a disabled stub; "Discard"
  works (it resets the form). "Preview" is not built.
- **RFQ · destination country list.** There is no customer list of sourcing destinations
  (`get_dropship_countries` is dropship-only). The field is free text with suggestions from the
  organisation's past RFQs. The format `p_destination_country` expects (ISO-2 or name) is
  unconfirmed.
- **RFQ · Incoterm options.** "As the factory quotes" (no `p_incoterm`) or "DDP". The design
  offered "Ex-warehouse, Foshan", which is a dropship term, not a sourcing one.
- **Quote · no accept and no counter-offer function.** The only customer quote function is
  `reject_quote` (wired to "Decline"). `pp_accept_quote` is for pools. "Accept and create
  order" is a disabled stub, and Counter-offer points to Support. Accepting creates an order and
  a PI, so it belongs with the blocked stage 4 decision.
- **Quote · "History" timeline and "Wallet balance / Top up US$ N".** There is no quote events
  table. The wallet balance was left out on purpose: `my_wallet_balance` is stage 4, which you
  asked me not to start.
- **Quotes · tabs.** The design's "Countered" tab has no `quote_status` value. Built:
  Awaiting you (sent, viewed), Accepted (approved), Declined (rejected, superseded), Expired
  (expired, or past `valid_until`). Pool, turnkey and brand quotes live in other tables
  (`tk_client_quotes`, …) and are not merged in.
- **Requests · Make My Brand rows.** There is no customer list function for brand projects
  (only `brand_project_history(p_id)`), so the "Make My Brand" tab is not built. "Chase"
  (no reply in 48 hours) has no function. RFQ rows link to the Quotes list filtered by that RFQ,
  because there is no RFQ detail screen in the design.

### Stage 4, unblocked part — Wallet and Top up (no write was run)

- **`request_topup` · unit of `p_amount` unknown.** The sibling `submit_bank_transfer` takes
  `p_amount_cents` and `wallet_topups` stores `amount_cents`, but `request_topup` takes plain
  `p_amount`. Guessing wrong is a 100× error, so the Top up form ships **switched off**:
  `TOPUP_AMOUNT_UNIT = null` in `src/lib/topup.ts`. Set it to `"major"` or `"minor"` after
  reading the function, and the form goes live. Accepted `p_method` values are also
  unconfirmed (the form sends `bank_transfer`).
- **`confirm_topup` is not wired to the customer app.** It marks a top-up as received, and
  `p_provider_event` reads like a payment-provider callback. On a customer button it could
  let a buyer credit their own wallet without paying, unless the function refuses non-staff
  callers. Check the function's guard before anyone wires it.
- **Top up · card and local transfer.** Card needs the provider checkout
  (`create_payment_checkout`, not in scope), and local-currency transfer has no path. Both are
  shown disabled. The design's "2.9% gateway fee" is not shown: nothing in the data sets it,
  and fees are never hard-coded. Auto top-up has no function.
- **Top up · bank details.** No customer-readable remittance details were found, so the
  confirmation shows only the reference to put on the transfer.
- **Top up · currency.** `request_topup` has no currency parameter; the form is USD only.
- **Wallet · `my_wallet_summary` returns Json.** The page reads a held/committed figure and
  statement lines from it only if the keys exist. UNCONFIRMED. If it carries neither,
  "Committed" shows "—" and the statement shows an empty state.
- **Wallet · which organisation.** `my_wallet_*` take no org argument, so a user in several
  organisations sees whichever wallet the backend picks (`my_org_id()`). This needs the org
  switcher.
- **Wallet · "Due on orders"** is total − paid on orders in `pi_issued`, `deposit_pending` or
  `balance_pending`, per currency.
- **Wallet · refunds** go to Support (gap #2: refunds are staff-only).
- **Pay an order · stub at `/pay`.** It calls no function (see "Blocking: paying for goods
  from the wallet" above). The Invoices "Pay from wallet" link stays and now opens `/wallet`.

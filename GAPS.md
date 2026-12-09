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

## Answered 9 Dec — wallet

- **`request_topup` is in cents.** `p_amount` → `wallet_topups.amount_cents`, minimum 100.
- **`confirm_topup` is staff-only**, and permanently out of scope for the customer app.
- **Multi-organisation wallets are unresolved.** The wallet functions take no org argument;
  `request_topup` uses `my_org_id()` (singular). A user in several organisations gets whichever
  one that returns. Needs an organisation switcher, and possibly an org-aware wallet function.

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

- ~~**`request_topup` · unit of `p_amount` unknown.**~~ Resolved 9 Dec against the function
  source: cents (straight into `wallet_topups.amount_cents`, under 100 rejected). The form is
  live and sends minor units, `p_method = "bank_transfer"`. No currency argument — the
  function uses `current_platform_currency()`. `WALLET_DISABLED` and `NO_ORG` get their own
  messages.
- **Top up · card and local transfer.** Card needs the provider checkout
  (`create_payment_checkout`, not in scope), and local-currency transfer has no path. Both are
  shown disabled. The design's "2.9% gateway fee" is not shown: nothing in the data sets it,
  and fees are never hard-coded. Auto top-up has no function.
- **Top up · bank details.** No customer-readable remittance details were found, so the
  confirmation shows only the reference to put on the transfer.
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

### Stage 6 — pools, dropship store, 3PL, turnkey projects, Visit China, brand, channels (no write run)

- **Direct table reads with no list function** (RLS-scoped, like `quote_list_items`; please
  confirm each): `store_orders`, `store_order_items`, `dropship_listings`, `wh_asns`,
  `tk_client_projects`, `tk_stages`, `tk_client_quotes`, `tk_client_quote_lines`, `tk_trips`,
  `tk_trip_travellers` (never `file_path`), `tk_trip_fees`, `tk_services`, `brand_projects`,
  and the views `pool_pledge_mine_view`, `pool_public_view`, `pool_public_events`. Typed table
  reads were preferred over `ds_orders_page` / `wh_list_asns` because those return untyped
  Json.
- **Untyped Json readers G1–G9** (`src/lib/untyped.ts`): `ds_dashboard`, `wh_portal_inventory`,
  `ds_order_detail_events`, `ds_channels_page`, `tk_trip_estimate`, `tk_request_trip`'s return,
  `store_orders.shipping_address`. Every guessed key is listed in NIGHT-REPORT.md.
- **Two writes with guessed Json payloads ship switched off** (`src/lib/guarded.ts`):
  `wh_create_asn(p_lines)` and `create_brand_project(p)`. The forms are built and wired; the
  action refuses until the shape is confirmed.
- **Passports · upload and view are stubs.** The private bucket name is not known, so no
  upload (then `tk_add_trip_passport`) and no 60-second signed URL can be made. No passport is
  ever rendered, and `file_path` is never selected. Delete is wired to `tk_delete_trip_passport`;
  its return value (likely the storage path) is discarded, never logged. Whether the function
  also removes the storage object is unconfirmed.
- **Visit China · prices.** The request screen prices only through `tk_trip_estimate`. The
  landing page lists published rates read from `tk_services` (the group of the `visit_china`
  row) as "from"; nothing is hard-coded. The trip page breaks down the fee from the trip's own
  stored cents columns and shows the agreed `tk_trip_fees` amount when one is approved.
  `tk_trips` has no currency column — USD is assumed for its cents.
- **Visit China · `tk_request_trip` needs `p_project`.** A visit can only be requested against
  one of the organisation's turnkey projects; users without one are sent to start an enquiry.
  Cancelling a trip (`tk_cancel_trip`) is not wired — unclear whether customers may call it.
- **MOQ pools · opening a pool.** `open_pool` exists but was not wired (not in the brief's
  list); "Open a pool" points at the catalogue. `confirm_pool_deposit` takes `p_provider_event`
  like `confirm_topup` and is not wired.
- **Dropship order · cancel** is shown only for `merchant_status` values guessed to mean "not
  started" (`DS_CANCELLABLE_STATUSES`); any other value hides it. Claims (`ds10_claim_open`)
  are not wired: `p_kind` / `p_choice` values unknown. "Hold this dispatch" and "Resend to
  buyer" have no function.
- **Dropship store · costs** read `store_orders.total_cents` as USD (no currency column; the
  buyer's currency is `buyer_currency`).
- **3PL · charges, cycle counts, "plan a clearance".** `wh_portal_invoices` not merged in;
  charges point to Invoices. ASN detail/cancel not built.
- **Turnkey projects · BOQ approval, layout drawings, install checklist, "request a change"**
  have no customer function. The BOQ is shown read-only with "terms vary by supplier".
- **Turnkey enquiry · `tk_submit_enquiry`.** All nine arguments are required: unknown floor
  area is sent as `0`, "Something else" as an empty `p_catalogue_project`. Floor plan upload has
  no parameter.
- **Make My Brand · approve proof / sample / reject** would be `set_brand_project_status`;
  allowed customer transitions are unknown, so not wired. Brand kit and artwork upload not built.
- **My sales channels · connect, disconnect, API key, webhooks, AI connector** not built
  (`ds_channel_settings_save` takes untyped Json).
- **Correction to stage 3:** `approve_quote(p_quote, p_terms_version)` **does exist** — I missed
  it by searching for "accept". It is probably the customer accept path. Not wired: it creates
  an order and a PI, and you held stage 4. Decide before wiring.

### Stage 7 — settings, terms, close account, support, help, Octo, search, notifications, buttons (no write run)

- **Join or create a company · no function.** There is no create-organisation or join-organisation
  function. Every "join or create a company" state points to `/settings`, which for a user with no
  organisation offers a company-details form wired to `submit_kyc`. Whether `submit_kyc` creates an
  organisation is unknown. Joining an existing company needs an invite from its owner; no customer
  invite function was found (only `ds_team_invite*` for dropship).
- **Settings · editing.** Company details, team invites, addresses and notification preferences are
  read-only: no customer update functions for them were found (`save_ui_prefs` exists but
  notification preferences have no defined key). `save_company_interests` and
  `save_company_bank_account(p Json)` are not wired.
- **Terms · shape confirmed.** `terms_versions.sections` is a list of `{ no, title, body }` (read as
  anon). The page renders only what is stored; no legal wording is written in the app. The
  published general terms (v1.1) currently hold a single placeholder section, "Terms being
  updated". Accepting terms has no customer function (gap #5).
- **Close account** is a read-only checklist with a disabled button (gap #1). The design's record-
  retention periods are not shown.
- **Support · `create_ticket` categories** are not enumerated; the form sends guessed values
  (`order`, `payment`, `sourcing`, `dropship`, `warehouse`, `general`). No ticket thread view or
  customer reply function was found; attachments not built.
- **Octo · sending a message** is a disabled stub (gap #7). New chat (`start_assistant_session`),
  thumbs-up (`assistant_feedback_set`) and the history opt-out (`set_assistant_opt_out`) are wired.
  `log_assistant_open` is not called: it is a write on every page view.
- **Search** (gap #6) is assembled from plain reads: products by title (public), and orders,
  quotes and documents by code when signed in with a company. No search function.
- **Notifications · mark as read.** Only staff functions exist (`staff_notifications_mark_read`).
  "Needs you" tab not built (no field). Notification links are followed only when relative.
- **Buttons page** uses inline SVG icons: no icon package (Lucide) is installed, and adding one was
  out of scope overnight.

## Resolved 9 Dec (BRIEF §3b)

- **Join or create a company** → `complete_onboarding`, wired on `/settings#company`; every
  "join or create a company" state links there. `submit_kyc` is no longer used.
- **Passport upload and view** → bucket `turnkey-passports`, live. Upload goes from the browser
  under the user's session; view is a 60-second signed URL opened in a new tab; delete removes the
  row and then the stored object. Path layout confirmed 9 Dec:
  `<project_id>/<trip_id>/<filename>` (the app uses `<traveller_id>.<ext>` as the filename).
- **`wh_create_asn`** → live with the §3b shape (`p_warehouse` null, `p_lines` `[{ sku_id, qty }]`,
  SKUs from active `wh_client_skus`). `UNKNOWN_SKU` / `INVALID_QTY` handled.
- **`create_brand_project`** → live with the §3b payload; logos upload to
  `brand-logos/<org_id>/…`. Placement, run quantity and colours were removed from the form: the
  payload has no keys for them. `BAD_LOGO_PATH` handled.
- **Direct reads — all 24 confirmed safe** (BRIEF §3b, 9 Dec): every table has RLS with a policy;
  the five views are protected. `pool_public_view`, `pool_public_events` and `quote_factory` run as
  owner and rely on their own `WHERE` clause — do not edit them.

## Resolved 9 Dec (BRIEF §3c) — untyped JSON keys

All readers now use only the confirmed keys (`src/lib/untyped.ts`, `src/lib/wallet.ts`). Business
type uses the three values in the database; `save_company_interests` is wired with its six values.
Still open: `store_orders.shipping_address` keys (not covered by §3c); the per-hold list in
`my_wallet_summary` (its container key is not named, so it is not rendered); reading
`company_interests` to pre-tick saved services (not an approved direct read).

## Resolved 9 Dec (BRIEF §3d) and one standing note

- Octo channel is `drawer` (was `portal`). Ticket priority is limited to `urgent`, `high`,
  `normal`, `low` (sla_policies; an unknown value would silently get 24h). Category is the app's
  fixed list in `src/lib/tickets.ts`. USD confirmed. `my_wallet_summary` has exactly four keys and
  no per-hold list. `company_interests` read approved; the services form is pre-ticked.
- **Unknowable until `store_orders` has rows:** the `shipping_address` key shape beyond `name`,
  `phone`, `country`, and which statuses allow cancel. The address renders defensively; Cancel is
  offered on every non-cancelled order and `ds_order_cancel`'s refusal is shown.

> **Revisit when escrow is retired — "Committed" includes escrow.** `my_wallet_summary.on_hold_cents`
> is `wallet_holds` (status `open`) **plus** `escrow_holds` (`held`, `partially_released`,
> `disputed`). The Wallet page labels it "Committed" and shows the sum as is. When the escrow path
> goes, that sum should change too, or the number will silently include holds that no longer
> belong to the wallet model.

## Audit fixes, 9 Dec (customer-portal audit)

What the audit asked for, and what the front end now does. Nothing here added a
table or a function; the three items that need the mother app are called out at
the end.

**P0 — one payment story.** `src/lib/payments.ts` is now the only place that
describes what the portal can do with money. `WALLET_ORDER_PAYMENT` is `false`
while `pay_order_from_wallet()` does not exist, and every screen that mentions
the advance, the balance, or paying an order reads its words from there: RFQ,
Quote detail, Quote cart, Wallet, Pay, Invoices, Help, the sourcing product
panel, and all three turnkey screens. The RFQ no longer says "30% from your
wallet locks the order"; `/pay` is the one explainer every screen links to, and
Invoices offers "How payment works" instead of a "Pay from wallet" button that
only opened the wallet. Top up stays — `request_topup` is live — and now says
what topping up does and does not do. **Flip `WALLET_ORDER_PAYMENT` to `true`
when the function lands and every screen follows.**

**P1 — counts.** The sidebar badges were literals (`4` and `3`) in `nav.ts`.
They now come from `src/lib/counts.ts`, which reads the same org-scoped `rfqs`
and `quotes` the lists read, through the same status helpers. Each badge means
"waiting on you", and each has a tab behind it to check against: Quotes already
had "Awaiting you", and Requests has a new "Needs you" tab (`?need=1`) that
counts the same rows. A count that is unknown or zero draws no badge. The
dashboard's hard-coded dropship dash is a live total from
`get_dropship_catalogue`, or an explicit "sign in to see" when the RPC refuses
anon.

**P1 — dropship availability and price.** `inStock()` in `src/lib/dropship.ts`
reads `stock_status`; an unknown value counts as "do not promise". A card
offers "Push to store" only with stock behind it **and** a goods price to price
from; otherwise it offers "Request pricing", "Ask us to restock" or "Check
availability", all of which open a Support ticket carrying the product id
(`/support/new?dropship_product=…`). The tab is "All dropship stock", not "All
ready to ship", because the RPC has no stock filter. On the product page a
landed figure is no longer presented as usable unless the goods price and the
route's freight are both published: an incomplete split gets a warning and the
margin preview is withheld. A genuine `US$ 0.00` still shows as a price; only an
absent one reads as unpriced.

**P1 — RFQ.** The form states what sending costs ("free, nothing charged to
your wallet, no limit"), because neither `shop_submit_rfq` nor `submit_rfq`
takes a fee or an allowance. Attachments still cannot go on an RFQ, so the
field now says exactly what to do instead and links straight to a ticket.

**P1 — refunds.** One form, one destination. Both entry points on the Wallet
use `REFUND.href` and the same two sentences, which match `/refund`: finance
reviews it, approved money returns to the wallet as credit against the invoice,
and leaving the wallet is a return to the funding account.

**Naming.** "Quote cart" everywhere (the Sourcing catalogue said "Quote list"),
and "Request a quote" in place of "Apply for RFQ", "New RFQ", "New request" and
the top bar's "+ New".

**Turnkey.** The catalogue says "N turnkey project options", not "N complete
businesses we have built and shipped", and points people at us for sites
already installed. `src/lib/turnkey-categories.ts` folds the overlapping
categories into one tab per heading (the part before the first `&`), so "Light
industry", "Light industry & factory" and "Light industry & manufacturing" are
one tab filtering on all three with `.in()`. Derived from the live facets, not
a hard-coded list.

**Countries.** `src/lib/countries.ts` spells codes out with
`Intl.DisplayNames`, so the dropship destination selector and the route table
read "United Arab Emirates", not "AE". The value sent to the backend is still
the code, and the RFQ datalist keeps the stored value with a spelled-out label.

### Still needs the mother app or the data

1. **`pay_order_from_wallet(p_order, p_amount, p_idempotency_key)`** — until it
   exists the trial wording above is the honest description, not a workaround.
2. **RFQ attachments** — neither submit function takes files. A `p_attachments`
   argument, or a documented bucket for RFQ files, would let the field be real.
3. **Catalogue data** — one dropship fan says "5 speeds" in its title and "6
   speeds" in its description; `turnkey_projects.category` still holds the 26
   overlapping strings the grouping above papers over. Both are column edits.

## Dropship freight and markets, 10 Dec

**What was actually wrong.** The portal looked as though Octopus shipped to one
country. It does not: `site_settings['dropship.supported_countries']` lists 14
(AE, SA, GB, US, DE, FR, NL, AU, CA, SG, KW, QA, BH, OM), and
`set_dropship_markets` has always let a merchant set their own, refusing only
when an account manager has locked them — and nothing is locked. Two things hid
that. The portal never offered the control, so every merchant sat on the AE row
staff had assigned. And `shipping_rate_cards` holds **one row** — YunExpress
Economy, AE, with-battery — so even a merchant who added a country would have
had nothing to price with.

**Markets are now the merchant's.** `/dropship/markets` lists the supported
countries from `site_settings` and saves through `set_dropship_markets`. A
locked account gets a read-only panel naming its account manager's decision
instead of a form. `MARKETS_LOCKED`, `MARKET_UNSUPPORTED` and `MARKETS_EMPTY`
come back as sentences.

**Freight is compared, not stepped through.** The product page quoted one
country at a time behind a Show button, because `get_dropship_product` takes a
single `p_country`. `src/lib/dropship-freight.ts` now quotes every market
through `get_dropship_quote`, cheapest service each, and the page shows goods,
processing, shipping, landed and transit side by side — the split the design
board asks for. It also drops the old filter that hid any market without an
active route: a market with no rate card is listed and labelled
(`{ok:false, code:"NO_RATE_SET"}`), because hiding it is what made AE look like
the only destination.

Two rules that file keeps, and must keep: it never reads `shipping_cost_cents`
or `shipping_markup_pct` — `get_dropship_order_quote` adds those for staff only,
and they are Octopus's carrier cost and margin — and it never fills a missing
figure with a zero.

### Still needed

1. **The YunExpress rate card.** One lane is loaded out of 14 countries. The
   rates are Ashif's negotiated contract rates and cannot be derived or guessed:
   a wrong row makes merchants price listings below cost. Load path already
   exists: `preview_shipping_rate_card_import` → `save_rate_card_import` →
   `approve_rate_card_import`, or `publish_shipping_rate_card` per lane. Per
   country and service it needs base price, per-100 g price, weight step, max
   weight, transit days, fuel surcharge, volumetric divisor, remote-area fee and
   the battery / liquid / magnet / powder flags. Staging first, then production.
2. **Country of dispatch (origin).** Asked for, and not modelled anywhere:
   `shipping_rate_cards` and `dropship_routes` carry a destination only, and
   every lane is Foshan-out. Letting a merchant choose Foshan vs Dubai needs an
   origin column on both, rates per origin, and a stock-by-warehouse check
   before an origin can be offered. Phase 2, after the rate cards land.

### YunExpress rate sync (10 Dec)

`supabase/functions/yunexpress-rate-sync/index.ts`, deployed to
octopus-b2b-staging.

The carrier API has no rate-card download. Its only pricing call is spec 2.4,
`GET {ADDR}/api/Freight/GetPriceTrial?CountryCode=&Weight=&PackageType=`,
which answers "what does this parcel cost". `shipping_rate_cards` stores a
formula. So the sync quotes five weights per lane (100 g to 2 kg), fits
`base + per-100g` by least squares, then checks the fit back against every
sample and **rejects** any lane it cannot reproduce. That guard is the point:
YunExpress usually prices first-weight-plus-additional, which is exactly this
shape, but a banded lane fitted as a line is wrong in the middle and nothing
would announce it — merchants would just sell under cost. Verified against
synthetic lanes: a true base-plus-step lane is recovered exactly, a banded one
is refused.

Four rules in the file, all load-bearing: sample then verify; propose through
`save_rate_card_import` and never publish (a human runs
`approve_rate_card_import`); abort the run on any non-USD quote rather than
store CNY in a cents column; fold fuel into base/per-100g and set
`fuel_surcharge_bp` to 0, because `TotalFee` already contains it.

Known limits. The table is keyed `carrier|method|country`, so a lane holds one
row — where a battery and a general service map to the same method the dearer
is kept, since underpricing a battery parcel is the costly error. Service
names map to economy/standard/express by keyword in `methodFor()`; an
unrecognised name is reported, not guessed.

Not yet runnable: `YUNEXPRESS_BASE_URL`, `YUNEXPRESS_CUSTOMER_NUMBER` and
`YUNEXPRESS_API_SECRET` must be set as function secrets. Until then it answers
`NOT_CONFIGURED` and calls nothing.

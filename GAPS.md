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

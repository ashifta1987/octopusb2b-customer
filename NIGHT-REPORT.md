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

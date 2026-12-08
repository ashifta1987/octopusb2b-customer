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

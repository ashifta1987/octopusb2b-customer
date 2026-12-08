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

## Open product questions

- **Escrow vs wallet.** The design is wallet-only, no escrow. The database still has
  `escrow_holds`, `escrow_hold_approvals`, `get_store_order_escrow_info()`,
  `open_escrow_dispute()` and `pay_with_protection_wallet()`. These disagree.
  Blocks the payment screens.
- **Turnkey read path.** `turnkey_projects` holds 300 live rows and is publicly readable.
  Its primary key is `project_id`, not `id`, and there is no `slug` column.

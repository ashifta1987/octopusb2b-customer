# Octopus B2B customer experience audit

13 December 2026 · Customer app · Baseline a8e67c7

## Release priorities

1. **P0 — remove misleading purchase actions.** The customer can review a sourcing quote but cannot accept it online. The apparent payment action opens an explanation and a top-up prompt. The preview gives both pages a support path. Before enabling transactions, test quote expiry, one order per acceptance, actual deposit terms, payment failure, retry and receipt in staging.
2. **P1 — preserve the customer’s place.** Direct sign-in generally lands on Octo. A customer signing in during a task needs the intended internal route, selected item and safe filters restored. Test guest to signed-in RFQ, sample and support handoffs. Do not carry private form data through URLs.
3. **P1 — reconcile reporting.** Move list pagination, filters and counts to the server. Test above each list cap, with two companies and two currencies. A dashboard drill-down should show the same records for the selected company, period and status. Keep inaccessible balances distinct from zero.
4. **P2 — improve navigation on small screens.** The fixed 248 px sidebar consumes much of a phone viewport. Test a collapsible drawer at 360, 390 and 768 px, with keyboard focus return and an always-visible current section. Keep the desktop menu order.

## Journey checkpoints

| Journey | Check before release |
| --- | --- |
| Ask Octo → catalogue → RFQ → Requests | Return to the selected item after authentication, preserve quantities and show one trackable request after retry. |
| Quote → order → payment → invoice | Use actual terms and one order reference. A support ticket must never imply approval, a debit or a receipt. |
| Dropship → sample → store → claim | Retain variant and destination. Identify assisted store setup and provide a private path for evidence. |
| Stock → inbound → shipment → support | Preserve the booking or tracking reference, identify the last update and make exceptions actionable. |
| Turnkey → enquiry → project → visit | Retain the package, quote version and trip reference across handoffs. Verify permissions before any document change. |
| Wallet → refund → plan → closure | Distinguish requests from completed changes and show pending amounts, blockers and review status. |

## Scope and evidence

All 55 route templates were inventoried and tested for navigation mapping. Browser checks of the existing app covered all 43 fixed URLs and two public details. The invitations URL redirected to sign-in. The remaining ten details were reviewed from source and navigation tests. No order, payment, support ticket, cancellation or account change was submitted. Browser checks covered headings, menu selection and horizontal overflow at the connected desktop width. They do not certify mobile behavior or completed transactions.

The existing app highlighted two sidebar entries on the dropship catalogue and both turnkey project routes. RFQ, cart, payment, refund, settings and documents had no sidebar selection. The preview uses exact route segments, explicit parent sections and separate blue focus and selection states. Search and notifications use their own workspace tabs. Settings and Documents are direct account links. The search hint no longer advertises a command or keyboard shortcut that the app does not implement.

## Page checklist

P0 marks a purchase blocker or misleading financial action. P1 marks a task or data issue. P2 marks a usability improvement. Actions are recommendations unless explicitly attributed to the preview.

| Route | Evidence | Priority | Finding or recommended change |
| --- | --- | --- | --- |
| `/account/invitations` | Redirect | P1 | Unauthenticated entry redirects to sign-in. Show the invited company and role again before joining, and confirm the active company afterwards. |
| `/brand` | Browser | P2 | Include the latest job status, next owner and due date beside the brand job reference. |
| `/brand/new` | Browser | P2 | Move print requirements next to the artwork step and offer a clear route for buyers without artwork. |
| `/cart` | Browser | P1 | The quote list reads up to 50 items. Disclose the limit and preserve selections when moving to an RFQ. |
| `/dashboard` | Browser | P1 | Keep company and reporting dates visible on drill-down. Reconcile filtered counts against list pages with smaller read limits. |
| `/documents` | Browser | P1 | The 500-row query can hide older documents. Add server paging, statement type and date filters. |
| `/dropship-catalogue/[product_id]` | Source | P1 | Carry the chosen destination, variant and quoted shipping lane through to sampling. |
| `/dropship-catalogue/[product_id]/sample` | Source | P1 | Ordering depends on variant availability. Keep the product reference when asking the team about missing variants. |
| `/dropship-catalogue` | Browser | P1 | The guest sign-in action drops the intended page. Restore country, search and product context after authentication. |
| `/dropship/new` | Browser | P2 | Distinguish a request to source a product from publishing an existing product to a store. |
| `/dropship/orders/[number]/claim` | Source | P1 | The form cannot accept evidence attachments. Provide a secure upload path tied to the claim reference. |
| `/dropship/orders/[number]` | Source | P1 | Separate shipment tracking, margin and cancellation. Confirm the order number before cancellation and show eligibility. |
| `/dropship` | Browser | P1 | Small order and request result windows need a full-history link. Show channel connection and latest sync together. |
| `/help` | Browser | P2 | Offer issue-specific links to support with a prefilled topic and the last viewed help article. |
| `/integrations` | Browser | P1 | Connection is assisted by an account manager. State this before promising sync and show pending connection requests. |
| `/invoices` | Browser | P1 | Replace the 500-document window with server totals by currency. Distinguish pro formas, invoices, credit notes and receipts. |
| `/notifications` | Browser | P1 | Unread is the default but customers cannot mark messages read. Add a persisted read action or default to All until available. |
| `/octo` | Browser | P2 | Separate guided guest answers from signed-in chat. Offer a visible handoff and update staff replies without requiring refresh. |
| `/orders/[code]/cancel` | Source | P1 | After sending a cancellation request show pending review, order reference and timeline. Do not imply immediate cancellation. |
| `/orders/[code]` | Source | P0 | Pay opened an unavailable flow. This preview routes the order reference to payment help. Verify settlement in a separate payment project. |
| `/orders` | Browser | P1 | The list uses a 500-record window. Move totals and filters to the server so prior orders remain discoverable. |
| `/pay` | Browser | P0 | Wallet payment for goods is unavailable. Preview removes the top-up prompt and links to invoices and a contextual payment ticket. |
| `/plan/cancel` | Browser | P1 | Pause is preselected. Require an explicit pause or cancel choice and show when the change takes effect. |
| `/plan` | Browser | P2 | Use the current subscription and next charge as the comparison baseline. Show the effect of changing plans on connected stores. |
| `/pools/[code]` | Source | P1 | Put quantity, total commitment, deposit and release conditions together immediately before joining. |
| `/pools` | Browser | P2 | Surface remaining quantity and deadline together. Paginate beyond the 200-pool query window. |
| `/products/[slug]` | Browser | P2 | Keep the selected price tier, quantity and destination together when adding to the quote list. |
| `/products` | Browser | P2 | Make active category, minimum order and lead-time filters removable individually. Preserve list position on return. |
| `/quotes/[code]` | Source | P0 | Acceptance is disabled and the 30/70 split is calculated locally. Preview labels estimates and links the quote to Support. Use agreed terms before enabling acceptance. |
| `/quotes` | Browser | P1 | Quotes and RFQs are read separately with 300-row limits. Filter by RFQ server-side before applying limits. |
| `/refund` | Browser | P1 | Show the eligible balance, original funding source and expected review time before submission. Link to the request after submission. |
| `/requests` | Browser | P1 | The page combines 200 RFQs, 100 pledges and separate sample and dropship reads. Add stable paging and an RFQ detail timeline. |
| `/rfq` | Browser | P1 | Preserve product, quantity and destination on return from sign-in. Save drafts and provide a submission reference linked to Requests. |
| `/search` | Browser | P1 | Search returns at most 24 products and 10 rows per account type. Add full results by type. Preview corrects the header promise and missing slug fallback. |
| `/settings/close-account` | Browser | P1 | Keep blockers actionable. Carry the close-account topic into Support and explain the final irreversible step. |
| `/settings` | Browser | P2 | Group company identity, user permissions, notifications and account closure. Preview provides a direct menu link. |
| `/shipments/[code]` | Source | P1 | Put last event time, next milestone, documents and exception support together. Keep the shipment reference on handoff. |
| `/shipments` | Browser | P1 | The list is capped at 100 shipments. Reconcile status counts with paged rows and support tracking-number lookup. |
| `/shipping` | Browser | P2 | Connect the freight guide to the selected destination and terms when starting a quote. |
| `/sign-in` | Browser | P1 | The callback accepts a return destination but many entry links omit it. Use validated internal return paths and keep non-sensitive filters. |
| `/style/buttons` | Browser | P2 | Keep this design reference out of normal customer navigation. Include selected, disabled and keyboard focus examples. |
| `/support/new` | Browser | P1 | The form cannot attach files. Add private attachments and retain relevant references. Preview adds payment context. |
| `/support` | Browser | P1 | Make waiting-for-customer cases prominent and support paging past the 200-ticket window. |
| `/terms` | Browser | P2 | Show the applicable version and effective date next to the support action. Preserve topic when opening a ticket. |
| `/turnkey/[project_id]` | Browser | P2 | Keep package, equipment configuration and budget attached to the enquiry and factory visit request. |
| `/turnkey` | Browser | P2 | Distinguish browsing a business opportunity from managing an existing project. Preview eliminates the overlap in selection. |
| `/turnkey-projects/new` | Browser | P1 | Carry catalogue and package selection into the enquiry. Show the expected reply and project reference after submission. |
| `/turnkey-projects` | Browser | P1 | BOQ approval is offline. Link to the project team with the BOQ version and show the current approval state. |
| `/visit-china/[id]` | Source | P1 | Provide explicit confirmation and identify the traveller before deleting passport data. Mask identifiers in shared views. |
| `/visit-china/new` | Browser | P2 | Explain the project prerequisite and preserve entered visit dates if the buyer must create an enquiry first. |
| `/visit-china` | Browser | P2 | Group upcoming visits and past trips. Put fee, itinerary status and required traveller actions together. |
| `/wallet` | Browser | P0 | A statement link opened Documents and the wallet cannot pay goods orders. Preview labels the destination accurately. Reconcile available credit separately from balance. |
| `/wallet/top-up` | Browser | P1 | Before funding, explain eligible uses, confirmation time and transfer reference. Show a pending transfer after submission. |
| `/warehouse/inbound` | Browser | P1 | Review SKU, carton counts and expected arrival before booking. Provide a reference and receiving instructions. |
| `/warehouse` | Browser | P2 | Make stock, booked inbound and received quantities easy to compare. Offer history beyond the initial 20 records. |

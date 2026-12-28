# Store Builder release review

Keep the customer change in draft. A passing design score, inventory check or simulation does not authorize a release.

## Private merchant checks

1. Create or reopen a saved draft with one merchant account. Select 1–20 dropshipping listings from My Products. Each must support a single unit.
2. Check the destination and postcode. Run **Check stock and prices**. The server uses the saved selection, approved listings, current eligibility, processing fees and fresh USD delivery quotes. The report is a point-in-time check. It does not reserve inventory or change the public price.
3. Resolve held items in My Products. A proposed minimum price uses the existing 15% margin and rounds payment fees up to the cent. Review each proposed increase before saving. The action rechecks the saved revision and costs. Changed figures require another review.
4. Use **Rehearse an order** for success, decline, expiry, stock loss and amount mismatch. These are local simulations. They cannot charge, dispatch or refund a real order.
5. Add a public support address and returns policy. Review the saved website against the same revision. Stock checks expire after five minutes. The server rechecks the draft and pricing when a publication is attempted. Publication is a separate merchant decision and remains subject to release approval.

## Optional custom domains

Keep `STORE_DOMAIN_ROUTES` **unset on the customer portal**. A dedicated catalogue deployment uses a server-only JSON array of approved bindings at build and runtime. The following example is fictitious.

```json
[{"domain":"shop.example.com","handle":"cccccccc-1111-4000-8000-111111111111"}]
```

- Confirm merchant ownership of both the requested domain and the existing published handle. Use the hosting provider's exact DNS verification records. The merchant form checks syntax only and never provisions a domain.
- After separate approval, configure the dedicated deployment, verify HTTPS, then confirm the root redirects to its own catalogue path. Check product pages, policies and artwork. Unknown hosts, foreign handles, sign-in, account routes and writes must be unavailable. Canonical search links continue to use the primary catalogue URL.
- To revoke a binding, remove it from the approved list, rebuild the dedicated deployment and verify removal before releasing the provider binding. Use an empty array for a disabled catalogue deployment. Never switch a connected merchant domain to the customer portal.

## Before any release

- Obtain approval for the exact reviewed commit. Keep checkout disabled. No schema or data changes are included.
- Verify a controlled merchant account and real carrier responses, including unavailable stock, quote failure and an expired price check. Check remote images, a physical phone and Safari.
- Verify partner account eligibility and a controlled provider sandbox payment separately. Confirm an authoritative status, duplicate handling, reservation release, refund and fulfilment handoff. Local fixtures cannot establish provider access or delivery to a warehouse.
- Confirm the previously approved build is available for rollback. If checks fail after an approved rollout, stop publication, restore the previous build and separately reconcile any merchant edits. Reverting code does not revert saved drafts.

## Delivery review (M42)

- Review the market, postcode if provided, service, estimated days and duty terms. The delivery limit is the most a single shipment can cost while keeping the minimum margin after rounding fees up. A missing carrier rate still blocks review even if the limit is positive.
- Repeat the review if the quoted service, delivery window, duties, destination, fees or listing changes, even when the price stays the same. A stock or parcel change during quoting invalidates the check. The five minutes start when the stock check begins and include time spent waiting for quotes.
- A sandbox business accepting its own cards does not establish permission to take payments for another merchant. Check platform entitlement, the merchant's authorization and the receipt destination separately. Keep checkout off.

## Merchant payments (M43)

In the signed-in Store Builder, select **Design & publish → Merchant payments**. Choose the existing or new account path. **Check my account** reads the current company's owner roles, dropshipping service, verification and saved product selection. Run **Check stock and prices** on the same draft for the sixth check. Reports expire after five minutes. Changing the draft or closing the panel clears the account result. Review notes contain no personal contact details, identifiers or financial credentials. Copying them is optional.

Both paths are for preparation only. No application, onboarding link, permission grant, provider call, payment, refund or fulfilment task is created. A failed read or missing verification produces a hold. The existing catalogue approval and publication controls remain separate.

### Operator review

1. Identify who will sell the goods and receive funds. For an existing business, confirm partner eligibility, the exact registered redirect URI and account administrator consent. For a new business, first establish the supported account model and region with Airwallex. Do not infer eligibility from another business's card activity.
2. Check the partner application's granted permissions separately from merchant verification and the merchant's enabled payment methods. The proposed online acceptance integration uses payment_acceptance:read and payment_acceptance:write. M43 requests neither permission.
3. To inspect configuration coverage offline, pipe a JSON array of descriptors into `node scripts/store-payment-preflight.mjs <preview-branch>` with the branch name as the argument. Each descriptor must contain only `key`, `target` and `gitBranch`. Never pipe an environment export or values. Missing or repeated required entries or a non-isolated setting return exit code 1. Invalid input returns 2. Code 0 only means the required names were found. The activation flag is reported separately. Every result holds checkout.
4. Before requesting release approval, obtain independent evidence of merchant authorisation, payment method activation, receipt verification, duplicate handling, refund reconciliation and the warehouse handoff. A shared receipt endpoint or rehearsal cannot prove a merchant transaction. No staging access or provider writes are part of this review.
5. To remove M43, revert its code change on the review branch and rerun the suite. There is no new table, credential, hosted callback or persistent merchant state.

Airwallex references include [authorising existing customers](https://www.airwallex.com/docs/developer-tools/partner-connections/implement-your-authorization-flow/existing-customers), [online payment acceptance](https://www.airwallex.com/docs/developer-tools/partner-connections/integration-guides/online-payment-acceptance) and [payment activation verification](https://www.airwallex.com/docs/connected-accounts/onboarding/kyb-and-onboarding).

## Merchant orders (M44)

Open **Store Builder → Merchant orders** as the verified company and dropshipping owner. The panel reads the latest 200 dropshipping records across channels. It excludes samples and records flagged as tests before loading linked Octopus checkouts. The limit applies before filtering. The catalogue itself remains enquiry-only.

- **Needs review** flags inconsistent amounts, duplicate attempts, missing payment evidence, unresolved refunds, holds and conflicting shipment records. Check wallet or credit payments separately. A missing checkout alone cannot establish nonpayment.
- **Awaiting payment** distinguishes unpaid, pending and ended attempts. No retry or charge is initiated.
- **Warehouse review** means a processing order has a matching recorded USD payment and no detected blocker. Confirm stock allocation, address and picking separately. This review cannot reserve stock or authorise dispatch.
- **In transit** requires a shipped status and a tracking reference. **Closed** covers consistent cancellations, full refunds and recorded deliveries.
- The checkout base is compared with the Octopus order total. The checkout total must also equal its base plus surcharge. Shopper retail income, fees charged by a payment provider, payouts and settlement are outside this comparison.

Search by order number, SKU, channel, country or issue. The panel reads again on refresh. Closing or hiding it clears its results, and an open review expires after five minutes. Follow the existing order link for more context. Any changes in a separate workflow require the appropriate approval.

The screen accepts no payment credentials. It invokes no Airwallex endpoints, payment writes, shipping bookings or inventory changes. To roll back, revert M44 on the review branch, including the shared owner check, and rerun the payment and order review tests. There are no schema changes.

## M45 merchant launch rehearsal

Keep catalogue publication and permission to take payments separate. The local rehearsal uses fake merchant and shipping responses. It exercises the application actions and public projection. It cannot verify hosted database permissions or prove a provider transaction.

1. Run `node --test tests/store-readiness.test.mjs` with a Node runtime supporting TypeScript stripping and module hooks. Check that invalid names, malformed email, blank returns, a changed revision and changed delivery terms stop publication. No supplier costs or private product IDs should appear in the shopper view.
2. Run `node --test tests/*.test.mjs scripts/store-agent.test.mjs scripts/hosted-store.test.mjs`, build with isolated settings and run `node_modules/.bin/tsc --noEmit`. Verify the portal build without a domain mapping separately from the dedicated catalogue build.
3. In a disposable local store, edit a selected product's store, confirm autosave and inspect stock, shipping, margin and duty terms. Compare the private review to the saved revision. Check that publishing stays disabled until the merchant approves. Keep payment onboarding and order review read-only.
4. Publish **only to the local fixture**. Compare the catalogue and product prices at phone and desktop widths. Confirm checkout is off. Withdraw the fixture, reload both public URLs and expect 404. Reopen the editor and confirm the saved draft and selection remain. Repeat with an unavailable item and ensure publication is blocked.
5. Before any rollout, compare the reviewed commit with the candidate, verify browser checks including Safari on that commit and identify the last working deployment. A cancelled check or an older commit leaves verification incomplete. Record approval for the exact release and rollback scope. Keep the current deployment if approval is missing.
6. Keep payment activation blocked until partner access, merchant consent and provider-side payment, reconciliation, refund and fulfilment evidence are verified under separate authorization. Local payment simulations and Octopus account checks alone cannot establish this.

The M45 code change has no schema or environment migration. For an approved code rollback, restore the known working deployment and repeat read-only domain, product, private proposal and checkout checks. Withdrawing a merchant catalogue is a separate action and requires its own authorization.

## M46 production approval

Keep the PR in draft until the release owner approves the specific head and base. If either changes, check the diff and repeat verification. Do not include an account connection, charge, refund, merchant publication, DNS change, database migration or fulfilment action in a code release.

- Record the PR number, head and base commits, production deployment currently serving the portal and the proposed rollback target.
- Require successful checks on the reviewed revision. The PR browser suite uses a local, anonymous two-item catalogue with no provider calls. Chrome, Edge, Firefox and WebKit cover 320, 390 and 1440 CSS pixels. The native Safari job checks desktop. Verify both enquiry states, both missing pages and the absence of checkout controls. A hosted browser check does not exercise authenticated merchant operations.
- Review the local merchant rehearsal, permission tests, reconciliation exceptions, inventory holds, portal build and type check. Treat simulated payments separately from provider evidence.
- If approved, verify the deployed source against the approved tree. Check merchant access, stock, pricing and the public catalogue read-only. Stop on a missing or misrouted store, unexpected payment controls, incorrect prices, leaked private data, or unavailable owner controls. Follow the approved rollback scope and repeat these checks. Do not unpublish a merchant store to roll back the app.

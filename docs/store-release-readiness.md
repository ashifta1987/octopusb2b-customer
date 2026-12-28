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

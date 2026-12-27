# Airwallex Payment Settings preview

The signed-in owner opens My Account → Dropshipping Management → Payment Settings.
The owner connects an existing sandbox business via Airwallex Partner Connections.
Only payment acceptance read and write are requested. Production requests fail closed.
An OAuth grant does not prove that the business has an enabled card payment method.

## Preview setup

Use the customer app preview with staging Supabase only. Apply payment-settings.sql only in staging.
Add only the approved synthetic company to merchant_sandbox.pilots. Set these server-only variables on the dedicated trusted preview branch.

- MERCHANT_PAYMENT_SANDBOX=true
- AW_PARTNER_SANDBOX_ORIGIN set to the exact trusted HTTPS preview origin
- AW_PARTNER_SANDBOX_CLIENT_ID and AW_PARTNER_SANDBOX_CLIENT_SECRET from the Airwallex Partner sandbox app
- AW_PARTNER_SANDBOX_KEY set to 32 independent random bytes encoded as 64 hex characters
- AW_ZAYAD_TEST_ORG set to the single approved synthetic merchant's staging UUID

Register the exact origin plus /api/merchant-sandbox/callback with Airwallex.
Do not use platform API keys, live credentials, the Octopus purchasing account or a shared production database.
The operator must be a verified dropshipping owner in one company. A sandbox merchant must sign in and authorize the selected account at Airwallex. Revoke access there before removing the local connection. Removing the local connection forgets the stored tokens only.

## Checkout drill

Open the private test checkout in Payment Settings. Use only Airwallex sandbox card details.
Verify the returned status and the order reference. Payment confirmation is based on server readback.
For an interrupted test, check the status before resuming. If the provider session expired, resolve the intent in Airwallex sandbox, then check the status again. An unexpected late success requires review.
The preview uses one synthetic DS-000056-01 at US$25.99 delivered to the UK, a five-unit test allowance and a single pending order per company. It keeps the latest order plus 20 prior records in encrypted staging state. It cannot create a public checkout, submit warehouse orders, debit a wallet, or record production revenue. The order history is for this drill only. It is not a payment ledger.
Before a wider release, replace the test allowance with a transactional stock reservation, bind real delivery details and published pricing, integrate verified provider events and reconciliation, and implement merchant-authorized fulfilment and refunds.

Run with Node 24, the app dependencies and @electric-sql/pglite available.

```sh
node --test tests/merchant-sandbox.test.mjs tests/payment-settings.test.mjs tests/zayad-sandbox.test.mjs
```

These tests use in-memory PostgreSQL and simulated provider responses. They cannot establish Airwallex readiness.
To disable, turn off MERCHANT_PAYMENT_SANDBOX and redeploy the preview. Keep the encryption key protected until pending tests are reconciled.

## Phase 6C · Zayad orders and fulfilment

Apply zayad-availability.sql after payment-settings.sql in staging only. It returns null without the selected private staging dispenser or the existing pilot session checks. The same product ID has a private staging variant DS-001924-01 and Zayad display SKU DS-000056-01. Keep their inventory separate. Zero staging stock blocks payment creation and dispatch. The test allowance is capped at five and never changes warehouse balances.

Before Partner approval, open Dropshipping Management → Payment Settings on the sandbox-zayad-payments-6c branch alias as the verified pilot owner. Use the staging password sign-in provided for this destination. It authenticates the demo account with Supabase using its existing credentials and never creates users. Run order rehearsal takes a fresh availability snapshot, reserves one unit in memory and uses a simulated payment transport and an ephemeral key. Zero eligible staging stock now stops the rehearsal. It discards the entire result after rendering and cannot call the gateway or write a hosted order. The only hosted database operation in that component is the eligibility read.

After approval, the connected sandbox flow uses server readback. An on-time successful payment records its fulfilment entry atomically. The merchant approves the test order, then simulates picking, packing, dispatch and delivery. Each step records an actor and time in encrypted storage. The browser receives no actor ID. Dispatch generates a TEST-GB reference only. A pre-dispatch cancellation releases the simulated unit once and keeps the payment marked paid for separate refund review. No refund, shipping label, carrier communication, physical stock change or staff task is issued. Stale transitions fail and open work blocks unlinking or switching provider accounts.

To roll back, disable the preview and restore the previous branch build. Drop only public.ds_zayad_sandbox_units() in staging after the preview is disabled. Preserve encrypted connection state for any unresolved test payments.

## Saved Zayad sandbox orders

Apply zayad-orders.sql after zayad-availability.sql only on the enrolled demo database.
Use Dropshipping Management → Sandbox orders on the protected preview. Creating a saved
test order simulates payment and holds one selected test dispenser. The original GET
rehearsal remains a dry run. Neither path submits a payment or a carrier booking.

Holds are private to this pilot. Dispatch consumes one unit of the dedicated test bin
and posts an adjust_out movement with its ZYT reference. The staff request board shows
Finance, Warehouse and Operations cards. Each active step requires a staff submission
and an HQ review. The merchant can cancel before dispatch. Cancellation releases the
hold and leaves simulated refund review separate. A tracking number starting TEST-GB
is usable only in this sandbox. The order history survives a page refresh.

Run zayad-board-test.sql as a single transaction including the final rollback with at
least one eligible unit free. It creates temporary synthetic staff data and tests the
two service RPCs without any staff login. Never commit those fixtures. To disable,
restore the previous preview and revoke authenticated access to ds_zayad_orders.
Reconcile open holds before restoring the old availability function and reverting
the two queue source references. Retain order history and stock movement evidence.

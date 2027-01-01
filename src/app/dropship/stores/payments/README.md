# Store payment settings

My Stores exposes sandbox settings for active hosted projects and the original workspace. The handler rechecks ds_projects on each request. It has no payment, order submission, wallet mutation or refund API. Production accepts only the customer app origin. Manual methods are preferences only.

## Sandbox setup

Use separate keys per environment. The production host is app.octopusb2b.com. For trusted previews only set PG_TEST_ORIGIN to the exact preview origin without trailing slash. Set PG_TEST_SEAL to a random 32-byte hex key. On a trusted server compute the hex HMAC-SHA256 of gateway-rpc-v1 using the decoded key, then SHA-256 of that UTF-8 hex string. Substitute the final hex digest for __PROOF_HASH__ in vault.sql and apply once per database. The runtime uses the authenticated customer client and the RPC checks store ownership again. No database service key is needed.

For each sandbox app set PG_TEST_{AIRWALLEX,STRIPE,PAYPAL,RAZORPAY}_ID and the matching _SECRET. Use only sandbox partner apps, Stripe development Connect client ID with test secret and Razorpay test-capable development app. Set PG_TEST_AIRWALLEX_SCOPE to approved sandbox scopes and PG_TEST_PAYPAL_PARTNER to the sandbox partner merchant ID. Register the following return URL for each provider, replacing PROVIDER with airwallex, stripe, paypal or razorpay.

    https://APP_HOST/dropship/stores/payments?callback=PROVIDER

Return within 10 minutes using the same signed-in merchant session. Check the masked account suffix against the provider dashboard. Remove test grants in the app before archiving stores and revoke them at the providers. Clear the disposable sandbox database after testing. Archived projects become inaccessible, and permanent project deletion cascades to the connection rows.

## Verification and remaining work

Run CHROMIUM_PATH=/path/to/chrome node qa/gateways.cjs with Playwright available. Tests use the actual route handler with simulated viewer, database and provider responses, plus a local HTTP server. Verify the Next build, signed-in preview, actual PostgREST grants and all provider redirects separately before considering integration complete.

PG5–7 use a pure scenario simulator. It models one pre-fulfilment sale with full reversals and no outgoing work. Before enabling transactions implement provider-specific signed webhook ingestion, amount/currency validation against trusted quotes, persistent idempotency and accounting, credential refresh, revocation and deletion lifecycle, manual verification, refund and dispute handling and settlement imports. Keep fulfilment and order writes independently disabled.

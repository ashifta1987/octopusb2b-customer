# Store payments preview

The My Stores link is preview-only for active hosted projects. The handler rechecks ds_projects on each request. It has no payment, order submission, wallet mutation or refund API. Production rejects the route. Manual methods are preferences only.

## Sandbox setup

Use a trusted preview with a fixed HTTPS host. Scope all secrets to the reviewed preview branch only. Do not grant access to untrusted previews. Set PG_TEST_ORIGIN to the exact origin without trailing slash. Apply vault.sql to a dedicated disposable sandbox Supabase project and set PG_TEST_DB_URL and PG_TEST_DB_KEY to its URL and server-only service key. PG_TEST_SEAL must be an independent random 32-byte key encoded as hex.

For each sandbox app set PG_TEST_{AIRWALLEX,STRIPE,PAYPAL,RAZORPAY}_ID and the matching _SECRET. Use only sandbox partner apps, Stripe development Connect client ID with test secret and Razorpay test-capable development app. Set PG_TEST_AIRWALLEX_SCOPE to approved sandbox scopes and PG_TEST_PAYPAL_PARTNER to the sandbox partner merchant ID. Register the following return URL for each provider, replacing PROVIDER with airwallex, stripe, paypal or razorpay.

    https://PREVIEW_HOST/dropship/stores/payments?callback=PROVIDER

Return within 10 minutes using the same signed-in merchant session. Check the masked account suffix against the provider dashboard. Remove test grants in the app before archiving stores and revoke them at the providers. Clear the disposable sandbox database after testing. Archived projects become inaccessible, with no automatic purge.

## Verification and remaining work

Run CHROMIUM_PATH=/path/to/chrome node qa/gateways.cjs with Playwright available. Tests use the actual route handler with simulated viewer, database and provider responses, plus a local HTTP server. Verify the Next build, signed-in preview, actual PostgREST grants and all provider redirects separately before considering integration complete.

PG5–7 use a pure scenario simulator. It models one pre-fulfilment sale with full reversals and no outgoing work. Before any production release implement provider-specific signed webhook ingestion, amount/currency validation against trusted quotes, persistent idempotency and accounting, credential refresh, revocation and deletion lifecycle, manual verification, refund and dispute handling and settlement imports. Keep fulfilment and order writes independently disabled.

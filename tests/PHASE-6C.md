# Zayad sandbox checkout

Run from the customer repository with Node 24 and @electric-sql/pglite available.

```sh
node --test tests/zayad-sandbox.test.mjs tests/store-mcp.test.mjs tests/store-mcp-consent.test.mjs tests/store-builder.test.mjs scripts/hosted-store.test.mjs
node tests/store-mcp-db.mjs
```

The tests create an in-memory PostgreSQL database with synthetic identities and a dispenser fixture. The sandbox runs the customer reader migration, checks My Products eligibility and uses the store builder margin calculation. Publication, warehouse units and payment outcomes are simulated. The test runner explicitly supplies expiry and cancellation events. Each run discards its database.

No public checkout, customer address collection, payment provider calls, credentials, wallet debits, order exports or fulfilment are involved. Local transactions run on one PGlite connection. A separate provider sandbox and multi-connection tests are needed before a release.

The merchant should connect a provider through a private onboarding flow. A future server integration must verify the merchant account, provider confirmation, currency, amount and order before accepting payment. Keep the Octopus fulfilment charge separate and require merchant authorization. Never grant payment authority to the catalogue MCP.

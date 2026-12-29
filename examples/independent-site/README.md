# Independent website pilot

Keep Store Studio for hosted drafts. Independent connections never read or modify those drafts, prices or publications.

1. Apply database/independent-sites.sql once to a compatible Octopus database before deploying the customer code. Requires the existing merchant, catalogue, audit and pgcrypto functions. Only owners manage sites.
2. Open Store Studio → Connected sites. Choose country and name. Enable automatic inclusion only if all future eligible public single-unit imports should appear. Otherwise select individual items. Review delivery and set the final USD price per item. Country is a label, not a shipping guarantee. Blank prices remain pending.
3. Set OCTOPUS_STORE_KEY as a private hosting environment variable. Run node examples/independent-site/server.mjs on Node 24 behind HTTPS. The sample is a public catalogue. No checkout. Each open page replaces its catalogue every minute, with a 15-second shared cache. Removed products disappear. Sold-out products are omitted. A returning eligible item retains its previous settings. Review prices when costs change.
4. Optional public read-only MCP. Enable only for a public catalogue. Add the displayed URL to a client supporting unauthenticated remote MCP. Ask it to use get_storefront and build_site_brief to build the site. This does not enable merchant OAuth or model writes. Disable the link to invalidate it. A website key rotation affects the website only. Disconnect revokes both.
5. Run node --test examples/independent-site/check.test.mjs and PGPORT=<disposable-local-port> node database/sites.test.cjs with pg installed. The latter creates temporary test roles and objects in a rolled-back transaction. Never point it at a shared instance.

Rollback by reverting the app commit and revoking execution on ds_site_feed(text,uuid) and ds_site_manage(text,uuid,jsonb) from anon and authenticated. Preserve tables for recovery. Existing hosted links and the single-product OAuth pilot are separate.
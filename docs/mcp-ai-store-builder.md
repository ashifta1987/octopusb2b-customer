# OctopusB2B MCP AI Store Builder

## Merchant workflow

From My stores, open MCP AI Store Builder. The independent website manager also links to it. Enter the country first, delivery postcode as needed, store name and style. The product list uses eligible single-unit items from My Products. Choose products with individual margins or apply a margin to the selection. Search and selection changes preserve choices outside the filter.

Prices are USD cents. The existing 15–70% target and estimated 3% fee follow the hosted builder. The calculation includes goods, handling and a quoted delivery service. It excludes tax and advertising. A final server check recomputes each selected price before calling the database. Prices are fixed at creation. Future cost changes need a merchant review. The selected design style personalizes the first prompt. Reopening the link in Connected sites builds a fresh minimal prompt. Existing sites retain their individual visibility and retail price controls.

Only after explicit approval, the owner creates a new public read-only catalogue. Anyone with the URL can read visible products, including subsequent visible additions. Disable the link in Connected sites to stop future reads. A client may retain data it has already copied. The same URL works as the connection target for each supported client. Each client requires separate setup. The public connector has two read-only tools. The private owner assistant remains separate. The website prompt requests server-side catalogue refresh and preview before publication. Actual sync depends on the generated site and its hosting.

## Checkout in the website prompt

The copied public prompt and the public MCP tool `build_site_brief` share the same generator. It asks the website builder to verify the store and get approval for a plan before coding. The plan covers product discovery, a cart, Buy Now, guest checkout, a payment simulation and a clearly labelled demo confirmation. Live payment and order submission stay off. No merchant credentials are included. A separate provider sandbox requires explicit approval, test configuration and isolated records. Do not count the simulation as a tested gateway.

The MCP feed supplies product availability and retail prices. It cannot reserve stock, take payments, create orders or fulfil them. A new prompt changes future builds. To revise an existing site, paste the prompt in its original conversation and review the changes privately.

## Deployment and verification

Review the migration in database/mcp-builder.sql after independent-sites.sql and site-assistant.sql. It adds a request identifier, unique index and owner RPC. The RPC saves the site, listings and public handle atomically and checks the public feed before commit. It issues no checkout, payment, wallet or order operation. Owner rights, KYC, eligibility and public visibility use existing policies. Price suggestions are workflow checks. Existing owners still have their existing ability to set manual prices through the independent-site API.

Apply the database change before releasing the customer code in an approved environment. Run the production build and verify a signed-in owner can open /dropship/connected-sites/build. Use an approved test catalogue to check both remote clients, stock changes, access revocation and real mobile and desktop layout. Confirm that other websites remain unchanged. Revert the application first if needed. Disable individual public links through the owner interface. Retain site records.

## Automated checks

Run the Store Builder, hosted page and independent site suites with Node 24. The local DOM checks use qa/mcp-preview.cjs and qa/mcp-ui.cjs with esbuild and jsdom. Use database/sites.test.cjs only against a disposable local database. It checks owner permissions, revocation, duplicate requests, atomic rollback and store isolation.

The PR browser suite mounts the builder with synthetic merchant data at 1440, 390 and 320 pixels. It tests the actual public HTTP route against a local database fixture with two MCP client profiles. These checks do not sign in to either third-party app. For manual verification use a dedicated authorised catalogue, connect each client separately and disable the temporary link after testing.

# Octopus B2B — Customer portal

A **satellite** front end for the Octopus B2B platform. It has no backend of its own.

- **Mother database:** Supabase `qrawnqpxvtjmgncxmffu` — 363 tables, 1,198 functions, shared with the main app
- **Customer app:** https://app.octopusb2b.com (app.hostoctopus.com is an alias of the same deployment)
- **Working website:** https://www.hostoctopus.com
- **Design:** the 50-artboard customer design is the specification

## Rules

1. **Never create a table, a migration, or a second Supabase project.** The backend is finished.
2. **Never add a service-role key.** It bypasses every RLS policy in the live database. Only the publishable key belongs here.
3. **Never open the mother app's repo in the same workspace.** It is live and running the business.
4. Anything missing goes in `GAPS.md` — it is not invented.

## Getting started

```bash
npm install
cp .env.example .env.local     # add the publishable key
npm run dev
```

## How data access works

Three patterns. Using the wrong one is the main way this goes wrong — see `BRIEF.md`.

| Pattern | Where | Example |
|---|---|---|
| Public table read | catalogue data, RLS filters it | `from("products")` → live only |
| Org-scoped table read | signed in, RLS scopes to `my_org_ids()` | `from("orders")` |
| Function call | dropship, warehouse, wallet, cart, **all writes** | `rpc("shop_cart_add", …)` |

**Do not add your own org filter** to a pattern-2 query. RLS has already applied it; a second filter hides rows.

## Types

`src/lib/database.types.ts` is generated from the live schema — 363 tables and 1,198 function
signatures. Regenerate after any backend change:

```bash
npm run types
```

The schema is large enough that supabase-js's select-string inference returns `never`.
Name the shape with `Pick<Row<"table">, …>` in `src/lib/types.ts` and pass it to
`.returns<T>()`. Type safety is preserved — a wrong column still fails to compile.

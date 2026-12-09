# yunexpress-rate-sync

A Supabase Edge Function. It runs on **Deno**, not on Next.js, so it uses
`Deno.serve` and a `jsr:` import that Node's TypeScript cannot resolve.

`supabase/functions` is therefore excluded in `tsconfig.json`. Without that,
`next build` type-checks this file against the browser/Node libs and fails with
"Cannot find name 'Deno'" — which is exactly what broke the first deploy of
this branch.

Deploy and run it with the Supabase CLI or MCP, never through the Next build:

    supabase functions deploy yunexpress-rate-sync --project-ref <ref>

Secrets it needs (set them in the dashboard, never in code):
`YUNEXPRESS_BASE_URL`, `YUNEXPRESS_CUSTOMER_NUMBER`, `YUNEXPRESS_API_SECRET`.

The CNY→USD rate is **not** one of them. It is read from `fx_rates` — the
approved rate finance sets on Admin → Currency — so there is one rate for the
whole platform instead of a second copy living here that could drift.

First run should be a dry run — it writes nothing and returns every fitted row
and every rejected lane with its reason:

    {"dry_run": true}

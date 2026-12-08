# Which model to use, and when

For building this app in Google Antigravity. The rule behind all of it:
**match the model to the cost of being wrong, not to the size of the task.**

A catalogue page that renders badly is a five-minute fix. A payment screen that charges the
wrong wallet, or a query that shows one company another company's orders, is not.

## The models

| Model | What Google built it for | Speed | API price /1M |
|---|---|---|---|
| **Gemini 4 Carbon** | deepest long-horizon reasoning | slowest | $4 / $20 (rose 1 Dec) |
| **Gemini 4 Neon** | between Carbon and Hydrogen; Antigravity's default | 99 tok/s | $3 / $15 |
| **Gemini 4 Hydrogen** | rapid everyday execution | 173 tok/s | $1.50 / $7.50 |
| **Orchestrator (Neon)** | Neon plans and reviews, Hydrogen does the edits | — | mixed |
| **Claude Opus 5.5** | frontier reasoning | — | — |
| **Claude Sonnet 5.5** | fast frontier | — | — |

## By stage

Stages are from `BRIEF.md` §8.

| Stage | Screens | Model | Why |
|---|---|---|---|
| **1** | Dropship + Turnkey catalogues | **Neon** or **Claude Opus 5.5** — single model, not Orchestrator | This sets the pattern every later screen copies. You need to read the reasoning directly and catch a wrong approach in two files, not fifty. |
| **2** | Product · Dropship product · Turnkey project | **Neon** | Dense pages, real commercial rules on them (Incoterm per product, 1 pc minimum, price tiers). |
| **3** | Cart · RFQ · Requests · Quotes · Quote | **Orchestrator (Neon)** | Pattern is set; mostly forms and lists against known RPCs. |
| **4** | Orders · Order · **Pay** · **Wallet** · **Top up** | **Carbon** or **Claude Opus 5.5** | Money. A wrong wallet call or a missed `order_transition_allowed` check has a real cost. Do not economise here. |
| **5** | My shipments · Shipment · Invoices · Documents | **Orchestrator (Neon)** | Lists and detail views. |
| **6** | MOQ pools · dropship store · 3PL stock · turnkey projects · Visit China · Make My Brand · sales channels | **Orchestrator (Neon)**, except **Visit China** | Volume work. Visit China handles passports — see below. |
| **7** | Settings · **Terms** · Support · Help · Octo | **Neon**, Terms on **Carbon / Opus** | Terms is a legal document under Hong Kong law. Wording matters. |

## By task, regardless of stage

**Use the strongest model available for:**
- Anything touching **money** — wallet, payment, refund, order cancellation, invoices
- Anything touching **who can see what** — org scoping, `my_org_ids()`, RLS behaviour
- **Passports** on Visit China — private bucket, 60-second signed URLs, 30-day purge. Get this wrong and you leak identity documents
- **Terms and conditions** wording
- Debugging anything where the cause is not obvious after one attempt

**Orchestrator (Neon) is right for:**
- A list page, a detail page, a form, where a working example already exists in the repo
- Translating a `design/*.dc.html` file into a Tailwind page
- Repetitive work across many similar screens

**Hydrogen alone: don't.** Not for this project. It is the speed tier, and your main risk is a
model inventing a table or skipping an RLS rule, not a model being slow. Use it only inside
Orchestrator, where Neon reviews what it writes.

## Rules that matter more than the model choice

1. **Never switch model inside a stage.** A new model re-litigates the last one's decisions and
   you end up with two styles in one feature. Switch between stages.
2. **Run the four-question check whenever you change model.** Paste:
   > Before writing code: (1) which tables do you read directly and which need an RPC?
   > (2) where does the sourcing catalogue's data come from? (3) what is `turnkey_projects`'
   > primary key? (4) what do you do when a screen needs data that doesn't exist yet?

   Correct answers: per `BRIEF.md` §3 · the `products` table, not a function · `project_id`,
   with no `id` and no `slug` · add it to `GAPS.md` and stop. A model that misses the third one
   has not read the brief — switch rather than argue.
3. **`npm run build` before any stage is called done.** The types are generated from the live
   schema, so a wrong column fails at build instead of in front of a customer.
4. **If any model writes a migration or asks for the service-role key, stop it.** That is the
   signal it has misunderstood the architecture, whatever else it got right.
5. **Two accounts, deliberately,** before any stage touching org-scoped data is accepted. One
   company must not see another's rows.

## Cost note

Carbon rose to $4/$20 per million on 1 December, so it is now dearer than Neon, not cheaper.
Use it where the reasoning justifies it — money, permissions, legal text — and Neon or
Orchestrator everywhere else.

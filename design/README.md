# The design — 54 screens, as source

Every screen of the customer portal, as the HTML it was designed in. **This is the visual
specification.** Read the file for the screen you are building before you build it: it carries
the exact colours, spacing, wording, table columns, chip states and link targets.

Open any file in a browser to see the screen.

## How to read these files

They use a small artifact runtime, so a few tags are not standard HTML:

| Tag | Meaning |
|---|---|
| `<x-dc>` | the artboard root — ignore it |
| `<helmet>` | head content hoisted into the page |
| `<sc-for each="x in list">` | a repeat — becomes `.map()` in React |
| `<sc-if cond="...">` | a conditional — becomes `{cond && ...}` |
| `{{x.field}}` | a binding — the data comes from `renderVals()` at the bottom of the file |
| `data-props='{"$preview":{...}}'` | the artboard size — ignore it |

The sample rows in `renderVals()` are **mock data for the picture**. Replace them with the real
query or RPC from `BRIEF.md` §3. Never copy a mock value into production code.

Styling is inline because these are artboards. In the app, use Tailwind and the tokens in
`BRIEF.md` §5 — match the look, not the markup.

## Where to start

| Screen | File |
|---|---|
| Shell reference (sidebar, top bar, tab strip) | any file — they share it |
| Dashboard | `Main.dc.html` |
| Sourcing catalogue | `Catalogue.dc.html` |
| Dropship catalogue | `DropshipCatalogue.dc.html` |
| Turnkey catalogue | `Turnkey.dc.html` |
| Product | `Product.dc.html` |
| Button system | `Buttons.dc.html` |

`canvas.json` holds each board's title and size, and the reading order of all 54.

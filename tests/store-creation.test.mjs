import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reactClient } from "./react-client.mjs";
import { readDraft } from "../src/lib/store-builder.ts";
import * as agent from "../src/lib/store-agent.ts";
import * as scoring from "../src/lib/design-score.ts";
import * as design from "../src/lib/store-design.ts";
import * as conversation from "../src/lib/store-conversation.ts";
import { freshContent } from "../src/lib/studio-content.ts";

const id = "aaaaaaaa-aaaa-4000-8000-aaaaaaaaaaaa";
const second = "bbbbbbbb-bbbb-4000-8000-bbbbbbbbbbbb";
const item = {
  id, title: "Cable", category: "Cables", description: "Braided",
  goodsCents: 88, handlingCents: 25, minQty: 1,
  image: "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/cable.png",
};
const draft = { ...readDraft(null), country: "AE" };
const concept = { name: "Tide Desk", headline: "Cables for your desk", theme: "sea" };
const input = {
  current: draft, products: [item], shipping: new Map([[id, { cents: 484 }]]),
  phase: "ready", country: draft.country,
  preferences: { name: "", focus: "", count: 1, marginBp: 2500, theme: "sea" },
  modelConcept: concept,
};

test("first merchant draft matches normalized data regardless of field order", () => {
  assert.equal(agent.draftKey(draft), agent.draftKey(readDraft(draft)));
  const a = { ...draft, productIds: [id, second], prices: { [id]: 999, [second]: 1299 } };
  const b = { ...a, prices: { [second]: 1299, [id]: 999 } };
  assert.equal(agent.draftKey(a), agent.draftKey(b));
  for (const patch of [{ country: "GB" }, { productIds: [second, id] }, { prices: { [id]: 998 } },
    { headline: "New text" }, { studio: freshContent() }, { feeBp: 301 }]) {
    assert.notEqual(agent.draftKey(a), agent.draftKey({ ...b, ...patch }));
  }
});
test("the shopper preview and saved design use one category-aware preset and local pricing", () => {
  const offer = agent.prepareStore(input);
  const store = conversation.previewOf(offer.draft, input.products);
  assert.equal(store.design.preset, "module");
  assert.deepEqual(store.design, readDraft(offer.draft).design);
  assert.equal(store.checkoutEnabled, false);
  assert.equal(store.products.length, 1);
  assert.equal(store.products[0].priceCents, 899);
  assert.ok(offer.lines[0].marginBp >= input.preferences.marginBp);
  assert.ok(!JSON.stringify(store).includes(id));
});
test("switching styles preserves merchant text, existing price and contact details", () => {
  const old = { ...design.defaults(design.themes[0]), intro: "Our collection", mark: "TD" };
  const current = { ...draft, productIds: [id], prices: { [id]: 1799 }, design: old,
    email: "help@example.test", returns: "Contact support",
    studio: { ...freshContent(), copy: { [id]: "Personalized", [second]: "Removed" } } };
  const next = { ...input, current, modelConcept: { ...concept, theme: "clay" } };
  const store = agent.prepareStore(next).draft;
  assert.equal(store.design.preset, "linen");
  assert.equal(store.design.intro, old.intro);
  assert.equal(store.design.mark, old.mark);
  assert.equal(store.prices[id], 1799);
  assert.equal(store.email, current.email);
  assert.equal(store.returns, current.returns);
  assert.deepEqual(store.studio.copy, { [id]: "Personalized" });
  assert.deepEqual(agent.prepareStore({ ...next, keepDesign: true }).draft.design, old);
});
test("invalid GPT replies cannot silently fall back or control listings, price or checkout", () => {
  for (const modelConcept of [null, false, {}, { ...concept, name: "Desk\nShop" },
      { ...concept, prices: {} }, { ...concept, productIds: [second] },
      { ...concept, checkoutEnabled: true }, { ...concept, headline: "<unsafe>" }]) {
    assert.throws(() => agent.prepareStore({ ...input, modelConcept }));
  }
});

const mount = reactClient(process.cwd());
const source = readFileSync("src/components/store-builder/StoreAgentPanel.tsx", "utf8");
function run(check, options = {}) {
  const saves = [], requests = [];
  const props = {
    draft, products: input.products, shipping: new Map(input.shipping), canEdit: true,
    country: draft.country, countryLabel: "United Arab Emirates", phase: "ready",
    onApply: async value => { saves.push(value); return true; },
    ...options.props,
  };
  return mount(props, async ui => {
    const approve = async () => ui.click(ui.nodes("input").find(n => n.type === "checkbox"));
    const rename = async (field = ui.nodes("input")[0], value = "New shop") => {
      await ui.act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
        field.dispatch("input", { inputType: "insertText" });
      });
    };
    await check({ ...ui, saves, requests, approve, rename, props });
  }, ({ modules, load }) => {
    Object.assign(modules, {
      "./StoreCanvas": { StoreCanvas: () => null },
      "./StoreConversation": { StoreConversation: () => null },
      "@/components/detail": { Card: ({ children }) => children },
      "@/components/catalogue/parts": { buttonClass: { primary: "", secondary: "" } },
      "@/lib/dropship": { usd: String },
      "@/lib/store-agent": agent,
      "@/lib/store-design": design,
      "@/lib/design-score": scoring,
      "@/lib/store-conversation": conversation,
      "@/app/dropship/store-builder/hosted-actions": {
        generateStoreConcept: async brief => {
          requests.push(brief);
          return options.generate ? options.generate() : { ok: true, concept };
        },
      },
      "@/app/dropship/store-builder/review-actions": {
        checkStoreProposal: options.verify || (async () => [item]),
      },
    });
    return load("StoreAgentPanel", source).StoreAgentPanel;
  });
}
const save = "Apply and save draft";
test("GPT receives only the brief and a private save needs fresh approval", () => run(
  async ({ click, button, requests, saves, approve, container }) => {
    await click("Generate with GPT");
    assert.match(container.textContent, /Design score · 85\/100/);
    assert.deepEqual(requests, [{name:"", focus:"", country:"AE", theme:"sea"}]);
    assert.equal(button(save).disabled, true);
    assert.equal(saves.length, 0);
    await approve();
    await click(save);
    assert.equal(saves.length, 1);
    assert.deepEqual(saves[0].productIds, [id]);
    assert.equal(saves[0].design.preset, "module");
  },
));
test("an older response cannot replace an edited brief", async () => {
  const pending = Promise.withResolvers();
  await run(async ({ click, rename, button, act, saves }) => {
    await click("Generate with GPT");
    await rename();
    await act(async () => pending.resolve({ ok: true, concept }));
    assert.ok(!button(save));
    assert.equal(saves.length, 0);
  }, { generate: () => pending.promise });
});
test("quote changes invalidate approval even at the same rounded price", () => run(
  async ({ click, approve, button, render, props, saves }) => {
    await click("Guided option");
    await approve();
    props.shipping.set(id, { cents: 485 });
    await render();
    assert.ok(!button(save));
    assert.equal(saves.length, 0);
  },
));
test("unavailable GPT keeps guided creation separate and unapproved", () => run(
  async ({ click, button, saves, container }) => {
    await click("Generate with GPT");
    assert.match(container.textContent, /GPT is unavailable/);
    assert.ok(!button(save));
    await click("Guided option");
    assert.equal(button(save).disabled, true);
    assert.equal(saves.length, 0);
  }, { generate: async () => { throw Error("offline"); } },
));
for (const [reason, value] of [["missing stock", null], ["changed cost", [{...item, goodsCents:89}]],
  ["changed photo", [{...item, image:null}]], ["different product", [{...item, id:second}]]]) {
  test("refuses to save after " + reason, () => run(async ({ click, approve, button, saves, container }) => {
    await click("Generate with GPT");
    await approve();
    await click(save);
    assert.equal(saves.length, 0);
    assert.ok(!button(save));
    assert.match(container.textContent, /Nothing was saved/);
  }, { verify: async () => value }));
}
test("read-only customers cannot request a concept or save a proposal", () => run(
  async ({ button, saves, requests }) => {
    assert.equal(button("Generate with GPT").disabled, true);
    assert.equal(button("Guided option").disabled, true);
    assert.ok(!button(save));
    assert.deepEqual([requests, saves], [[], []]);
  }, { props: { canEdit: false } },
));
test("a private preview cannot gain save controls", () => run(
  async ({ click, button, saves }) => {
    await click("Guided option");
    assert.ok(button("Discard proposal"));
    assert.ok(!button(save));
    assert.equal(saves.length, 0);
  }, { props: { previewOnly: true } },
));
test("missing delivery prices do not spend a model request", () => run(
  async ({ click, requests, saves, button }) => {
    await click("Generate with GPT");
    assert.deepEqual([requests, saves], [[], []]);
    assert.ok(!button(save));
  }, { props: { shipping: new Map() } },
));
test("a stock reply arriving after an account loses edit permission cannot save", async () => {
  const check = Promise.withResolvers();
  await run(async ({ click, approve, props, render, act, saves }) => {
    await click("Guided option");
    await approve();
    await click(save);
    props.canEdit = false;
    await render();
    await act(async () => check.resolve([item]));
    assert.equal(saves.length, 0);
  }, { verify: () => check.promise });
});

const visuals = {
  preset: "harbour", paper: "#FAF8F0", accent: "#0B5255", font: "serif", frame: "pill", columns: 2,
};
test("a brief only controls visual fields and preserves merchant settings", () => {
  const current = {...draft, design: {...design.defaults(design.themes[1]), mark:"TD", showHero:false, intro:"My story"}};
  const proposal = agent.prepareStore({...input, current, visuals});
  assert.deepEqual(proposal.draft.design, {...current.design, ...visuals});
  assert.deepEqual(proposal.draft.prices, agent.prepareStore(input).draft.prices);
  assert.deepEqual(agent.prepareStore({...input, current, visuals, keepDesign:true}).draft.design, current.design);
  assert.equal(agent.canApply(proposal, agent.prepareStore({...input, current, visuals:{...visuals,columns:4}})), false);
});
test("invalid, missing and non-design fields are rejected", () => {
  for (const patch of [{preset:"unknown"},{paper:"red"},{accent:null},{font:"custom"},{columns:1},{frame:""},{checkout:true},{mark:"TD"},{prices:{}}])
    assert.throws(() => agent.generatedLook({...visuals,...patch}));
  for (const brief of ["AB", "x".repeat(241), "shop@example.test", "https://example.test", "+1 123 456 7890"])
    assert.throws(() => agent.visualBrief(brief));
});
test("low-contrast accents are corrected before preview on light and dark paper", () => {
  for (const paper of ["#eeeeee","#111111"]) {
    const result = agent.generatedLook({...visuals, paper, accent:paper});
    assert.ok(design.contrast(paper, result.accent) >= 4.5);
    assert.equal(result.paper, paper);
  }
});
test("the approved custom look is the one saved with no second GPT request", () => run(
  async ({click, rename, nodes, requests, approve, saves, button}) => {
    const field = nodes("input").find(n => n.placeholder?.includes("Ivory")) || nodes("input").at(-1);
    await rename(field, "Soft teal and ivory");
    await click("Generate with GPT");
    assert.deepEqual(requests,[{name:"",focus:"",country:"AE",theme:"sea",brief:"Soft teal and ivory"}]);
    assert.equal(button(save).disabled, true);
    await approve();
    await click(save);
    assert.equal(requests.length, 1);
    assert.deepEqual(saves[0].design, agent.generatedLook(visuals));
  }, {generate: async () => ({ok:true,concept,visuals})},
));
test("changing the visual brief clears approval and rejects an incomplete response", () => run(
  async ({click, rename, nodes, requests, approve, button, saves}) => {
    const field = nodes("input").at(-1);
    await click("Generate with GPT");
    await approve();
    await rename(field, "Call me at 12345678");
    assert.ok(!button(save));
    await click("Generate with GPT");
    assert.equal(requests.length, 1);
    await rename(field, "Quiet, coastal");
    await click("Generate with GPT");
    assert.equal(requests.length, 2);
    assert.ok(!button(save));
    await click("Guided option");
    assert.equal(requests.length, 2);
    assert.equal(button(save).disabled, true);
    assert.equal(saves.length, 0);
  },
));

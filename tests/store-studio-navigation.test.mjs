import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reactClient } from "./react-client.mjs";
import { EMPTY_DRAFT } from "../src/lib/store-builder.ts";
import * as scoring from "../src/lib/design-score.ts";
import * as design from "../src/lib/store-design.ts";
import * as studio from "../src/lib/studio-content.ts";
import * as pages from "../src/lib/store-pages.ts";

// Exercise the real Studio state and controls. The child tools are inert so
// the tests cannot request model responses, upload files or contact a store.
const source = readFileSync("src/components/store-builder/Studio.tsx", "utf8");
function component({ modules, load }) {
  Object.assign(modules, {
    "@/lib/store-design": design,
    "@/lib/design-score": scoring,
    "@/lib/studio-content": studio,
    "@/lib/store-pages": pages,
  });
  for (const name of [
    "WebsitePages", "StoreSeo", "BrandKit", "ThemePicks", "Promotion",
    "StudioTools", "ShopperPreview", "StoreCanvas", "DesignAssistant",
  ]) modules["./" + name] = { [name]: () => null };
  return load("Studio", source).Studio;
}
const mount = reactClient(process.cwd());
const id = "00000000-0000-4000-8000-000000000034";
function run(check, name = "Sample") {
  const saves = [];
  return mount({
    draft: { ...EMPTY_DRAFT, name, productIds: [id], prices: { [id]: 1799 } },
    products: [{ id, title: "Cable", category: "Tech", description: "Braided" }],
    canEdit: true,
    previewReady: true,
    apply: async (draft) => { saves.push(draft); return true; },
  }, async (ui) => {
    await ui.click("Open editor ↗");
    const [editor, warning] = ui.nodes("dialog");
    assert.equal(editor.open, true);
    const choose = async (label) => {
      const menu = ui.nodes("select")[0];
      const index = menu.options.findIndex((o) => o.textContent === label);
      assert.notEqual(index, -1);
      await ui.act(async () => {
        menu.selectedIndex = index;
        menu.value = label;
        menu.dispatch("change");
      });
    };
    const change = async () => {
      await ui.click("Customize");
      const field = ui.nodes("input")[0];
      await ui.act(async () => {
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set;
        setter.call(field, "New name");
        field.dispatch("input", { inputType: "insertText" });
      });
      assert.equal(ui.button("Undo").disabled, false);
    };
    await check({ ...ui, editor, warning, saves, change, choose });
  }, component);
}
test("compact tool picker and wide buttons share all ten editor tools", () =>
  run(async ({ choose, nodes, button, click, editor, warning }) => {
    const labels = nodes("select")[0].options.map((o) => o.textContent);
    assert.equal(new Set(labels).size, 10);
    for (const label of labels) {
      await choose(label);
      assert.equal(button(label).getAttribute("aria-pressed"), "true");
    }
    await click("Close");
    assert.equal(editor.open, false);
    assert.ok(!warning.open);
  }));
test("Escape and Close protect edits, keeping or discarding never saves", () =>
  run(async ({ change, click, act, nodes, editor, warning, saves }) => {
    await change();
    await act(async () => editor.dispatch("cancel"));
    assert.ok(editor.open && warning.open);
    await click("Keep editing");
    assert.equal(nodes("input")[0].value, "New name");
    assert.ok(editor.open && !warning.open);
    await click("Close");
    assert.ok(warning.open);
    await click("Discard edits");
    assert.ok(!editor.open && !warning.open);
    assert.equal(saves.length, 0);
  }));
test("undo to the saved design permits immediate close", () =>
  run(async ({ change, click, editor, warning, saves }) => {
    await change();
    await click("Undo");
    await click("Close");
    assert.ok(!editor.open && !warning.open);
    assert.equal(saves.length, 0);
  }));
test("empty store name focuses the field and a corrected save closes once", () =>
  run(async ({ click, nodes, document, saves, change, editor, warning }) => {
    await click("Save draft");
    assert.equal(document.activeElement, nodes("input")[0]);
    assert.equal(saves.length, 0);
    await change();
    await click("Save draft");
    assert.equal(saves.length, 1);
    assert.equal(saves[0].name, "New name");
    assert.ok(!editor.open && !warning.open);
  }, ""));
test("the score shortcut opens Ask AI without saving a change", () =>
  run(async ({ click, button, saves }) => {
    await click("Close");
    await click("Design score · 65/100");
    assert.equal(button("Ask AI").getAttribute("aria-pressed"),"true");
    assert.equal(button("Undo").disabled,true);
    assert.deepEqual(saves,[]);
  }));

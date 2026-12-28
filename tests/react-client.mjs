// Minimal, deliberately non-networked host for the real React DOM client.
// React owns hooks, reconciliation, portals, refs and delegated listeners.
// The fake document only implements operations used by this review. It has
// no layout, accessibility tree, native default editing, network or browser UI.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { reviewSource } from "./review-dialog.mjs";
import * as changes from "../src/components/store-builder/review-changes.ts";
import * as receipt from "../src/components/store-builder/review-receipt.ts";
import * as alternatives from "../src/components/store-builder/review-alternative.ts";

class Events {
  listeners = new Map();
  addEventListener(type, fn, options) {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture: options === true || !!options?.capture });
    this.listeners.set(type, list);
  }
  removeEventListener(type, fn) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((item) => item.fn !== fn),
    );
  }
  dispatch(type, props = {}) {
    const event = {
      type,
      target: this,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.cancelBubble = true;
      },
      ...props,
    };
    const path = [];
    for (let n = this; n; n = n.parentNode) path.push(n);
    for (const capture of [true, false]) {
      for (const node of capture ? [...path].reverse() : path) {
        event.currentTarget = node;
        for (const entry of node.listeners.get(type) ?? []) {
          if (entry.capture === capture) entry.fn.call(node, event);
        }
        if (event.cancelBubble) return event;
      }
    }
    return event;
  }
}
class Element extends Events {
  constructor(tag, doc) {
    super();
    this.tagName = this.nodeName = tag.toUpperCase();
    this.nodeType = tag === "#text" ? 3 : 1;
    this.ownerDocument = doc;
    if (this.tagName === "INPUT") this.type = "text";
    this.namespaceURI = "http://www.w3.org/1999/xhtml";
  }
  style = { setProperty(name, value) { this[name] = value; } };
  attrs = new Map();
  childNodes = [];
  parentNode = null;
  nodeValue = "";
  type = "";
  disabled = false;
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling() {
    const list = this.parentNode?.childNodes ?? [];
    return list[list.indexOf(this) + 1] ?? null;
  }
  get textContent() {
    return this.nodeType === 3
      ? this.nodeValue
      : this.childNodes.map((n) => n.textContent).join("");
  }
  set textContent(value) {
    for (const node of [...this.childNodes]) this.removeChild(node);
    if (value) this.appendChild(this.ownerDocument.createTextNode(value));
  }
  get options() {
    return this.childNodes.filter((n) => n.tagName === "OPTION");
  }
  // React initializes a textarea through its default text node on mount.
  get defaultValue() {
    return this._defaultValue ?? "";
  }
  set defaultValue(text) {
    this._defaultValue = String(text);
    if (this.tagName === "TEXTAREA") this.textContent = String(text);
  }
  get value() {
    return this._value ?? "";
  }
  set value(text) {
    this._value = String(text);
  }
  get checked() {
    return !!this._checked;
  }
  set checked(value) {
    this._checked = !!value;
  }
  setAttribute(key, value) {
    this.attrs.set(key, String(value));
    if (key === "disabled") this.disabled = true;
    if (key === "value") this.value = value;
    if (key === "type") this.type = value;
  }
  getAttribute(key) {
    return this.attrs.get(key) ?? null;
  }
  removeAttribute(key) {
    this.attrs.delete(key);
    if (key === "disabled") this.disabled = false;
  }
  appendChild(child) {
    return this.insertBefore(child, null);
  }
  insertBefore(child, before) {
    child.parentNode?.removeChild(child);
    const i = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (i < 0) throw Error("Missing reference node");
    this.childNodes.splice(i, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child) {
    const i = this.childNodes.indexOf(child);
    if (i < 0) throw Error("Missing child");
    this.childNodes.splice(i, 1);
    child.parentNode = null;
    return child;
  }
  contains(child) {
    for (let n = child; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  scrollTo() {}
  showModal() {
    if (this.open) throw Error("Dialog opened twice");
    this.open = true;
  }
  close() {
    this.open = false;
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
}
function host() {
  const window = new Events();
  const document = new Events();
  Object.assign(document, {
    nodeType: 9,
    defaultView: window,
    oninput: null,
    createElement: (tag) => new Element(tag, document),
    createTextNode: (text) =>
      Object.assign(new Element("#text", document), { nodeValue: text }),
  });
  Object.assign(window, {
    window,
    document,
    HTMLIFrameElement: class {},
    HTMLElement: Element,
  });
  document.documentElement = document.createElement("html");
  document.documentElement.parentNode = document;
  document.body = document.activeElement = document.documentElement.appendChild(
    document.createElement("body"),
  );
  return { window, document };
}
const walk = function* (node) {
  yield node;
  for (const child of node.childNodes) yield* walk(child);
};
const nativeSet = (node, key, value) =>
  Object.getOwnPropertyDescriptor(Element.prototype, key).set.call(node, value);
export function reactClient(root, actions, edits, calendar) {
  const require = createRequire(join(root, "package.json"));
  const React = require("react");
  const ts = require("typescript");
  const OptimizationContext = React.createContext(null);
  const modules = {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "./review-alternative": alternatives,
    "./review-receipt": receipt,
    "./review-changes": changes,
    "./OptimizationContext": { OptimizationContext },
    "@/app/dropship/store-builder/optimization-actions": actions,
    "@/lib/optimization-edit": edits,
    "@/lib/promotion-calendar": calendar,
    "@/lib/hosted-store": { money: (value) => String(value) },
  };
  const load = (name, source) => {
    const code = ts.transpileModule(source, {
      fileName: name + ".tsx",
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const exports = {};
    Function(
      "require",
      "exports",
      "Date",
      code,
    )(
      (key) => {
        if (key.endsWith(".module.css")) return { default: {} };
        if (!Object.hasOwn(modules, key))
          throw Error("Unexpected module " + key);
        return modules[key];
      },
      exports,
      class FixtureDate extends Date {
        constructor(...args) {
          super(...(args.length ? args : ["2026-12-28T00:00:00Z"]));
        }
      },
    );
    return exports;
  };
  for (const name of ["ReviewChanges", "WordingChoice", "SentenceReview"]) {
    modules["./" + name] = load(
      name,
      readFileSync(
        new URL(
          "../src/components/store-builder/" + name + ".tsx",
          import.meta.url,
        ),
        "utf8",
      ),
    );
  }
  const source = reviewSource();
  return async function mount(target, body, component) {
    const { window, document } = host();
    const globals = { window, document, IS_REACT_ACT_ENVIRONMENT: true };
    const original = Object.getOwnPropertyDescriptors(globalThis);
    Object.assign(globalThis, globals);
    let tree;
    const { act, createElement: h } = React;
    try {
      modules["react-dom"] = require("react-dom");
      const { createRoot } = require("react-dom/client");
      const Component = component
        ? component({ modules, load })
        : load("OptimizationReview", source).OptimizationReview;
      const container = document.body.appendChild(
        document.createElement("div"),
      );
      tree = createRoot(container);
      const ctx = {
        scope: target.scope,
        revision: target.revision,
        ready: true,
        accept: () => true,
      };
      const render = async () =>
        act(async () =>
          tree.render(
            h(
              React.StrictMode,
              null,
              h(
                OptimizationContext.Provider,
                { value: { ...ctx } },
                h(Component, {
                  ...target,
                  usage: { remaining: 1 },
                  check() {},
                  disabled: false,
                }),
              ),
            ),
          ),
        );
      const nodes = (tag) =>
        [...walk(document.body)].filter((n) => n.tagName === tag.toUpperCase());
      const button = (label) =>
        nodes("button").find((n) => n.textContent === label);
      const click = async (target) =>
        act(async () => {
          const node = typeof target === "string" ? button(target) : target;
          if (!node || node.disabled)
            throw Error(
              "Unavailable control " +
                target +
                "; active buttons " +
                nodes("button")
                  .map((b) => b.textContent)
                  .join(", "),
            );
          if (node.type === "checkbox")
            nativeSet(node, "checked", !node.checked);
          node.dispatch("click", { button: 0 });
        });
      const editor = () => nodes("textarea")[0];
      const input = async (value, inputType = "insertText") =>
        act(async () => {
          const field = editor();
          if (!field || field.disabled) throw Error("No writable editor");
          nativeSet(field, "value", value);
          field.dispatch("input", { inputType });
        });
      const dispose = async () => {
        if (tree) {
          await act(async () => tree.unmount());
          tree = undefined;
        }
      };
      await render();
      await body({
        act,
        nodes,
        button,
        editor,
        click,
        input,
        document,
        window,
        ctx,
        render,
        dispose,
        container,
      });
    } finally {
      try {
        if (tree) await act(async () => tree.unmount());
      } finally {
        for (const name of Object.keys(globals))
          if (original[name])
            Object.defineProperty(globalThis, name, original[name]);
          else delete globalThis[name];
      }
    }
  };
}

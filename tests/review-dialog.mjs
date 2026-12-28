// Exercise handlers from the integrated customer dialog against the same synthetic
// services as the other tests. Hook storage and effects are modeled explicitly.
// This cannot establish real browser behavior, accessibility or React scheduling.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as changes from "../src/components/store-builder/review-changes.ts";
import * as receipt from "../src/components/store-builder/review-receipt.ts";
import * as alternatives from "../src/components/store-builder/review-alternative.ts";

export function reviewSource() {
  return readFileSync(
    new URL("../src/components/store-builder/OptimizationReview.tsx", import.meta.url),
    "utf8",
  );
}

export function dialogHarness(root, actions, edits, calendar) {
  const require = createRequire(join(root, "package.json"));
  const React = require("react");
  const ts = require("typescript");
  const code = reviewSource();
  const javascript = ts.transpileModule(code + "\nexport { Review };\n", {
    fileName: "OptimizationReview.tsx",
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const sentenceReview = loadSentenceReview(require);
  class FixtureDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-28T00:00:00Z"]));
    }
  }
  return async (target) => {
    const ctx = {
      ready: true,
      scope: target.scope,
      revision: target.revision,
      accept: () => true,
    };
    let cursor = 0;
    let closed = 0;
    const slots = [],
      effects = [];
    const cleanups = new Map();
    const unmount = () => {
      for (const dispose of cleanups.values()) dispose();
      cleanups.clear();
    };
    // Simulate native event delivery without opening a page or firing any
    // event on the user's browser. Preserve pre-existing listeners.
    const listeners = new Set();
    const events = new EventTarget();
    const browser = {
      clipboardWrites: [],
      clipboardReads: 0,
      selections: 0,
      ranges: [],
      navigator: {
        clipboard: {
          async writeText(text) {
            browser.clipboardWrites.push(text);
          },
          readText() {
            browser.clipboardReads++;
            throw new Error("Unexpected clipboard read");
          },
        },
      },
      adds: 0,
      removes: 0,
      get count() {
        return listeners.size;
      },
      addEventListener(type, listener) {
        if (type !== "beforeunload")
          throw Error("Unexpected browser event " + type);
        this.adds++;
        listeners.add(listener);
        events.addEventListener(type, listener);
      },
      removeEventListener(type, listener) {
        this.removes++;
        listeners.delete(listener);
        events.removeEventListener(type, listener);
      },
      leave() {
        const event = new Event("beforeunload", { cancelable: true });
        Object.defineProperty(event, "returnValue", {
          value: undefined,
          writable: true,
        });
        events.dispatchEvent(event);
        return { prevented: event.defaultPrevented, legacy: event.returnValue };
      },
    };
    const hooks = {
      useContext: () => ctx,
      useId: () => "warning-id",
      useRef(initial) {
        const index = cursor++;
        if (!(index in slots))
          slots[index] = {
            current:
              initial === null
                ? {
                    showModal() {},
                    close() {},
                    focus() {},
                    setSelectionRange(start, end, direction) {
                      browser.ranges.push({ start, end, direction });
                    },
                    select() {
                      browser.selections++;
                    },
                  }
                : initial,
          };
        return slots[index];
      },
      useState(initial) {
        const index = cursor++;
        if (!(index in slots))
          slots[index] = typeof initial === "function" ? initial() : initial;
        return [
          slots[index],
          (value) => {
            slots[index] =
              typeof value === "function" ? value(slots[index]) : value;
          },
        ];
      },
      useEffect(run, deps) {
        const index = cursor++;
        if (
          !slots[index] ||
          deps.some((value, i) => value !== slots[index][i])
        ) {
          slots[index] = deps;
          effects.push(() => {
            cleanups.get(index)?.();
            cleanups.delete(index);
            const dispose = run();
            if (typeof dispose === "function") cleanups.set(index, dispose);
          });
        }
      },
    };
    function WordingChoice() {}
    const modules = {
      "react/jsx-runtime": require("react/jsx-runtime"),
      react: hooks,
      "react-dom": {},
      "./ReviewChanges": { ReviewChanges: () => null },
      "./WordingChoice": { WordingChoice },
      "./SentenceReview": sentenceReview,
      "./review-alternative": alternatives,
      "./review-receipt": receipt,
      "./review-changes": changes,
      "./OptimizationContext": {},
      "@/app/dropship/store-builder/optimization-actions": actions,
      "@/lib/optimization-edit": edits,
      "@/lib/promotion-calendar": calendar,
      "@/lib/hosted-store": {},
      "./OptimizationReview.module.css": { default: {} },
    };
    const exports = {};
    Function(
      "require",
      "exports",
      "Date",
      "window",
      javascript,
    )(
      (key) => {
        if (!Object.hasOwn(modules, key))
          throw Error("Unexpected dependency " + key);
        return modules[key];
      },
      exports,
      FixtureDate,
      browser,
    );
    function render() {
      if (closed) return { closed, browser };
      cursor = 0;
      const nodes = [];
      function visit(node) {
        if (!React.isValidElement(node)) return;
        if (
          node.type === sentenceReview.SentenceReview ||
          node.type === sentenceReview.RequiredWording
        ) {
          visit(node.type(node.props));
          return;
        }
        if (node.type === "textarea" && node.props.ref?.current) {
          node.props.ref.current.value = node.props.value;
          node.props.ref.current.disabled = node.props.disabled;
        }
        nodes.push(node);
        React.Children.forEach(node.props.children, visit);
      }
      visit(
        exports.Review({
          ...target,
          usage: { remaining: 1 },
          check() {},
          close() {
            closed++;
            unmount();
          },
        }),
      );
      for (const effect of effects.splice(0)) effect();
      const find = (type, i = 0) =>
        nodes.filter((n) => n.type === type)[i]?.props;
      return {
        context: ctx,
        browser,
        unmount,
        alerts: nodes
          .filter((n) => n.props.role === "alert")
          .map((n) => n.props.children),
        messages: nodes
          .filter((n) => n.props.role === "status")
          .map((n) => n.props.children),
        closed,
        dialog: find("dialog"),
        season: find("select"),
        description: nodes.find((n) => n.props.id === "warning-id")?.props
          .children,
        singleLinePreview: nodes.find(
          (n) =>
            n.type === "p" &&
            n.props.dir === "auto" &&
            !n.props["data-shortening"] &&
            !n.props["data-placement"],
        )?.props.children,
        kept: nodes.find((n) => n.props["data-shortening"] === "kept")?.props
          .children,
        omitted: nodes.find((n) => n.props["data-shortening"] === "omitted")
          ?.props.children,
        omittedRows: nodes
          .filter((n) => n.props["data-omitted-index"] !== undefined)
          .map((n) => n.props["data-omitted-index"]),
        addedRows: nodes
          .filter((n) => n.props["data-added-index"] !== undefined)
          .map((n) => n.props["data-added-index"]),
        marks: nodes
          .filter((n) => n.type === "mark")
          .map((n) => n.props.children),
        placement: nodes
          .filter(
            (n) => n.type === "mark" && n.props["data-match"] !== undefined,
          )
          .map((n) => ({
            text: n.props.children,
            current: n.props["data-current"],
          })),
        lengthWarning: nodes.find(
          (n) => n.props["data-length-warning"] === "editor",
        )?.props.children,
        restorePreview: nodes
          .find((n) => n.props["data-placement"] === "restoration")
          ?.props.children.map((part) =>
            typeof part === "string" ? part : part.props.children,
          )
          .join(""),
        restoredWords: nodes.find(
          (n) => n.props["data-placement"] === "restoration",
        )?.props.children[1]?.props.children,
        editor: find("textarea"),
        selectedText: nodes.find(
          (n) => n.props["data-shortening"] === "selected",
        )?.props.children,
        sentenceInputs: nodes
          .filter(
            (n) => n.type === "input" && n.props["data-sentence"] !== undefined,
          )
          .map((n) => n.props),
        requirements: nodes
          .filter(
            (n) => n.type === "input" && n.props["data-required"] !== undefined,
          )
          .map((n) => n.props),
        missing: nodes
          .filter((n) => n.props["data-missing"] !== undefined)
          .map((n) => n.props.children.props.children),
        confirmation: nodes.find(
          (n) =>
            n.type === "input" &&
            n.props["data-sentence"] === undefined &&
            n.props["data-required"] === undefined,
        )?.props,
        choice: find(WordingChoice),
        post: find("select", 1),
        button: (label) =>
          nodes.find((n) => n.type === "button" && n.props.children === label)
            ?.props,
      };
    }
    render();
    await setImmediate();
    return render;
  };
}

export function loadSentenceReview(require) {
  const ts = require("typescript");
  const code = ts.transpileModule(
    readFileSync(
      new URL(
        "../src/components/store-builder/SentenceReview.tsx",
        import.meta.url,
      ),
      "utf8",
    ),
    {
      fileName: "SentenceReview.tsx",
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const exports = {};
  Function(
    "require",
    "exports",
    code,
  )((key) => {
    if (key === "react/jsx-runtime") return require(key);
    if (key === "./SentenceReview.module.css")
      return {
        default: {
          review: "review",
          caution: "caution",
          note: "note",
          row: "row",
          required: "required",
        },
      };
    throw Error("Unexpected dependency " + key);
  }, exports);
  return exports;
}

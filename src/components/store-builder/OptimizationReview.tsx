"use client";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isCurrentReview } from "./review-changes";
import { expectedReview, matchesReview } from "./review-receipt";
import { ReviewChanges } from "./ReviewChanges";
import {
  SentenceReview,
  RequiredWording,
  type RestorePosition,
  possibleWarning,
} from "./SentenceReview";
import { WordingChoice } from "./WordingChoice";
import {
  alternativeFor,
  chosenWording,
  sentenceOptions,
  fittingSentences,
  openingForRequirements,
  localTextLimit,
  overflowStart,
  priorSentences,
  savedSentenceOptions,
  missingSentences,
  requiredLocations,
  assembleRequired,
  restorationLengthWarning,
  rememberWording,
  singleLine,
  wordingStep,
  type PendingAlternative,
  type WordingHistory,
} from "./review-alternative";
import { OptimizationContext } from "./OptimizationContext";
import {
  previewOptimization,
  approveOptimization,
  generateOptimization,
  rollbackOptimization,
} from "@/app/dropship/store-builder/optimization-actions";
import {
  previous,
  propose,
  limits,
  initialText,
  type Snapshot,
  type Tactic,
  type Target,
} from "@/lib/optimization-edit";
import { channels, seasons, type Season } from "@/lib/promotion-calendar";
import { money } from "@/lib/hosted-store";
import type { PageUsage } from "@/lib/store-pages";
import css from "./OptimizationReview.module.css";

type Props = {
  title: string;
  tactic: Tactic;
  usage?: PageUsage | null;
  check: () => void;
  disabled: boolean;
};
type Destination =
  | { kind: "close" }
  | { kind: "post"; slot: number }
  | { kind: "season"; season: Season };

type EditorHistory = WordingHistory & {
  restoredAt?: RestorePosition;
  fullSuggestion?: { text: string; omitted: string };
};
const merchantSource = "Your edit";
const fields = {
  order: "Homepage section order",
  intro: "Homepage introduction",
  use: "Product description",
  scan: "Product description",
  search: "Search description",
  social: "Social caption",
};
function Example({
  s,
  value,
  slot,
  after,
}: {
  s: Snapshot;
  value: string;
  slot: number;
  after: boolean;
}) {
  const {
    target: { tactic: k },
    draft: d,
    item: p,
  } = s;
  const post = s.posts[slot];
  return (
    <section className={css.example} data-after={after}>
      <h4>{after ? "After" : "Before"}</h4>
      {k === "order" ? (
        <ol>
          {value.split(" → ").map((section) => (
            <li key={section} data-product={section === "products"}>
              {section}
            </li>
          ))}
        </ol>
      ) : (
        <>
          {k === "intro" ? (
            <strong>{d.design?.collection || d.name}</strong>
          ) : k === "search" ? (
            <strong className={css.blue}>
              {d.studio?.productSeo?.[p.id]?.title || p.title + " · " + d.name}
            </strong>
          ) : (
            <>
              <div className={css.item}>
                <img alt={p.title} width="86" height="86" src={p.image} />
                <div>
                  <strong>{k === "social" ? post.heading : p.title}</strong>
                  <span>
                    {k === "social"
                      ? channels[post.channel].name + " · " + post.date
                      : money(p.priceCents)}
                  </span>
                </div>
              </div>
            </>
          )}
          <p>
            {value || <em>{after ? "Enter proposed text" : "No text set"}</em>}
          </p>
        </>
      )}
    </section>
  );
}
export function OptimizationReview(props: Props) {
  const ctx = useContext(OptimizationContext);
  const [open, setOpen] = useState(false);
  if (!ctx) return null;
  return (
    <>
      <button
        type="button"
        className={css.launch}
        disabled={props.disabled || !ctx.ready}
        onClick={() => setOpen(true)}
      >
        Preview change
      </button>
      {open &&
        createPortal(
          <Review
            key={JSON.stringify([ctx.scope, props.title, props.tactic])}
            {...props}
            close={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}
function Review({
  title,
  tactic,
  usage,
  check,
  close,
}: Props & { close: () => void }) {
  const ctx = useContext(OptimizationContext)!;
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<Target>(() => ({
    scope: ctx.scope,
    revision: ctx.revision,
    title,
    tactic,
    season:
      new Date().getUTCMonth() === 11 || new Date().getUTCMonth() === 0
        ? "New Year"
        : "Everyday",
  }));
  const [s, setSnapshot] = useState<Snapshot>();
  const [slot, setSlot] = useState(0);
  const [text, setTextValue] = useState("");
  const [located, setLocated] = useState(-1);
  const [restorePosition, setRestorePosition] =
    useState<RestorePosition>("end");
  function setText(value: string) {
    setRestorePosition("end");
    setLocated(-1);
    setTextValue(value);
  }
  const [pending, setPending] = useState<
    PendingAlternative & {
      placement?: RestorePosition;
      omissionReviewed?: boolean;
      previousOmission?: string;
    }
  >();
  const [history, setHistory] = useState<
    EditorHistory & { beforeInput?: EditorHistory }
  >();
  const [required, setRequired] = useState<string[]>([]);
  const [selectedSentences, setSelectedSentences] = useState<number[]>();
  const sentenceInputs = useRef<(HTMLInputElement | null)[]>([]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [destination, setDestination] = useState<Destination>();
  const warningId = useId();
  const stayButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [source, setSource] = useState("Starter suggestion");
  const [error, setError] = useState("");
  // Reverting to identical text after a clear must never revive an old
  // approval handler. Each explicit approval has its own local identity.
  const consent = useRef<symbol | undefined>(undefined);
  const [approval, setApproval] = useState<symbol>();
  const confirmed = !!approval;
  function setConfirmed(checked: boolean) {
    const nextApproval = checked ? Symbol() : undefined;
    consent.current = nextApproval;
    setApproval(nextApproval);
  }
  const [busy, setBusy] = useState<
    "loading" | "save" | "generate" | "undo" | "verify" | "copy" | ""
  >("loading");
  const [saved, setSaved] = useState<{ revision: number; version: number }>();
  const [restored, setRestored] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [matched, setMatched] = useState<number>();
  const [recovery, setRecovery] = useState<"copied" | "manual">();
  const inFlight = useRef(false);
  const social = tactic === "social";
  const canVerify =
    blocked &&
    ctx.ready &&
    ctx.scope === target.scope &&
    ctx.revision === (saved?.revision ?? target.revision);
  const verified = canVerify && matched !== undefined;
  const locked = !!busy || !!saved || blocked || !!destination;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (destination) stayButton.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      if (editor.current && !editor.current.disabled) editor.current.focus();
      else dialog.current?.focus();
    }
  }, [destination]);
  function reset(data: Snapshot, i: number) {
    setRequired([]);
    setSelectedSentences(undefined);
    setPending(undefined);
    setHistory(undefined);
    setSlot(i);
    setText(initialText(data, i));
    setSource("Starter suggestion");
    setConfirmed(false);
    setError("");
  }
  useEffect(() => {
    let active = true;
    setPending(undefined);
    setHistory(undefined);
    setSelectedSentences(undefined);
    setRequired([]);
    setBusy("loading");
    setError("");
    setSnapshot(undefined);
    previewOptimization(target)
      .then((r) => {
        if (!active) return;
        if ("error" in r) {
          setError(r.error);
          return;
        }
        const data = r.snapshot;
        setSnapshot(data);
        reset(
          data,
          social ? data.posts.findIndex((p) => p.channel !== "homepage") : 0,
        );
      })
      .catch(() => {
        if (active) setError("Could not check the saved draft. Try again.");
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
    };
  }, [target, social]);
  const before = s ? previous(s, slot) : "";
  const overLimit = tactic !== "order" && text.length > limits[tactic];
  const next = s && !overLimit ? propose(s, { slot, text }) : undefined;
  const canRequire =
    !!s &&
    tactic !== "order" &&
    !locked &&
    !pending &&
    selectedSentences === undefined &&
    isCurrentReview(ctx, s);
  // An old callback must not move or restore wording after the selection,
  // placement or active review changes, even with identical editor text.
  const activeRestore = useRef({
    history,
    required,
    restorePosition,
    canRequire,
    s,
    slot,
  });
  useEffect(() => {
    activeRestore.current = {
      history,
      required,
      restorePosition,
      canRequire,
      s,
      slot,
    };
  }, [history, required, restorePosition, canRequire, s, slot]);
  const currentRestoration = () => {
    const current = activeRestore.current;
    return (
      current.canRequire &&
      canRequire &&
      s &&
      current.s === s &&
      current.slot === slot &&
      current.history === history &&
      current.required === required &&
      current.restorePosition === restorePosition &&
      !inFlight.current &&
      editor.current?.value === text &&
      isCurrentReview(ctx, s)
    );
  };
  const requirementOptions = canRequire ? savedSentenceOptions(before) : [];
  const missing = missingSentences(required, next?.after ?? text);
  const matches = canRequire ? requiredLocations(required, text) : [];
  const locateRequired = (index: number) => {
    const input = editor.current;
    const match = matches[index];
    if (
      !canRequire ||
      !s ||
      !isCurrentReview(ctx, s) ||
      inFlight.current ||
      !input ||
      input.disabled ||
      input.value !== text ||
      !match
    )
      return;
    input.focus();
    input.setSelectionRange(match.start, match.end, "forward");
    setLocated(index);
  };
  const changeRequirement = (row: string, checked: boolean) => {
    if (
      !canRequire ||
      !s ||
      !isCurrentReview(ctx, s) ||
      inFlight.current ||
      !requirementOptions.includes(row)
    )
      return;
    // Reject actions bound to the old selection before the next render.
    activeRestore.current.canRequire = false;
    setConfirmed(false);
    setLocated(-1);
    if (history?.restoredAt) setHistory(undefined);
    else if (history?.beforeInput?.restoredAt)
      setHistory({ ...history, beforeInput: undefined });
    setRestorePosition("end");
    setRequired((current) =>
      requirementOptions.filter((sentence) =>
        sentence === row ? checked : current.includes(sentence),
      ),
    );
  };
  // Validate each complete candidate with the same proposal rules used at
  // save time. Never truncate the edit or expose a placement that drops a
  // required sentence when it touches the existing text.
  const completeWording = (
    base: string,
    omitted: readonly string[],
    position: RestorePosition,
  ) => {
    if (!s || !omitted.length) return;
    const { inserted, text: value } = assembleRequired(base, omitted, position);
    if (value.length > limits[tactic]) return;
    const preview = propose(s, { slot, text: value });
    if (
      !preview ||
      preview.after !== value ||
      missingSentences(required, preview.after).length
    )
      return;
    return { text: preview.after, position, inserted, limit: limits[tactic] };
  };
  const restorationAt = (position: RestorePosition) =>
    canRequire && !overLimit
      ? completeWording(text, missing, position)
      : undefined;
  const startOption = restorationAt("start");
  const endOption = restorationAt("end");
  const canSwitch = !!(
    startOption &&
    endOption &&
    startOption.text !== endOption.text
  );
  const restoreCandidate =
    restorePosition === "start"
      ? (startOption ?? endOption)
      : (endOption ?? startOption);
  const selectPosition = (position: RestorePosition) => {
    if (!canSwitch || !currentRestoration()) return;
    if (history?.restoredAt && position !== history.restoredAt)
      setHistory(undefined);
    setRestorePosition(position);
  };
  const restoreRequired = () => {
    if (
      !restoreCandidate ||
      !s ||
      !currentRestoration() ||
      restorationAt(restoreCandidate.position)?.text !== restoreCandidate.text
    )
      return;
    setConfirmed(false);
    setHistory({
      ...rememberWording(
        {
          snapshot: s,
          slot,
          original: text,
          suggestion: restoreCandidate.text,
        },
        source,
      ),
      restoredAt: restoreCandidate.position,
    });
    setText(restoreCandidate.text);
    setSource(merchantSource);
    setError("");
    editor.current?.focus();
  };
  const selectOverflow = () => {
    if (locked || !s || !isCurrentReview(ctx, s)) return;
    const start = overflowStart(text, limits[tactic]);
    if (start === undefined) return;
    editor.current?.focus();
    editor.current?.setSelectionRange(start, text.length, "forward");
  };
  const candidate = s && alternativeFor(pending, ctx, s, slot, text);
  // Only recover the visible merchant edit in this blocked, unsaved review.
  // A copy never includes the proposal object, IDs, previous text or metadata.
  const canCopy =
    canVerify &&
    !verified &&
    !saved &&
    !destination &&
    !!s &&
    !!next &&
    tactic !== "order" &&
    source === merchantSource &&
    text !== initialText(s, slot) &&
    isCurrentReview(ctx, s);
  const manualCopy = canCopy && recovery === "manual" && !busy;
  const selectWording = () => {
    editor.current?.focus();
    editor.current?.select();
  };
  useEffect(() => {
    if (manualCopy) selectWording();
  }, [manualCopy]);
  const copyWording = async () => {
    if (!canCopy || busy || inFlight.current) return;
    if (manualCopy) {
      selectWording();
      return;
    }
    inFlight.current = true;
    setBusy("copy");
    setRecovery(undefined);
    try {
      await window.navigator.clipboard.writeText(text);
      setRecovery("copied");
    } catch {
      setRecovery("manual");
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  };
  // Use the same exact-sentence checks as the approval gate. Compare only
  // the active suggestion with the visible edit in this private review.
  const suggestionMissing =
    candidate && required.length ? missingSentences(required, candidate) : [];
  const comparisonRows =
    candidate && required.length
      ? required.map((sentence) => ({
          sentence,
          current: !missing.includes(sentence),
          suggested: !suggestionMissing.includes(sentence),
        }))
      : undefined;
  const activeChoice = useRef(pending);
  useEffect(() => {
    activeChoice.current = locked ? undefined : pending;
    return () => {
      activeChoice.current = undefined;
    };
  }, [pending, locked]);
  const currentChoice = () =>
    !!s &&
    !locked &&
    !inFlight.current &&
    !!pending &&
    !!candidate &&
    pending === activeChoice.current &&
    editor.current?.value === text &&
    candidate === alternativeFor(pending, ctx, s, slot, text);
  const suggestionLengthWarning =
    candidate && suggestionMissing.length
      ? restorationLengthWarning(candidate, suggestionMissing, limits[tactic])
      : undefined;
  const opening =
    candidate && suggestionLengthWarning && !pending?.previousOmission
      ? openingForRequirements(candidate, required, limits[tactic])
      : undefined;
  const warningInEnding = !!opening && possibleWarning(opening.omitted);
  const completeSuggestion = (position: RestorePosition) => {
    if (
      !candidate ||
      !suggestionMissing.length ||
      locked ||
      warningInEnding ||
      pending?.previousOmission
    )
      return;
    // Offer a shorter opening only when the complete alternative exceeds
    // the limit. Recheck the complete proposed wording, including the join.
    const proposal = completeWording(
      opening?.kept ?? candidate,
      suggestionMissing,
      position,
    );
    if (!proposal || proposal.text === text.trim()) return;
    return { ...proposal, omitted: opening?.omitted };
  };
  const leading = completeSuggestion("start");
  const trailing = completeSuggestion("end");
  const combined =
    pending?.placement === "start"
      ? (leading ?? trailing)
      : (trailing ?? leading);
  const switchPlacement = !!(
    leading &&
    trailing &&
    leading.text !== trailing.text
  );
  const placeInSuggestion = (position: RestorePosition) => {
    if (
      !switchPlacement ||
      !pending ||
      !currentChoice() ||
      combined?.position === position
    )
      return;
    // A new choice identity prevents an earlier button applying a different preview.
    activeChoice.current = undefined;
    setPending({ ...pending, placement: position, omissionReviewed: false });
  };
  const reviewOmission = (reviewed: boolean) => {
    if (!pending || !combined?.omitted || !currentChoice()) return;
    // Invalidate previous handlers immediately, including a previously
    // enabled action when the merchant unchecks the review box.
    activeChoice.current = undefined;
    setPending({ ...pending, omissionReviewed: reviewed });
  };
  const chooseWording = (useSuggestion: boolean, includeRequired = false) => {
    if (!s || !candidate || !pending || !currentChoice()) return;
    if (
      includeRequired &&
      (!combined ||
        !useSuggestion ||
        (combined.omitted && !pending.omissionReviewed) ||
        completeSuggestion(combined.position)?.text !== combined.text)
    )
      return;
    const chosenText = includeRequired && combined ? combined.text : candidate;
    activeChoice.current = undefined;
    setConfirmed(false);
    setPending(undefined);
    setError("");
    if (useSuggestion) {
      if (!propose(s, { slot, text: chosenText })) {
        setError("This suggestion no longer matches the review.");
        return;
      }
      setHistory({
        ...rememberWording(
          { snapshot: s, slot, original: text, suggestion: chosenText },
          source,
        ),
        // Preserve the exact omitted suffix for this one accepted edit only.
        fullSuggestion:
          includeRequired && combined?.omitted
            ? { text: candidate, omitted: combined.omitted }
            : undefined,
      });
      setText(chosenText);
      setSource("AI suggestion");
    }
    editor.current?.focus();
  };
  const step =
    s && !locked && !pending
      ? wordingStep(history, ctx, s, slot, text)
      : undefined;
  const fullSuggestion = step?.action === "undo" && history?.fullSuggestion;
  const compareFullSuggestion = () => {
    if (
      !fullSuggestion ||
      !history ||
      !s ||
      !currentRestoration() ||
      wordingStep(history, ctx, s, slot, text)?.action !== "undo" ||
      !fullSuggestion.text.endsWith(fullSuggestion.omitted) ||
      !propose(s, { slot, text: fullSuggestion.text })
    )
      return;
    // Cancel stale approval immediately and preserve the original undo
    // if this comparison is dismissed without replacing the shorter edit.
    activeRestore.current.canRequire = false;
    setHistory({ ...history });
    setConfirmed(false);
    setError("");
    setPending({
      snapshot: s,
      slot,
      original: text,
      suggestion: fullSuggestion.text,
      previousOmission: fullSuggestion.omitted,
    });
  };
  // Preview pasted whitespace locally. Leave the editor untouched until
  // the merchant explicitly accepts the result, then require fresh approval.
  const canAdjust =
    s &&
    !locked &&
    !pending &&
    !next &&
    (!step || history?.pasted) &&
    source === merchantSource &&
    tactic !== "order" &&
    isCurrentReview(ctx, s);
  const joined = canAdjust ? singleLine(text, tactic === "search") : undefined;
  const singleLinePreview =
    s && joined && propose(s, { slot, text: joined }) ? joined : undefined;
  const shorter =
    canAdjust && overLimit && !singleLinePreview
      ? fittingSentences(text, limits[tactic])
      : undefined;
  const shorterPreview =
    s && shorter && propose(s, { slot, text: shorter.kept })
      ? shorter
      : undefined;
  const reopen =
    step?.action === "undo" && history && source === merchantSource
      ? priorSentences(history, text)
      : undefined;
  const choices =
    reopen?.rows ??
    (canAdjust && overLimit && !singleLinePreview
      ? sentenceOptions(text, limits[tactic])
      : undefined);
  const choosing = !!choices && selectedSentences !== undefined;
  const chosen =
    choices && selectedSentences
      ? chosenWording(choices, selectedSentences)
      : undefined;
  const unchangedChoice = !!reopen && chosen === text;
  const validChoice = !!(
    s &&
    chosen &&
    !unchangedChoice &&
    propose(s, { slot, text: chosen })
  );
  const toggleSentences = () => {
    if (
      !s ||
      locked ||
      inFlight.current ||
      !choices ||
      !isCurrentReview(ctx, s)
    )
      return;
    setConfirmed(false);
    setSelectedSentences(choosing ? undefined : (reopen?.selected ?? []));
    if (choosing) editor.current?.focus();
  };
  const setSentence = (index: number, checked: boolean) => {
    if (
      !s ||
      !choosing ||
      !choices?.[index] ||
      locked ||
      inFlight.current ||
      !isCurrentReview(ctx, s)
    )
      return;
    setSelectedSentences((current) => {
      if (!current || current.includes(index) === checked) return current;
      return checked ? [...current, index] : current.filter((i) => i !== index);
    });
  };
  const applyAdjustment = () => {
    const replacement = choosing
      ? chosen
      : (singleLinePreview ?? shorterPreview?.kept);
    if (
      !s ||
      !replacement ||
      (choosing && !validChoice) ||
      locked ||
      inFlight.current ||
      !isCurrentReview(ctx, s) ||
      !propose(s, { slot, text: replacement })
    )
      return;
    setHistory(
      rememberWording(
        {
          snapshot: s,
          slot,
          original: reopen?.original ?? text,
          suggestion: replacement,
          ...(choosing
            ? { shortenTo: limits[tactic], selectedSentences }
            : shorterPreview
              ? { shortenTo: limits[tactic] }
              : { formatting: true as const }),
        },
        merchantSource,
      ),
    );
    setConfirmed(false);
    setError("");
    setSelectedSentences(undefined);
    setText(replacement);
    editor.current?.focus();
  };
  const changeWording = () => {
    // Recheck the current review and history before an old control can
    // overwrite a newer edit. Restoration redo uses its own validated preview.
    if (
      !step ||
      !s ||
      !history ||
      !currentRestoration() ||
      wordingStep(history, ctx, s, slot, text)?.action !== step.action ||
      (history.restoredAt && step.action !== "undo")
    )
      return;
    activeRestore.current.canRequire = false;
    setConfirmed(false);
    if (step.action === "redo" && !propose(s, { slot, text: step.text })) {
      setHistory(undefined);
      setError("This suggestion no longer matches the review.");
      return;
    }
    if (history.cleared || history.pasted) {
      // Resume one prior comparison if it is still valid in this exact
      // review. Never retain a stack of prior inputs or past approvals.
      const prior = history.beforeInput;
      setHistory(
        prior && wordingStep(prior, ctx, s, slot, step.text)
          ? { ...prior }
          : undefined,
      );
    } else if (
      (history.formatting || history.shortenTo) &&
      step.action === "undo"
    )
      setHistory(undefined);
    // Give each step a new identity so undo then redo cannot reuse old approval.
    else setHistory({ ...history });
    setText(step.text);
    if (history?.restoredAt) setRestorePosition(history.restoredAt);
    setSource(step.source);
    setError("");
    editor.current?.focus();
  };
  const approve = async (undo: boolean) => {
    if (
      inFlight.current ||
      !!destination ||
      !!pending ||
      selectedSentences !== undefined ||
      !confirmed ||
      consent.current !== approval ||
      !s ||
      !next ||
      busy ||
      blocked ||
      restored ||
      (history && !currentRestoration()) ||
      (!undo && missing.length > 0) ||
      undo !== !!saved
    )
      return;
    if (
      !ctx.ready ||
      ctx.scope !== target.scope ||
      ctx.revision !== (saved?.revision ?? target.revision)
    ) {
      setError("The draft changed. Reopen this preview.");
      return;
    }
    setHistory(undefined);
    inFlight.current = true;
    setBusy(undo ? "undo" : "save");
    setError("");
    setConfirmed(false);
    try {
      const result =
        undo && !social
          ? await rollbackOptimization(target, true)
          : await approveOptimization({
              target,
              item: s.item,
              approved: true,
              version: saved?.version ?? s.version,
              before: undo ? next.after : before,
              edit: { slot, text: undo ? before : text },
            });
      if ("error" in result) {
        setBlocked(true);
        setError(result.error);
        return;
      }
      if (!social && !ctx.accept(result.revision - 1, result.draft)) {
        setBlocked(true);
        setError(
          "Saved to your account. Reload Store Builder before editing again.",
        );
        return;
      }
      if (undo) setRestored(true);
      else setSaved({ revision: result.revision, version: result.version });
    } catch {
      setBlocked(true);
      setError("Save status unknown. Reload before trying again.");
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  };
  const verify = async () => {
    if (!canVerify || verified || busy || !s || !next || inFlight.current)
      return;
    inFlight.current = true;
    setBusy("verify");
    const unresolved =
      "Could not verify a matching version. No change was sent again. Check your saved versions before editing.";
    try {
      const expected = expectedReview(s, next, !!saved);
      const result = await previewOptimization(expected.target);
      if ("snapshot" in result && matchesReview(expected, result.snapshot)) {
        setMatched(social ? expected.version : expected.target.revision);
        setError("");
      } else setError(unresolved);
    } catch {
      setError(unresolved);
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  };
  const generate = async () => {
    if (
      locked ||
      overLimit ||
      selectedSentences !== undefined ||
      pending ||
      !s ||
      !usage?.remaining ||
      usage.retryAt
    )
      return;
    if (
      !ctx.ready ||
      ctx.scope !== target.scope ||
      ctx.revision !== target.revision
    ) {
      setError("The draft changed. Reopen this preview.");
      return;
    }
    setBusy("generate");
    setConfirmed(false);
    setError("");
    try {
      const r = await generateOptimization(target, slot, s.version);
      if ("error" in r) setError(r.error);
      else if (!propose(s, { slot, text: r.text }))
        setError(
          "No different, valid suggestion returned. You can edit the text yourself.",
        );
      else if (r.text.trim() === text.trim())
        setError(
          "The suggestion matches your wording. Your text is unchanged.",
        );
      else
        setPending({ snapshot: s, slot, original: text, suggestion: r.text });
    } catch {
      setError("The AI suggestion is unavailable. Your draft is unchanged.");
    } finally {
      setBusy("");
      check();
    }
  };
  const writing = busy === "save" || busy === "undo";
  const hasLocalWording =
    !verified &&
    !!s &&
    !saved &&
    tactic !== "order" &&
    (required.length > 0 ||
      !!pending ||
      !!history ||
      text !== initialText(s, slot));
  const warnOnExit = hasLocalWording || writing;
  useEffect(() => {
    if (!warnOnExit) return;
    // The parent protects its own draft. The review also has local wording
    // and private writes, which must never enter the parent's autosave.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [warnOnExit]);
  const leave = (to: Destination, discard = false) => {
    if (writing) return;
    if (to.kind !== "close") {
      if (!social || busy || saved || blocked) return;
      if (to.kind === "post") {
        const post = s?.posts[to.slot];
        if (!post || post.channel === "homepage" || to.slot === slot) return;
      } else if (!seasons.includes(to.season) || to.season === target.season)
        return;
      if (
        !ctx.ready ||
        ctx.scope !== target.scope ||
        ctx.revision !== target.revision
      ) {
        setDestination(undefined);
        setError("The draft changed. Reopen this preview.");
        return;
      }
    }
    if (!discard && hasLocalWording) {
      setConfirmed(false);
      setDestination(to);
      return;
    }
    if (to.kind === "close") {
      close();
      return;
    }
    setDestination(undefined);
    restoreFocus.current = true;
    if (to.kind === "season") {
      setSnapshot(undefined);
      setTarget({ ...target, season: to.season });
    } else if (s) reset(s, to.slot);
  };
  function stay() {
    restoreFocus.current = true;
    setDestination(undefined);
  }
  if (destination) {
    const action =
      destination.kind === "post"
        ? "Discard and switch post"
        : destination.kind === "season"
          ? "Discard and switch season"
          : "Discard and close";
    return (
      <dialog
        className={css.modal}
        ref={dialog}
        aria-label="Discard local wording?"
        aria-describedby={warningId}
        role="alertdialog"
        onCancel={(event) => {
          event.preventDefault();
          stay();
        }}
      >
        <div className={css.body}>
          <h3>Discard local wording?</h3>
          <p id={warningId}>
            Leaving clears your edits, wording requirements and AI alternatives.
            Discarding won’t save or undo any changes.
          </p>
          {blocked && <p role="alert">{error}</p>}
          <div className={css.tools}>
            <button
              type="button"
              className={css.primary}
              ref={stayButton}
              onClick={stay}
            >
              Stay in review
            </button>
            <button type="button" onClick={() => leave(destination, true)}>
              {action}
            </button>
          </div>
        </div>
      </dialog>
    );
  }
  return (
    <dialog
      className={css.modal}
      ref={dialog}
      aria-label="Review optimization"
      onCancel={(e) => {
        e.preventDefault();
        leave({ kind: "close" });
      }}
    >
      <header>
        <div>
          <small>
            {social ? "CAMPAIGN PLANNER" : "PRIVATE DRAFT"}
            {(!social || s) &&
              " · V" +
                ((social
                  ? (saved?.version ?? s?.version ?? 0)
                  : (saved?.revision ?? target.revision)) +
                  (restored ? 1 : 0))}
          </small>
          <h3>{fields[tactic]}</h3>
        </div>
        <button
          type="button"
          disabled={writing}
          onClick={() => leave({ kind: "close" })}
        >
          {saved || verified ? "Done" : "Cancel"}
        </button>
      </header>
      <div className={css.body}>
        {social && (
          <div className={css.pickers}>
            <label>
              Campaign season
              <select
                disabled={locked}
                value={target.season}
                onChange={(e) =>
                  leave({ kind: "season", season: e.target.value as Season })
                }
              >
                {seasons.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {s && (
              <label>
                Saved post
                <select
                  value={slot}
                  disabled={locked}
                  onChange={(e) =>
                    leave({ kind: "post", slot: Number(e.target.value) })
                  }
                >
                  {s.posts.map((post, i) =>
                    post.channel !== "homepage" ? (
                      <option value={i} key={i}>
                        {channels[post.channel].name} · {post.date}
                      </option>
                    ) : null,
                  )}
                </select>
              </label>
            )}
          </div>
        )}
        {busy === "loading" && (
          <p role="status">Checking My Products and the saved version…</p>
        )}
        {s && (
          <>
            <p>
              {social
                ? "Only this caption will change. Dates and other posts stay the same."
                : tactic === "search"
                  ? "Only the search description will change. Search visibility stays as configured."
                  : tactic === "order"
                    ? "Moves Products up one position. Empty sections stay hidden."
                    : "Only the text shown here will change. Prices, photos and product selection stay the same."}
            </p>
            <div className={css.compare}>
              <Example s={s} value={before} slot={slot} after={false} />
              <Example
                s={s}
                value={
                  tactic === "order" ? (next?.after ?? before) : text.trim()
                }
                slot={slot}
                after
              />
            </div>
            {next && !saved && !blocked && !busy && (
              <ReviewChanges context={ctx} snapshot={s} edit={next} />
            )}
            {!saved && tactic !== "order" && (
              <>
                <label className={css.editor}>
                  Proposed text · {source}
                  <textarea
                    ref={editor}
                    rows={4}
                    aria-invalid={overLimit || undefined}
                    aria-describedby={overLimit ? warningId : undefined}
                    disabled={locked && !manualCopy}
                    readOnly={locked}
                    value={text}
                    onChange={(e) => {
                      if (locked) return;
                      // Never let the browser silently truncate an oversized paste.
                      // Reject the entire edit at the local cap, preserving prior text.
                      if (e.target.value.length > localTextLimit) {
                        setConfirmed(false);
                        setError(
                          "The editor holds up to 4,000 characters. Some symbols count more than once. Your previous wording is unchanged. Try a shorter passage.",
                        );
                        return;
                      }
                      // Invalidate the previous choice before React commits this edit.
                      if (history) activeRestore.current.canRequire = false;
                      activeChoice.current = undefined;
                      setPending(undefined);
                      // Trust the browser's input classification only. Never
                      // read clipboard contents or infer a paste from length.
                      const value = e.target.value;
                      const emptied = value === "" && text.trim() !== "";
                      const pasted =
                        value !== "" &&
                        value !== text &&
                        (e.nativeEvent as InputEvent | undefined)?.inputType ===
                          "insertFromPaste";
                      setHistory(
                        (emptied || pasted) &&
                          text.length <= localTextLimit &&
                          isCurrentReview(ctx, s)
                          ? {
                              ...rememberWording(
                                {
                                  snapshot: s,
                                  slot,
                                  original: text,
                                  suggestion: value,
                                },
                                source,
                              ),
                              ...(pasted
                                ? { pasted: true as const }
                                : { cleared: true as const }),
                              beforeInput:
                                step &&
                                history &&
                                !history.cleared &&
                                !history.pasted
                                  ? history
                                  : undefined,
                            }
                          : undefined,
                      );
                      setSelectedSentences(undefined);
                      setText(e.target.value);
                      setConfirmed(false);
                      setSource(merchantSource);
                      setError("");
                    }}
                  />
                </label>
                {step && !choosing && (history?.cleared || history?.pasted) && (
                  <div className={css.tools}>
                    <button type="button" onClick={changeWording}>
                      {history.pasted ? "Undo paste" : "Undo clear"}
                    </button>
                    <span role="status">
                      {history.pasted
                        ? "Text pasted. Undo before editing to restore the previous wording."
                        : "Text cleared. Undo before typing to recover the previous wording."}
                    </span>
                  </div>
                )}
                {canRequire && (
                  <RequiredWording
                    lengthWarning={restorationLengthWarning(
                      text,
                      missing,
                      limits[tactic],
                    )}
                    rows={requirementOptions}
                    required={required}
                    missing={missing}
                    placement={{
                      text,
                      matches,
                      current: located,
                      onLocate: locateRequired,
                    }}
                    restoration={
                      restoreCandidate
                        ? {
                            ...restoreCandidate,
                            redo:
                              step?.action === "redo" &&
                              history?.restoredAt ===
                                restoreCandidate.position &&
                              history.suggestion === restoreCandidate.text,
                            canSwitch,
                            onPosition: selectPosition,
                          }
                        : undefined
                    }
                    onChange={changeRequirement}
                    onRestore={restoreCandidate ? restoreRequired : undefined}
                  />
                )}
                {overLimit && (
                  <div className={css.tools}>
                    <p id={warningId} role="status">
                      {`Full text kept in this review. Shorten it to ${limits[tactic]} characters or fewer before saving. Some symbols count more than once.`}
                    </p>
                    {typeof Intl.Segmenter === "function" &&
                      isCurrentReview(ctx, s) && (
                        <button
                          type="button"
                          disabled={locked}
                          onClick={selectOverflow}
                        >
                          Select excess text
                        </button>
                      )}
                  </div>
                )}
                {canCopy ? (
                  <div className={css.tools}>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={copyWording}
                    >
                      {busy === "copy"
                        ? "Copying…"
                        : recovery === "manual"
                          ? "Select my wording"
                          : "Copy my wording"}
                    </button>
                    <span role="status">
                      {recovery === "copied"
                        ? "Your wording was copied. Save status is unchanged."
                        : recovery === "manual"
                          ? "Clipboard unavailable. Use your device’s Copy command on the selected text."
                          : "Copy only the proposed text to your clipboard before reloading."}
                    </span>
                  </div>
                ) : (
                  !blocked && (
                    <div className={css.tools}>
                      <button
                        type="button"
                        onClick={generate}
                        disabled={
                          locked ||
                          overLimit ||
                          selectedSentences !== undefined ||
                          !!pending ||
                          !usage?.remaining ||
                          !!usage.retryAt
                        }
                      >
                        {busy === "generate" ? "Preparing…" : "Suggest with AI"}
                      </button>
                      <span>
                        {text.length} / {limits[tactic]}{" "}
                        {usage?.retryAt
                          ? " · AI available " +
                            new Date(usage.retryAt).toLocaleString()
                          : ""}
                      </span>
                    </div>
                  )
                )}
                {choices && (
                  <section
                    className={css.example}
                    aria-label="Sentence selection"
                  >
                    <button
                      type="button"
                      aria-expanded={choosing}
                      onClick={toggleSentences}
                    >
                      {choosing
                        ? "Cancel sentence selection"
                        : reopen
                          ? "Edit sentence choices"
                          : "Choose sentences"}
                    </button>
                    {reopen && !choosing && (
                      <>
                        <p>{`${reopen.selected.length} of ${reopen.rows.length} sentences kept. Review omitted details before saving.`}</p>
                        <SentenceReview
                          rows={reopen.rows}
                          selected={reopen.selected}
                        />
                      </>
                    )}
                    {choosing && selectedSentences && (
                      <>
                        <p>
                          Keep important conditions and care instructions.
                          Selected sentences stay in their original order.
                        </p>
                        <fieldset>
                          <legend>Sentences to keep</legend>
                          {choices.map((sentence, index) => (
                            <label key={index} className={css.consent}>
                              <input
                                type="checkbox"
                                data-sentence={index}
                                checked={selectedSentences.includes(index)}
                                ref={(input) => {
                                  sentenceInputs.current[index] = input;
                                }}
                                onChange={(event) =>
                                  setSentence(index, event.target.checked)
                                }
                              />
                              <span dir="auto">{sentence}</span>
                            </label>
                          ))}
                        </fieldset>
                        <h4>Selected wording</h4>
                        {chosen && (
                          <p dir="auto" data-shortening="selected">
                            {chosen}
                          </p>
                        )}
                        {chosen && (
                          <SentenceReview
                            rows={choices}
                            selected={selectedSentences}
                            previous={reopen?.selected}
                            onKeep={(index) => {
                              setSentence(index, true);
                              sentenceInputs.current[index]?.focus();
                            }}
                          />
                        )}
                        <div className={css.tools}>
                          <span role="status">
                            {!chosen
                              ? "Choose at least one sentence."
                              : chosen.length > limits[tactic]
                                ? `Too long · ${chosen.length} / ${limits[tactic]}`
                                : unchangedChoice
                                  ? "These sentences are already in the editor. Change the selection or cancel."
                                  : !validChoice
                                    ? "Choose different sentences to make a valid change."
                                    : `${chosen.length} / ${limits[tactic]} · Review before saving.`}
                          </span>
                          <button
                            type="button"
                            disabled={!validChoice}
                            onClick={applyAdjustment}
                          >
                            Use selected sentences
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                )}
                {shorterPreview && !choosing && (
                  <details className={css.example}>
                    <summary>
                      Preview shorter wording · {shorterPreview.kept.length} /{" "}
                      {limits[tactic]}
                    </summary>
                    <h4>Keep</h4>
                    <p dir="auto" data-shortening="kept">
                      {shorterPreview.kept}
                    </p>
                    <h4>Leave out</h4>
                    {possibleWarning(shorterPreview.omitted) && (
                      <mark role="status">
                        Possible warning or care instruction in the omitted
                        text.
                      </mark>
                    )}
                    <p dir="auto" data-shortening="omitted">
                      {shorterPreview.omitted}
                    </p>
                    <p>
                      Check that no important details, conditions or warnings
                      would be lost.
                    </p>
                    <button type="button" onClick={applyAdjustment}>
                      Use shorter wording
                    </button>
                  </details>
                )}
                {singleLinePreview && (
                  <section
                    className={css.example}
                    aria-label="Single-line preview"
                  >
                    <h4>Single-line preview</h4>
                    <p dir="auto">{singleLinePreview}</p>
                    <div className={css.tools}>
                      <button type="button" onClick={applyAdjustment}>
                        Use one line
                      </button>
                      <span role="status">
                        {tactic === "search"
                          ? "Use one space for each gap in this search description."
                          : "Replace tabs and line breaks with spaces."}{" "}
                        Review before saving.
                      </span>
                    </div>
                  </section>
                )}
                {step &&
                  !history?.cleared &&
                  !history?.pasted &&
                  !choosing &&
                  !(history?.restoredAt && step.action === "redo") && (
                    <div className={css.tools}>
                      {fullSuggestion && (
                        <button type="button" onClick={compareFullSuggestion}>
                          Review full suggestion
                        </button>
                      )}
                      <button type="button" onClick={changeWording}>
                        {history?.restoredAt
                          ? "Undo restoration"
                          : history?.shortenTo
                            ? "Undo shortening"
                            : history?.formatting
                              ? "Undo formatting"
                              : step.action === "undo"
                                ? "Undo AI suggestion"
                                : "Redo AI suggestion"}
                      </button>
                      <span role="status">
                        {history?.restoredAt
                          ? "Required wording restored. Undo pauses approval. Changing requirements clears undo."
                          : history?.shortenTo
                            ? "Shorter wording in editor."
                            : history?.formatting
                              ? "Text joined into one line."
                              : step.action === "undo"
                                ? "Suggestion in editor."
                                : "Previous wording restored."}{" "}
                        Typing or saving clears this option.
                      </span>
                    </div>
                  )}
                {candidate && !locked && (
                  <WordingChoice
                    current={text}
                    suggestion={candidate}
                    checks={comparisonRows}
                    previousOmission={pending?.previousOmission}
                    lengthWarning={suggestionLengthWarning}
                    warningInEnding={warningInEnding}
                    flaggedEnding={
                      warningInEnding ? opening?.omitted : undefined
                    }
                    combined={
                      combined
                        ? {
                            ...combined,
                            canSwitch: switchPlacement,
                            omissionReviewed: !!pending?.omissionReviewed,
                            onReviewOmission: reviewOmission,
                            onPosition: placeInSuggestion,
                            onApply: () => chooseWording(true, true),
                          }
                        : undefined
                    }
                    onChoose={chooseWording}
                  />
                )}
                {pending && !candidate && !locked && (
                  <p role="alert">
                    This comparison is out of date. Reopen the preview.
                  </p>
                )}
              </>
            )}
            {!next &&
              !pending &&
              !(step && history?.cleared) &&
              !singleLinePreview &&
              !overLimit && (
                <p role="status">
                  {tactic === "order"
                    ? "Products is already first."
                    : before.trim() === text.trim()
                      ? "Edit the text to make a change."
                      : "Use plain text without links, prices, payment instructions or unsupported offers."}
                </p>
              )}
            {saved && !blocked && (
              <p className={css.success} role="status">
                {restored
                  ? "Previous version restored."
                  : social
                    ? "Caption saved to the private calendar. Undo is available until you close this review."
                    : "Draft saved. The previous version is also available in Design history."}
              </p>
            )}
            {selectedSentences === undefined &&
              (saved || missing.length === 0) &&
              !pending &&
              !restored &&
              !blocked &&
              next && (
                <>
                  <label className={css.consent}>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={!!busy}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    {saved
                      ? "I want to restore the Before version."
                      : social
                        ? "I approve this caption for the private calendar."
                        : "I approve this change to my saved draft."}
                  </label>
                  <button
                    type="button"
                    disabled={!confirmed || !!busy}
                    className={css.primary}
                    onClick={() => approve(!!saved)}
                  >
                    {writing
                      ? "Saving…"
                      : saved
                        ? "Undo saved change"
                        : social
                          ? "Save caption"
                          : "Save to draft"}
                  </button>
                </>
              )}
          </>
        )}
        {verified ? (
          <p className={css.success} role="status">
            {`Private ${social ? "calendar" : "draft"} V${matched} matches the ${saved ? "restore" : "proposed change"}. No change was sent again. Reload Store Builder before editing.`}
          </p>
        ) : canVerify && s && next ? (
          <div className={css.tools}>
            <button type="button" disabled={!!busy} onClick={verify}>
              {busy === "verify" ? "Checking version…" : "Check saved version"}
            </button>
            <span>Reads the private version without saving again.</span>
          </div>
        ) : blocked ? (
          <p role="status">
            Reload Store Builder to check the current account and version.
          </p>
        ) : null}
        {warnOnExit && (
          <p className={css.note} role="status">
            {writing
              ? "Keep this page open until the save finishes."
              : "Leaving this page can discard your local wording and AI options."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <p className={css.note}>
          No publishing, social posting or checkout changes.
        </p>
      </div>
    </dialog>
  );
}

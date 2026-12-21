"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import s from "./parcel-prices.module.css";

import { ImportPanel } from "./import-panel";
import {
  type Declaration,
  type Rule,
  emptyDeclaration,
  declaration,
  limitMessage,
  blocked,
  summary,
  projection,
  terms,
} from "./import-cost";

export type LiveBox = {
  customs?: Declaration;
  country: string;
  postcode: string;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  battery: boolean;
  liquid: boolean;
};
export type LiveOption = {
  importRule?: Rule;
  serviceName: string;
  source: string;
  priceMinor: number;
  currency: string;
  daysMin?: number;
  daysMax?: number;
  dutyTerms?: string;
};
type Answer = { parcel: LiveBox; options: LiveOption[]; time: string };
const names = new Intl.DisplayNames(["en"], { type: "region" });
const usd = (minor: number) => "$" + (minor / 100).toFixed(2);
const aliases: Record<string, string> = {
  UAE: "AE",
  USA: "US",
  UK: "GB",
  KSA: "SA",
  TURKEY: "TR",
};
const title = (iso: string) => names.of(iso) || iso;
function resolve(value: string, codes: string[]) {
  const q = value.trim().toUpperCase();
  return (
    codes.find(
      (iso) =>
        iso === q || iso === aliases[q] || q === title(iso).toUpperCase(),
    ) ?? ""
  );
}
function duration(r: LiveOption) {
  const min = r.daysMin,
    max = r.daysMax;
  if (!Number.isInteger(min) || !min || min < 1)
    return "Transit time unconfirmed";
  return min + (max && max > min ? "–" + max : "") + " days";
}

export function ParcelPrices({
  destinations,
  endpoint,
  initial,
  details,
  transfer,
}: {
  destinations: string[];
  endpoint: string;
  initial?: Partial<LiveBox>;
  details?: (r: LiveOption, box: LiveBox) => ReactNode;
  transfer?: (parcel: LiveBox) => void;
}) {
  const list = useId();
  const [where, setWhere] = useState(initial?.country ?? "");
  const iso = resolve(where, destinations);
  const required = ["AU", "MY", "AR", "PH"].includes(iso);
  const [draft, update] = useState<Declaration>(emptyDeclaration);
  const plan = declaration(iso, draft);
  const [pending, wait] = useState(false);
  const [answer, display] = useState<Answer>();
  const choices = answer?.options.filter((r) => !blocked(plan, r)) ?? [];
  const [note, message] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!answer) return;
    const timer = setTimeout(() => {
      display(undefined);
      message("This comparison has expired. Check current prices again.");
    }, 300000);
    return () => clearTimeout(timer);
  }, [answer]);
  function reset() {
    controller.current?.abort();
    controller.current = null;
    wait(false);
    display(undefined);
    message("");
  }
  async function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (controller.current || plan.error) return;
    reset();
    const f = new FormData(e.currentTarget);
    const country = resolve(String(f.get("country")), destinations);
    if (!country) {
      message("Choose a country from the list or enter its two-letter code.");
      return;
    }
    const postcode = String(f.get("postcode") ?? "").trim();
    if (
      (!postcode && ["AU", "MY", "AR", "PH"].includes(country)) ||
      (postcode &&
        (!/^[\p{L}\p{N} -]{1,20}$/u.test(postcode) ||
          !/[\p{L}\p{N}]/u.test(postcode)))
    ) {
      message("Check the delivery postcode for this country.");
      return;
    }
    const p: LiveBox = {
      country,
      postcode,
      weightG: Number(f.get("weightG")),
      lengthCm: Number(f.get("lengthCm")),
      widthCm: Number(f.get("widthCm")),
      heightCm: Number(f.get("heightCm")),
      battery: f.get("goods") === "battery",
      liquid: f.get("goods") === "liquid",
    };
    if (
      ![p.weightG, p.lengthCm, p.widthCm, p.heightCm].every(
        (v, i) => Number.isSafeInteger(v) && v >= 1 && v <= (i ? 300 : 30000),
      )
    ) {
      message("Use 1–30,000 g and whole dimensions from 1 to 300 cm.");
      return;
    }
    const request = new AbortController();
    controller.current = request;
    wait(true);
    const timer = setTimeout(() => request.abort(), 30000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        redirect: "error",
        body: JSON.stringify(p),
        signal: request.signal,
      });
      if (controller.current !== request) return;
      if (!response.ok) {
        message(
          response.status === 429
            ? "Too many checks. Please retry in a minute."
            : response.status === 400
              ? "Check the destination, postcode and dimensions."
              : response.status === 401 || response.status === 403
                ? "Sign in with an eligible account to compare rates."
                : "Live prices are unavailable. Please try again.",
        );
        return;
      }
      const result = await response.json();
      if (controller.current !== request) return;
      if (!Array.isArray(result.options)) throw Error();
      const options: LiveOption[] = result.options
        .filter(
          (o: LiveOption) =>
            o?.source === "live" &&
            o.currency === "USD" &&
            Number.isSafeInteger(o.priceMinor) &&
            o.priceMinor > 0 &&
            typeof o.serviceName === "string",
        )
        .sort((a: LiveOption, b: LiveOption) => a.priceMinor - b.priceMinor);
      if (!options.length) {
        message(
          result.options.length
            ? "No live price returned. Published estimates are separate."
            : "No eligible live service for this parcel. Check the postcode, packed size and contents.",
        );
        return;
      }
      display({
        parcel: p,
        options,
        time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
      });
    } catch {
      if (controller.current === request)
        message("Live lookup failed. Check your connection and retry.");
    } finally {
      clearTimeout(timer);
      if (controller.current === request) {
        controller.current = null;
        wait(false);
      }
    }
  }
  const ordered = [...destinations].sort((a, b) =>
    title(a).localeCompare(title(b), "en"),
  );
  return (
    <section className={s.live} aria-label="Live parcel prices">
      <h3>Live shipping prices</h3>
      <p>
        Foshan, China · One air parcel · USD. Replace the example measurements
        with the packed size.
      </p>
      <form onSubmit={check} onChange={reset}>
        <div className={s.fields}>
          <label>
            Ship to
            <input
              type="text"
              name="country"
              required
              autoComplete="off"
              placeholder="Country or code"
              list={list}
              value={where}
              onChange={(e) => {
                const value = e.target.value;
                if (resolve(value, destinations) !== iso)
                  update(emptyDeclaration());
                setWhere(value);
              }}
            />
            <datalist id={list}>
              {ordered.map((c) => (
                <option key={c} value={title(c)}>
                  {c}
                </option>
              ))}
            </datalist>
            <small>{iso ? title(iso) + " · " + iso : "Search worldwide"}</small>
          </label>
          <label>
            Postcode
            <input
              key={iso}
              name="postcode"
              type="text"
              maxLength={20}
              autoComplete="off"
              required={required}
              placeholder={required ? "Required" : "If applicable"}
              defaultValue={initial?.country === iso ? initial.postcode : ""}
            />
          </label>
          <label>
            Parcel contents
            <select
              name="goods"
              defaultValue={
                initial?.battery
                  ? "battery"
                  : initial?.liquid
                    ? "liquid"
                    : "general"
              }
            >
              <option value="general">General goods</option>
              <option value="battery">With battery</option>
              <option value="liquid">Liquid or cosmetics</option>
            </select>
          </label>
        </div>
        <div className={s.measure}>
          <label>
            Weight (g)
            <input
              name="weightG"
              type="number"
              min={1}
              max={30000}
              required
              step={1}
              defaultValue={initial?.weightG ?? 500}
            />
          </label>
          {(["lengthCm", "widthCm", "heightCm"] as const).map((key, i) => (
            <label key={key}>
              {["Length", "Width", "Height"][i]} (cm)
              <input
                type="number"
                name={key}
                min={1}
                max={300}
                required
                step={1}
                defaultValue={initial?.[key] ?? [20, 15, 10][i]}
              />
            </label>
          ))}
        </div>
        <ImportPanel key={iso} country={iso} draft={draft} update={update} />
        <div className={s.action}>
          <button type="submit" disabled={pending || !!plan.error}>
            {pending ? "Checking live prices…" : "Check live prices"}
          </button>
          <small>
            Prices may be cached for up to 5 minutes. No booking or payment.
          </small>
        </div>
      </form>
      <div role="status">{note}</div>
      {answer && (
        <div className={s.results} aria-live="polite">
          <p>
            <strong>
              {title(answer.parcel.country)} · {answer.parcel.weightG} g
            </strong>{" "}
            · Checked at {answer.time} local time
          </p>
          {choices.length < answer.options.length && (
            <p role="status">
              {answer.options.length - choices.length} service(s) excluded by
              declared value.{" "}
              {choices.length
                ? "Confirm limits with the remaining services."
                : limitMessage(iso)}
            </p>
          )}
          {plan.error && (
            <p>Correct the customs details before comparing services.</p>
          )}
          {!plan.error &&
            choices.map((r, i) => {
              const estimate = projection(plan, r);
              return (
                <div className={s.option} key={i}>
                  <div>
                    <strong>{r.serviceName}</strong>{" "}
                    {i === 0 && <span>Lowest freight</span>}
                    <small>
                      {duration(r)} · {estimate ? terms(r) : summary(plan, r)}
                    </small>
                  </div>
                  <b>{usd(r.priceMinor)}</b>
                  {estimate && (
                    <p className="ob-import-summary">
                      <strong>
                        Estimated landed cost {usd(estimate.total)} ·{" "}
                        {usd(estimate.perUnit)} per unit
                      </strong>
                      <small>
                        Goods {usd(estimate.goods)} + freight{" "}
                        {usd(r.priceMinor)} + imports {usd(estimate.extra)} ·{" "}
                        {r.dutyTerms === "DDP"
                          ? "DDP, no additional import charge"
                          : "Separate charges assumed. Confirm before payment."}
                      </small>
                    </p>
                  )}
                  {details?.(r, answer.parcel)}
                </div>
              );
            })}
          <p>
            Final charges depend on carrier acceptance, reweighing, taxes and
            remote area fees.
          </p>
          {transfer && !plan.error && choices.length > 0 && (
            <button
              type="button"
              onClick={() => transfer({ ...answer.parcel, customs: draft })}
            >
              Use parcel in detailed calculator
            </button>
          )}
        </div>
      )}
    </section>
  );
}

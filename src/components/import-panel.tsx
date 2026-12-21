"use client";
import { useId, useState } from "react";
import {
  declaration,
  limitMessage,
  money,
  newLine,
  type Declaration,
  type Line,
} from "./import-cost";
import "./import-panel.css";
import {
  postalMarkets,
  guideFor,
  rangeNote,
  extraNotes,
  postalNote,
  referenceCharge,
} from "./destination-guide";

type Props = {
  country: string;
  draft: Declaration;
  update: (value: Declaration) => void;
};
function figure(value: number | null, c: string) {
  return value === null ? "Unconfirmed" : money(value, c);
}
export function ImportPanel({ country, draft: d, update }: Props) {
  const id = useId();
  const [show, toggle] = useState(false);
  const p = declaration(country, d);
  if (!country) return null;
  const guide = guideFor(country, p.c);
  const hasPostal = postalMarkets.has(country);
  if (!guide && !hasPostal)
    return (
      <div className="ob-import-note">
        <strong>Confirm destination terms</strong>
        <br />
        No matching destination in the enabled services on the 7 Dec 2026 rate
        card. Check serviceability, customs and local fees before dispatch. No
        import total assumed.
      </div>
    );
  const refCharge = referenceCharge(country, p.declared, p.c, d.cadRate ?? "");
  const standard = p.zone === "US" || p.zone === "EU";
  const directWarning =
    guide &&
    (p.declared !== null || p.units > 0) &&
    ((guide.hi &&
      p.cumulative >= guide.hi * 100 + (guide.excludeMax ? 0 : 1)) ||
      (guide.lo &&
        p.declared !== null &&
        p.declared < guide.lo * 100 + (guide.excludeMin ? 1 : 0)) ||
      (guide.qty && p.units > guide.qty));
  const eu = p.zone === "EU";
  const set = (v: Partial<Declaration>) => update({ ...d, ...v });
  const edit = (index: number, delta: Partial<Line>) =>
    set({
      lines: d.lines.map((l, i) => (index === i ? { ...l, ...delta } : l)),
    });
  const dirty =
    d.lines.length > 1 ||
    !!d.lines[0].unit ||
    !!d.previous ||
    d.voec === "no" ||
    d.lines[0].units !== "1";
  const expanded = show;
  const cur = eu ? "EUR" : "USD";
  return (
    <div
      className="ob-import"
      onChange={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement)
          e.preventDefault();
      }}
    >
      <div className="ob-import-heading">
        <div>
          <strong>
            {eu
              ? "EU duty & handling"
              : p.zone === "US"
                ? "US tariffs & clearance"
                : guide
                  ? "Destination rules & charges"
                  : "Postal customs checks"}
          </strong>
          <small>
            {eu
              ? "Direct services · €3 duty + €2 carrier handling per customs item, before VAT. These direct parcels must be below €150 or US$155."
              : p.zone === "US"
                ? "Selected services accept up to $60 declared value. Tariffs depend on classification and origin."
                : guide
                  ? rangeNote(guide)
                  : "Postal DAP · Recipient pays destination charges. Maximum 99 units."}
          </small>
          <small>
            {guide
              ? "Direct parcels · " + guide.details + " " + extraNotes(country)
              : postalNote(country)}
          </small>
          {guide?.term && (
            <small>
              {guide.term === "DDP"
                ? "Direct DDP · The sender pays. Check whether the charge is included."
                : "Direct DDU · The recipient pays import charges."}
            </small>
          )}
          {guide && hasPostal && (
            <small>
              Postal services have separate limits and fees. Check each result.
            </small>
          )}
        </div>
        {
          <button
            type="button"
            aria-expanded={show}
            aria-controls={id}
            onClick={() => toggle(!show)}
          >
            {show
              ? "Hide details"
              : dirty
                ? "Edit customs details"
                : standard
                  ? "Estimate landed cost"
                  : "Check declaration"}
          </button>
        }
      </div>
      {expanded && (
        <div id={id} className="ob-import-body">
          <small>
            7 Dec 2026 carrier terms · Enter actual values. Check the origin,
            prefilled as China. Blank charges stay unconfirmed.
          </small>
          <small>
            Carrier rules vary by service. Verify product eligibility, accurate
            value, origin, brand permissions, batteries and local delivery
            restrictions. Same-day shipments to the same recipient and address
            may be combined.
          </small>
          {country === "GB" && (
            <label>
              Declaration currency
              <select
                value={p.c}
                onChange={(e) =>
                  set({
                    localCurrency: e.target.value,
                    previous: "",
                    lines: d.lines.map((l) => ({ ...l, unit: "" })),
                    separate: false,
                    clearance: "",
                  })
                }
              >
                {["GBP", "USD", "EUR"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          {country === "NO" && (
            <label>
              Valid VOEC available
              <select
                value={d.voec ?? "unknown"}
                onChange={(e) =>
                  set({
                    voec:
                      e.target.value === "yes"
                        ? "yes"
                        : e.target.value === "no"
                          ? "no"
                          : "unknown",
                  })
                }
              >
                <option value="unknown">Unconfirmed</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
          )}
          {country === "CA" && (
            <label>
              CAD per US$1
              <input
                inputMode="decimal"
                maxLength={9}
                value={d.cadRate ?? ""}
                placeholder="For the CAD 20 check"
                onChange={(e) => set({ cadRate: e.target.value })}
              />
            </label>
          )}
          {eu && (
            <div className="ob-import-grid">
              <label>
                Declaration currency
                <select
                  value={d.currency}
                  onChange={(e) =>
                    set({
                      currency: e.target.value === "USD" ? "USD" : "EUR",
                      previous: "",
                      lines: d.lines.map((l) => ({ ...l, unit: "" })),
                      separate: false,
                    })
                  }
                >
                  <option value="EUR">EUR · Euro</option>
                  <option value="USD">USD · US dollar</option>
                </select>
              </label>
              <label>
                USD per €1
                <input
                  inputMode="decimal"
                  maxLength={10}
                  value={d.fx}
                  placeholder="Your exchange rate"
                  onChange={(e) => set({ fx: e.target.value })}
                />
              </label>
            </div>
          )}
          {d.lines.map((line, i) => (
            <div className="ob-import-item" key={i}>
              <div className="ob-import-heading">
                <strong>Product {i + 1}</strong>
                {d.lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      set({ lines: d.lines.filter((_, n) => n !== i) })
                    }
                  >
                    Remove product {i + 1}
                  </button>
                )}
              </div>
              <div className="ob-import-grid">
                <label>
                  Unit value ({p.c})
                  <input
                    inputMode="decimal"
                    maxLength={10}
                    placeholder="0.00"
                    value={line.unit}
                    onChange={(e) => edit(i, { unit: e.target.value })}
                  />
                </label>
                <label>
                  Quantity
                  <input
                    inputMode="numeric"
                    maxLength={5}
                    value={line.units}
                    onChange={(e) => edit(i, { units: e.target.value })}
                  />
                </label>
                <label>
                  HS code
                  <input
                    inputMode="numeric"
                    maxLength={14}
                    value={line.hs}
                    placeholder="6–10 digits"
                    onChange={(e) => edit(i, { hs: e.target.value })}
                  />
                </label>
                <label>
                  Origin code
                  <input
                    maxLength={2}
                    value={line.origin}
                    placeholder="CN"
                    onChange={(e) =>
                      edit(i, { origin: e.target.value.toUpperCase() })
                    }
                  />
                </label>
                <label>
                  Product description
                  <input
                    maxLength={120}
                    value={line.description}
                    placeholder="e.g. USB cable"
                    onChange={(e) => edit(i, { description: e.target.value })}
                  />
                </label>
                {p.zone === "US" && (
                  <label>
                    Combined tariff (%)
                    <input
                      inputMode="decimal"
                      value={line.tariff}
                      maxLength={7}
                      placeholder="Broker rate"
                      onChange={(e) => edit(i, { tariff: e.target.value })}
                    />
                  </label>
                )}
              </div>
            </div>
          ))}
          {d.lines.length < 50 && (
            <button
              type="button"
              onClick={() => set({ lines: [...d.lines, newLine()] })}
            >
              + Add product
            </button>
          )}
          <label>
            Other same-day parcels ({p.c})
            <input
              inputMode="decimal"
              value={d.previous ?? ""}
              maxLength={10}
              placeholder="Optional · limits only"
              onChange={(e) => set({ previous: e.target.value })}
            />
          </label>
          {!standard && (
            <div className="ob-import-lines" aria-live="polite">
              <div>
                <strong>Declared goods</strong>
                <b>{p.error ? "Check entries" : figure(p.declared, p.c)}</b>
              </div>
              {guide && (
                <small>
                  Direct parcel conditions ·{" "}
                  {rangeNote(guide) || "Review requirements"}
                </small>
              )}
              {!p.error && !directWarning && refCharge !== null && (
                <div>
                  <span>Potential direct service tax</span>
                  <b>{money(refCharge, "USD")}</b>
                </div>
              )}
              {guide?.cny && (
                <div>
                  <span>Direct clearance per parcel</span>
                  <b>CNY {guide.cny}</b>
                </div>
              )}
              {hasPostal && (
                <small>
                  Postal daily personal value up to CNY 1,000. The card lists
                  US$135 for Tracked Packet and US$150 for Postal Express and
                  Economy. Check conversion for other currencies.{" "}
                  {postalNote(country)}
                </small>
              )}
              <small>
                Reference amounts are separate from live freight. Confirm
                whether they are included. No tax or ID numbers are collected
                here.
              </small>
              {guide && p.c === "USD" && (
                <>
                  <label>
                    Confirmed unpaid charges (USD)
                    <input
                      value={d.clearance}
                      onChange={(e) => set({ clearance: e.target.value })}
                      inputMode="decimal"
                      maxLength={10}
                      placeholder="All taxes and fees still due"
                    />
                  </label>
                  <label className="ob-import-confirm">
                    <input
                      type="checkbox"
                      checked={d.separate}
                      onChange={(e) => set({ separate: e.target.checked })}
                    />
                    Include confirmed charges once for direct services
                  </label>
                  <small>
                    Only enter the combined amount excluded from freight. DDP
                    quotes skip additional charges. Blank amounts stay
                    unconfirmed.
                  </small>
                </>
              )}
            </div>
          )}
          {standard && (
            <>
              <small>
                {eu
                  ? "Items sharing the first six HS digits, description and origin count once per parcel. This estimate assumes a direct consumer sale. Check special territories separately."
                  : "Use the combined percentage confirmed for each product, including additional tariffs. Enter fixed costs below. No automatic tariff lookup. Same-day parcels to one recipient and address may count together."}
              </small>
              <div className="ob-import-grid">
                {eu && (
                  <label>
                    VAT / IOSS
                    <select
                      value={d.vatMode}
                      onChange={(e) =>
                        set({
                          vatMode: e.target.value as Declaration["vatMode"],
                          vat: "",
                          separate: false,
                        })
                      }
                    >
                      <option value="unknown">Unconfirmed</option>
                      <option value="paid">VAT paid via IOSS</option>
                      <option value="due">VAT payable</option>
                      <option value="replacement">
                        Invalid IOSS · replacement
                      </option>
                    </select>
                  </label>
                )}
                {eu && (d.vatMode === "due" || d.vatMode === "replacement") && (
                  <label>
                    VAT payable (EUR)
                    <input
                      inputMode="decimal"
                      maxLength={10}
                      value={d.vat}
                      placeholder="Confirmed amount"
                      onChange={(e) => set({ vat: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Other clearance fees ({cur})
                  <input
                    inputMode="decimal"
                    value={d.clearance}
                    maxLength={10}
                    placeholder="0 if confirmed free"
                    onChange={(e) => set({ clearance: e.target.value })}
                  />
                </label>
              </div>
              {eu && d.vatMode === "replacement" && (
                <small>
                  For invalid IOSS replaced by the carrier, enter VAT
                  separately. A 2% service fee applies to the declared goods
                  value.
                </small>
              )}
              {!p.error && !p.over && (
                <div className="ob-import-lines" aria-live="polite">
                  <div>
                    <span>Declared goods</span>
                    <b>{figure(p.declared, p.c)}</b>
                  </div>
                  {eu ? (
                    <>
                      <div>
                        <span>Temporary duty · {p.count} × €3</span>
                        <b>{figure(p.duty, cur)}</b>
                      </div>
                      <div>
                        <span>Handling · {p.count} × €2</span>
                        <b>{money(p.handling, cur)}</b>
                      </div>
                      <div>
                        <span>Fixed charges</span>
                        <b>{money(500 * p.count, cur)}</b>
                      </div>
                      <div>
                        <span>VAT</span>
                        <b>
                          {d.vatMode === "paid"
                            ? "Already paid"
                            : figure(p.vat, cur)}
                        </b>
                      </div>
                      {d.vatMode === "replacement" && (
                        <div>
                          <span>IOSS service · 2%</span>
                          <b>{figure(p.replacement, p.c)}</b>
                        </div>
                      )}
                    </>
                  ) : (
                    <div>
                      <span>Estimated tariff</span>
                      <b>{figure(p.duty, cur)}</b>
                    </div>
                  )}
                  <div>
                    <span>Other clearance</span>
                    <b>{figure(p.clearance, cur)}</b>
                  </div>
                  <div>
                    <strong>Potential import charges</strong>
                    <b>{figure(p.extrasUSD, "USD")}</b>
                  </div>
                </div>
              )}
              {d.separate &&
                !p.over &&
                !p.error &&
                (p.extrasUSD === null || p.declared === null) && (
                  <small role="status">
                    To estimate landed cost, complete{" "}
                    {eu
                      ? "unit value, exchange rate, VAT status and clearance fees"
                      : "unit value, tariff and clearance fees"}
                    . Enter 0 for confirmed zero charges.
                  </small>
                )}
              <label className="ob-import-confirm">
                <input
                  type="checkbox"
                  checked={d.separate}
                  onChange={(e) => set({ separate: e.target.checked })}
                />
                Include unpaid import charges in the landed estimate
              </label>
              <small>
                Select only if these costs are separate from freight. DDP skips
                extra charges.{" "}
                {eu ? "Enter your exchange rate to combine currencies. " : ""}
                The estimate uses declared goods plus freight and import
                charges. It does not change checkout.
              </small>
            </>
          )}
        </div>
      )}
      {p.error || p.over ? (
        <div role="alert" className="ob-import-warning">
          {p.error || limitMessage(country)}
        </div>
      ) : directWarning ? (
        <div role="alert" className="ob-import-warning">
          Outside the direct service limits. {rangeNote(guide)}. Check
          alternatives below.
        </div>
      ) : !expanded && dirty ? (
        <small>
          Declared {figure(p.declared, p.c)} ·{" "}
          {eu
            ? p.count +
              (p.count === 1 ? " customs item · " : " customs items · ") +
              money(p.count * 500, "EUR") +
              " fixed"
            : p.zone === "US"
              ? "Potential tariff " + figure(p.duty, "USD")
              : p.units + " units"}
        </small>
      ) : null}
    </div>
  );
}

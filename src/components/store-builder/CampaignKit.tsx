"use client";
import { useState } from "react";
import { fonts, usable, type Entry, type Kit } from "@/lib/brand-kit";
import css from "./Marketing.module.css";
export function CampaignMark({ kit }: { kit: Kit }) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      width="52"
      height="52"
      style={{
        flexShrink: 0,
        maxHeight: "clamp(36px,6cqw,78px)",
        maxWidth: "clamp(36px,6cqw,78px)",
      }}
    >
      <path fill={kit.accent} d={kit.symbol} />
      <path fill={kit.highlight} d={kit.detail} />
    </svg>
  );
}
export function CampaignKit({
  entries,
  slot,
  change,
  reload,
  problem,
}: {
  entries?: Entry[];
  slot: number;
  change: (n: number) => void;
  reload: () => void;
  problem: string;
}) {
  const kit = entries?.find((e) => e.slot === slot)?.recipe;
  return (
    <>
      <label>
        Campaign branding
        <select value={slot} onChange={(e) => change(Number(e.target.value))}>
          <option value={0}>Current store design</option>
          {entries?.map((e) => (
            <option key={e.slot} disabled={!usable(e.recipe)} value={e.slot}>
              {e.slot} · {e.recipe.name}
            </option>
          ))}
        </select>
      </label>
      {kit ? (
        <div
          className={css.identity}
          style={{ color: kit.accent, backgroundColor: kit.paper }}
        >
          <CampaignMark kit={kit} />
          <div>
            <strong style={{ fontFamily: fonts[kit.font] }}>{kit.name}</strong>
            <span>
              {[kit.accent, kit.highlight, kit.paper].map((colour, i) => (
                <i key={i} style={{ backgroundColor: colour }} title={colour} />
              ))}
              {kit.font} headings
            </span>
          </div>
        </div>
      ) : (
        <p>
          {problem ||
            (!entries
              ? "Loading saved kits…"
              : entries.length
                ? "Choose a saved kit to match your logo, colours and type across all formats."
                : "Save a design in Brand kit to reuse it here.")}
        </p>
      )}
      <button type="button" onClick={reload} disabled={!entries && !problem}>
        Reload saved kits
      </button>
    </>
  );
}
export function SocialCaption({ caption }: { caption: string }) {
  const [status, setStatus] = useState("");
  return (
    <>
      <h3>Social caption</h3>
      <p className={css.caption}>{caption}</p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(caption);
            setStatus("Copied");
          } catch {
            setStatus("Select the caption above to copy it.");
          }
        }}
      >
        Copy caption
      </button>
      {status && <span role="status">{status}</span>}
    </>
  );
}

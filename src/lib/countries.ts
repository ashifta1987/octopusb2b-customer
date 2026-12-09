/**
 * Country codes to names, for display only.
 *
 * The dropship destination selector offered the bare code "AE" (audit, 9 Dec),
 * which reads as an abbreviation nobody outside logistics has to know. The
 * value sent to the backend is still the code — only the label changes.
 *
 * Intl.DisplayNames covers every ISO-3166 alpha-2 code without a table to
 * maintain, so a destination the backend adds tomorrow is spelled out too. A
 * value that is not a 2-letter code (a name already, or something unexpected)
 * is passed through untouched.
 */
const display = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

export function countryName(code: string | null | undefined): string {
  const c = (code ?? "").trim();
  if (!/^[A-Za-z]{2}$/.test(c)) return c || "—";
  try {
    return display?.of(c.toUpperCase()) ?? c.toUpperCase();
  } catch {
    return c.toUpperCase();
  }
}

/** "United Arab Emirates (AE)" — where the code itself is worth keeping visible. */
export function countryNameWithCode(code: string | null | undefined): string {
  const c = (code ?? "").trim();
  const name = countryName(c);
  return /^[A-Za-z]{2}$/.test(c) && name.toUpperCase() !== c.toUpperCase() ? `${name} (${c.toUpperCase()})` : name;
}

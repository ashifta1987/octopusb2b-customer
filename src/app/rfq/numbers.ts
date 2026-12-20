// Use the same interpretation for draft previews and submitted requests.
export function quantity(raw: string) {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return 0;
  const units = Number(value);
  return Number.isSafeInteger(units) ? units : 0;
}

export function priceCents(raw: string) {
  const value = raw.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return 0;
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : 0;
}

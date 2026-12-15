const fields = ["title", "qty", "target", "spec", "city", "country", "needed_by", "incoterm"] as const;
export type DraftFields = Record<typeof fields[number], string>;

export function draftFields(data: FormData): DraftFields {
  return Object.fromEntries(fields.map(key => [key, String(data.get(key) ?? "")])) as DraftFields;
}

export function readDraft(text: string | null, now: number): DraftFields | null {
  if (!text) return null;
  try {
    const {saved, values} = JSON.parse(text);
    if (!Number.isFinite(saved) || saved > now || now - saved >= 8 * 3600_000) return null;
    if (!fields.every(key => typeof values[key] === "string")) return null;
    if (!["", "DDP"].includes(values.incoterm)) return null;
    return Object.fromEntries(fields.map(key => [key, values[key]])) as DraftFields;
  } catch { return null; }
}

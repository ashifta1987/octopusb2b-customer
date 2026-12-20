// Some listings put a labelled specification list at the end of the description.
// Move it only when every line can be shown intact and HQ has no structured rows.
export function productCopy(description: string | null, hasSpecs: boolean) {
  const original = { overview: description, specs: [] as { name: string; value: string }[] };
  if (!description || hasSpecs) return original;
  const heading = /^\s*specifications?\s*:\s*$/im.exec(description);
  if (!heading) return original;

  const lines = description
    .slice(heading.index + heading[0].length)
    .trim()
    .split(/\r?\n/);
  const specs: { name: string; value: string }[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const field = /^\s*[-*•⚬▪]*\s*(?:[•⚬▪]\s*)?([^:]{1,80}):\s*(.+)$/.exec(line);
    if (!field || !field[1].trim() || !field[2].trim()) return original;
    const name = field[1].trim();
    if (specs.some((s) => s.name === name)) return original;
    specs.push({ name, value: field[2].trim() });
  }
  return specs.length ? { overview: description.slice(0, heading.index).trim(), specs } : original;
}

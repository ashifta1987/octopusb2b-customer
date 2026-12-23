const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Notifications and emails can carry the record id; people share the readable code. Both must open the record. */
export function refColumn<T extends string>(ref: string, code: T): "id" | T {
  return uuid.test(ref) ? "id" : code;
}

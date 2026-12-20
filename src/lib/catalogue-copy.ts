// Keep public and signed-in names in sync with HQ.
export function cardTitle(title: string) {
  return title.trim();
}

export function orderQuantity(quantity: number, unit?: string | null) {
  const label = !unit || /^(pcs?\.?|pieces?|units?)$/i.test(unit)
    ? (quantity === 1 ? 'unit' : 'units') : unit;
  return quantity.toLocaleString('en-US') + ' ' + label;
}

export function minimumOrder(quantity: number, unit?: string | null) {
  return 'Minimum order: ' + orderQuantity(quantity, unit);
}

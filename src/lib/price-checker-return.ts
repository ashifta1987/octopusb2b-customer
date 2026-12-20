// A redirect to sign-in inherits the browser fragment outside the next parameter.
// Carry only the known calculator anchor through Google and email sign-in.
export function priceCheckerReturn(next: string | null, hash: string) {
  return next === "/shipments" && hash === "#shipping-calculator"
    ? "/shipments#shipping-calculator"
    : next;
}

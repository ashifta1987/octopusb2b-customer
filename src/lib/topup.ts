/*
 * Top-up switches. Kept out of the "use server" file, which may only export
 * async functions. See src/app/wallet/top-up/actions.ts for why these exist.
 */

/** Unit request_topup expects for p_amount. null = unconfirmed → form stays off. */
export const TOPUP_AMOUNT_UNIT: "major" | "minor" | null = null;

/** Methods offered in the form. Only bank transfer is wired; see GAPS.md. */
export const TOPUP_METHODS = { bank_transfer: "bank_transfer" } as const;


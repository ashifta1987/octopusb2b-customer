/*
 * Top-up constants. Kept out of the "use server" file, which may only export
 * async functions.
 *
 * Confirmed against the function source, 9 Dec:
 *   - request_topup's p_amount is MINOR units (cents). It goes straight into
 *     wallet_topups.amount_cents, and anything under 100 is rejected.
 *   - p_method is not validated by the function; "bank_transfer" matches
 *     submit_bank_transfer.
 *   - There is no currency argument: the function uses
 *     current_platform_currency().
 *   - It raises WALLET_DISABLED or NO_ORG.
 */

export const TOPUP_AMOUNT_UNIT = "minor" as const;

/** Smallest top-up the function accepts, in minor units. */
export const TOPUP_MIN_MINOR = 100;

/** Methods offered in the form. Only bank transfer is wired; see GAPS.md. */
export const TOPUP_METHODS = { bank_transfer: "bank_transfer" } as const;


export const WALLET_USAGE = "Wallet credit covers eligible services such as samples. Pay orders separately using the instructions on your order page. You can request a refund of unused credit to the original account. Cash withdrawals are unavailable.";

export function topupMinor(raw: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

// Money is in cents and percentages in basis points. Never treat invalid input as zero.
export function hundredths(input: string, optional = false) {
  const s = input.trim().replace(",", ".");
  if (optional && !s) return 0;
  if (!/^(?:\d{1,7}(?:\.\d{0,2})?|\.\d{1,2})$/.test(s)) return NaN;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function estimate(landed: number, targetMode: boolean, value: string, rate: string, ads: string, other: string) {
  const amount = hundredths(value), fee = hundredths(rate, true);
  const advertising = hundredths(ads, true), extra = hundredths(other, true);
  if (!Number.isSafeInteger(landed) || landed < 0) return {error:"Landed cost is unavailable."};
  if (!(fee >= 0 && fee < 10000)) return {error:"Enter a selling fee from 0 to 99.99%."};
  if (!Number.isFinite(advertising + extra)) return {error:"Use positive costs or zero, with up to two decimals."};
  if (!Number.isFinite(amount) || (!targetMode && !amount))
    return {error:targetMode ? "Enter a target margin from 0 to 99.99%." : "Enter a selling price above zero with up to two decimals."};
  const target = targetMode ? amount : 0;
  if (target + fee >= 10000) return {error:"Target margin and selling fee must total less than 100%."};
  const fixed = landed + advertising + extra;
  if (fixed > 999999999) return {error:"Costs exceed the calculator range."};
  // First cent where sale minus the rounded fee covers all fixed costs.
  const breakEven = Math.max(0, Math.ceil((fixed * 10000 - 4999) / (10000 - fee)));
  let price = targetMode ? Math.max(1,Math.ceil(fixed * 10000 / (10000 - fee - target))) : amount;
  const feeFor = (p: number) => Math.round(p * fee / 10000);
  // Allow for the platform rounding its fee to the nearest cent.
  if (targetMode && price <= 999999999 && (price - fixed - feeFor(price)) * 10000 < price * target) {
    price = Math.ceil((fixed * 10000 + 5000) / (10000 - fee - target));
  }
  if (price > 999999999) return {error:"Calculated price exceeds US$9,999,999.99. Reduce the margin or fees."};
  const fees = feeFor(price), profit = price - fixed - fees;
  return {price, fees, profit, advertising, extra, breakEven, margin:100 * profit / price};
}

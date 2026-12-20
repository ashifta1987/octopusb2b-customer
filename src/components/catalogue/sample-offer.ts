import { sampleId } from "@/lib/sample-route";

type Choice = { id: string; label: string | null; prices: number[] };
export type SampleOffer = {
  unit_cents: number | null; sample_fee_cents: number | null;
  processing_cents: number | null; extra_cents: number | null; choices: Choice[] | null;
};
export const cents = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
export const valid = (c: Choice) => c && sampleId.test(c.id) && Array.isArray(c.prices) && c.prices.length === 3 &&
  c.prices.every(v => cents(v) && v > 0);


export function pricedSample(offer: SampleOffer) {
  return Array.isArray(offer.choices) && offer.choices.some(valid) && cents(offer.sample_fee_cents)
    && cents(offer.processing_cents) && cents(offer.extra_cents);
}

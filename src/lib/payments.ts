/**
 * One source of truth for what the portal can actually do with money, and the
 * words it uses to say so.
 *
 * The audit of 9 Dec found the RFQ screen promising that "30% from your wallet
 * locks the order" while the Wallet and Pay screens said wallet payment was
 * unavailable, and Invoices offering a "Pay from wallet" button that only led
 * to the wallet. Three screens, three stories. Copy that describes the payment
 * process now comes from here, so a screen cannot drift on its own, and when
 * the backend gains `pay_order_from_wallet()` one flag flips.
 *
 * See GAPS.md, "Blocking: paying for goods from the wallet".
 */

/** Paying an order's advance or balance from the wallet, inside the portal. */
export const WALLET_ORDER_PAYMENT = false;

/** Topping the wallet up by bank transfer. `request_topup` is live. */
export const WALLET_TOP_UP = true;

/** The advance on a proforma invoice, as a percentage of the order. */
export const ADVANCE_PERCENT = 30;

/** The balance, due before shipment. */
export const BALANCE_PERCENT = 100 - ADVANCE_PERCENT;

/** Sending an RFQ costs nothing: neither submit function takes a fee or an allowance. */
export const RFQ_IS_FREE = true;

export const PAY = {
  /** Headline for any card or banner about paying an order. */
  unavailableTitle: "Paying an order from your wallet is not available in the portal yet.",

  /** The one-line version, for a side card. */
  unavailableShort: WALLET_ORDER_PAYMENT
    ? `Pay the ${ADVANCE_PERCENT}% advance or the balance from your wallet.`
    : `Paying an order's advance or balance from the wallet is not available in the portal yet. Finance confirms each payment and your invoice shows what is due.`,

  /** What actually happens today, in order. Used on the RFQ and Pay screens. */
  steps: [
    "Octopus quotes up to three factories against your target.",
    "You get one quote to accept or decline. It carries a validity date.",
    WALLET_ORDER_PAYMENT
      ? `On acceptance we issue a proforma invoice. ${ADVANCE_PERCENT}% from your wallet locks the order.`
      : `On acceptance we issue a proforma invoice for the ${ADVANCE_PERCENT}% advance. While the portal is in trial, finance confirms that payment outside the portal and records it against the invoice.`,
    `The remaining ${BALANCE_PERCENT}% falls due before shipment, after QC passes and before the bill of lading.`,
  ],

  /** Where "how do I pay?" goes. One destination, every screen. */
  href: "/pay",

  /** Label for the button that answers "how do I pay?". Never "Pay from wallet" while that is untrue. */
  cta: WALLET_ORDER_PAYMENT ? "Pay from wallet" : "How payment works",

  /** What topping up does and does not do. */
  topUpMeaning: WALLET_ORDER_PAYMENT
    ? "Credit in your wallet pays for orders, samples and pool commitments."
    : "Topping up puts credit in your wallet so it is ready. It does not pay an order on its own while order payment is outside the portal.",

  /** One cell in the seller panel's facts table. */
  sellerFact: WALLET_ORDER_PAYMENT ? "Prepaid wallet. No escrow." : "Prepaid wallet, no escrow. Confirmed by finance while in trial.",

  /** Row labels for any advance/balance split, so no screen invents its own. */
  advanceLabel: `${ADVANCE_PERCENT}% advance on the PI`,
  balanceLabel: `${BALANCE_PERCENT}% before shipment`,

  /** The payment terms in one sentence. Every screen that states them uses this. */
  termsLine: `${ADVANCE_PERCENT}% advance on the proforma invoice, then ${BALANCE_PERCENT}% before shipment, after QC passes and before the bill of lading.`,

  /** How each of those two payments actually reaches Octopus today. */
  confirmNote: WALLET_ORDER_PAYMENT
    ? "Both come from your wallet balance. There is no escrow."
    : "There is no escrow. While the portal is in trial, both payments are confirmed by Octopus finance outside the portal and recorded against your invoice, so nothing is charged from a screen here.",

  /** Said before Send RFQ, so nobody wonders what submitting costs. */
  rfqCost: RFQ_IS_FREE
    ? "Sending an RFQ is free. Nothing is charged to your wallet when you send it, and there is no limit on how many you send."
    : "Check the current RFQ fee before you send.",
} as const;

/**
 * Refunds. The customer path is a request to finance (`issue_payment_refund`
 * is staff-only, GAPS.md #2), the money lands back in the wallet against the
 * invoice it was paid on, and leaving the wallet is a return to the funding
 * account. Both refund entry points now say this, in these words.
 */
export const REFUND = {
  href: "/refund",
  cta: "Request a refund",
  /** Two sentences, used wherever refunds are explained. */
  how: "A refund is reviewed by Octopus finance before anything moves. Approved money comes back to your Octopus wallet as credit against the invoice it was paid on, with a credit note.",
  outOfWallet:
    "From the wallet you can spend that credit on the next order, or ask finance to return it to the account the money came from. It never leaves as cash.",
} as const;

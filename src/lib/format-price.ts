/**
 * USD price formatting.
 *
 * Admin now sends exact figures (annualTotal 623.04, annualPricePerMonth 51.92)
 * rather than rounded ones, so displayed prices must keep their cents. A price
 * shown as $624 against a $623.04 charge is a dispute waiting to happen.
 *
 * Whole numbers render without decimals ($59, not $59.00) and anything with
 * cents renders with exactly two ($623.04, $623.10 — never $623.1).
 */
export function formatUsd(amount: number): string {
  const hasCents = !Number.isInteger(amount);
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/**
 * GHS amount for the Paystack flow, e.g. "GHS 7,401" or "GHS 698.50".
 *
 * Always shown with "≈" by the caller: admin updates the GHS amount on each
 * Paystack plan once a day, so the figure is exactly today's charge but the
 * day-14 charge uses the rate on that day.
 */
export function formatGhs(amount: number): string {
  return `GHS ${formatUsd(amount)}`;
}

/**
 * The refunded card-check charge at signup, per the Paystack handoff. Admin
 * sends the live value as `card_check_ghs`; this is only used when it's absent.
 */
export const CARD_CHECK_GHS = 1;

/** The fixed line that must accompany any GHS figure. */
export const GHS_BILLING_NOTE = 'Billed in GHS at the exchange rate on the day of each charge.';

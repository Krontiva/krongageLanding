/** A price in both currencies, as admin's Paystack prices endpoint returns it. */
export type DualPrice = { usd?: number | null; ghs?: number | null };

export type LivePlan = {
  id: string;
  monthlyPrice?: number | null;
  /** Discounted monthly-equivalent, rounded. Superseded by annualPricePerMonth. */
  annualPrice?: number | null;
  /**
   * Exact figures, added by admin 2026-07-29 after both sides were double-rounding
   * (52 × 12 = $624 displayed against a $623.04 charge).
   *
   * `annualTotal` is the number actually charged on an annual plan — always
   * render the annual figure from it, never from annualPrice × 12. The older
   * monthlyPrice / annualPrice keys are still sent, so these stay optional and the
   * page falls back cleanly if a deploy lands out of order.
   */
  annualTotalCents?: number | null;
  annualTotal?: number | null;
  annualPricePerMonth?: number | null;
  monthlyPriceCents?: number | null;
  /** Free-trial length admin applies — both cadences get one. */
  trialDays?: number | null;
  currency?: string;
  /**
   * Paystack prices. `annual` is the FULL annual total in both currencies,
   * e.g. { usd: 623.04, ghs: 7401 } — never a per-month figure. The GHS value is
   * exactly what Paystack would charge today.
   */
  monthly?: DualPrice | null;
  annual?: DualPrice | null;
  /** Paystack: the refunded card-check charge at signup, in GHS (currently 1). */
  cardCheckGhs?: number | null;
};

/** Stripe-era endpoint: USD only, needs the shared secret. */
const ADMIN_PRICING_URL = 'https://admin.krongage.io/api/pricing/plans';

/**
 * Paystack endpoint: USD + GHS, public (no secret), served with max-age=3600.
 * Contract: docs/16-KRONGAGE-IO-PAYSTACK-HANDOFF.md §1.
 */
const PAYSTACK_PRICES_URL = 'https://admin.krongage.io/api/billing/prices';

/**
 * Fetches live plan prices from the admin app — the single source of truth
 * for pricing. Used server-side so the pricing page's first paint already
 * reflects admin-set prices. Returns null if the fetch fails; the page then
 * renders plans without a price rather than falling back to any hardcoded value.
 *
 * Reads the USD + GHS prices endpoint. If that fails (admin answers 503
 * "prices not available" when it can't price in GHS), falls back to the
 * USD-only endpoint, so the page shows USD without GHS rather than no prices
 * at all — which is what the handoff asks for.
 */
export async function getLivePlans(): Promise<LivePlan[] | null> {
  const paystack = await getPaystackPlans();
  if (paystack) return paystack;
  console.error('[pricing] Paystack prices unavailable — falling back to USD-only prices');
  return getUsdPlans();
}

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const dual = (v: unknown): DualPrice | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const usd = num(o.usd);
  return usd == null ? null : { usd, ghs: num(o.ghs) };
};

async function getPaystackPlans(): Promise<LivePlan[] | null> {
  try {
    const res = await fetch(PAYSTACK_PRICES_URL, {
      // Admin updates GHS at most once a day and says up to 1h caching is safe.
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`admin responded ${res.status}`);

    const data = await res.json();
    if (!Array.isArray(data?.plans)) throw new Error('Unexpected response shape');

    const cardCheckGhs = num(data.card_check_ghs);

    const plans = (data.plans as Record<string, unknown>[])
      .filter(p => typeof p?.id === 'string')
      .map((p): LivePlan => {
        const monthly = dual(p.monthly);
        const annual  = dual(p.annual);
        return {
          id:           p.id as string,
          monthlyPrice: monthly?.usd ?? null,
          annualTotal:  annual?.usd ?? null,
          trialDays:    num(p.trial_days),
          currency:     'USD',
          monthly,
          annual,
          cardCheckGhs,
        };
      });

    // An empty list would blank every price; treat it as unavailable instead.
    return plans.length ? plans : null;
  } catch (err) {
    console.error('[pricing] Paystack prices fetch failed:', err);
    return null;
  }
}

async function getUsdPlans(): Promise<LivePlan[] | null> {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    console.error('[pricing] WEBHOOK_SECRET not set');
    return null;
  }

  try {
    const res = await fetch(ADMIN_PRICING_URL, {
      headers: { Authorization: `Bearer ${secret}` },
      next: { revalidate: 60 },
    });

    if (!res.ok) throw new Error(`admin responded ${res.status}`);

    const data = await res.json();
    const plans = data?.plans;

    if (!Array.isArray(plans)) throw new Error('Unexpected response shape');

    return plans;
  } catch (err) {
    console.error('[pricing] Admin fetch failed:', err);
    return null;
  }
}

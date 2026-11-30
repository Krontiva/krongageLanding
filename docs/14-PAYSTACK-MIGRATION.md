# Stripe → Paystack migration (krongage.io side)

_Started 2026-11-26. The contract is admin's handoff,
[16-KRONGAGE-IO-PAYSTACK-HANDOFF.md](./16-KRONGAGE-IO-PAYSTACK-HANDOFF.md) (test mode live
2026-11-26). This file records how we implemented it and where we stand._

## Current state

**Paid checkout is Paystack only.** There is no feature flag: `NEXT_PUBLIC_CHECKOUT_MODE` is no
longer read and doesn't need to be set. The Stripe code is **commented out, not deleted** — search
for `STRIPE (on hold)` to find every piece.

> Trade-off, chosen deliberately: with Stripe commented out there is no one-switch rollback. If
> Paystack fails, restoring Stripe means uncommenting the marked code and redeploying.

| File | State |
|---|---|
| `src/lib/pricing.ts` | Reads public `GET /api/billing/prices` (USD + GHS, cached 1 h). If it fails (e.g. 503), falls back to the USD-only `/api/pricing/plans`, as the handoff asks. |
| `src/lib/paystack-popup.ts` | Loads `js.paystack.co/v2/inline.js` once (10 s timeout) and calls `resumeTransaction(access_code, callbacks)`. |
| `app/api/checkout/route.ts` | Paystack only: requires `access_code` and/or `authorization_url`, passes through `reference`, `card_check_ghs`, `trial_days`, `first_charge`. Stripe response handling commented out. |
| `components/CheckoutModal.tsx` | Opens the popup; hides our dialog while it's open; falls back to `authorization_url` if the script or popup fails. Stripe hand-offs and copy commented out. |
| `components/PricingPage.tsx` | `≈ GHS` next to USD when available, card-check note (amount from `card_check_ghs`), billing note, Paystack trust line. |
| `app/signup/complete/*` | Accepts `reference` / `trxref`, shows the reference for support, Paystack trial copy. |
| `components/EmbeddedCheckoutClient.tsx`, `src/lib/checkout-session.ts` | **Whole file commented out** (Stripe embedded checkout). |
| `app/checkout/page.tsx` | Stripe page commented out; route now redirects to `/pricing`. |
| `package.json` | `@stripe/stripe-js` and `@stripe/react-stripe-js` still listed (JSON can't hold comments). Nothing imports them, so they don't reach the browser bundle. |

## Where we differ from the handoff's suggestions

- **First-charge date.** The handoff suggests using `first_charge` from the checkout response
  for the amount and date. Our modal shows that sentence *before* the customer submits, so it
  uses the same rule locally (today + `trial_days`, amount from the prices endpoint). The
  response's `first_charge` is passed through but not displayed: the popup opens immediately,
  so there is no screen to show it on.
- **`source`.** We send `"krongage-web"` (the existing value); the handoff example shows
  `"krongage.io"`. It's free text for admin's event log.

## Testing

- Deploy to a **preview** first. `WEBHOOK_SECRET` must be set there for checkout-session.
- Card `4084 0840 8408 4081`, CVV `408`, any future expiry.
- Use a **real inbox you control** — a completed test checkout creates a real workspace. Send
  admin the addresses used so they can clean up.
- Check: popup opens; success → `/signup/complete?reference=…`; closing → `/signup/cancelled`;
  same email again → "already have an account".

## Cutover

1. Admin confirms test mode ✅ (doc 16).
2. We test on a preview deploy.
3. Joint end-to-end test.
4. Admin switches Paystack to live; we deploy to production.
   **Until admin is live, a production deploy sends real visitors through Paystack test mode.**
5. Stripe code stays commented out (not deleted) for now.

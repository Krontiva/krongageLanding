# 16 — krongage.io handoff: Paystack checkout

**For:** the krongage.io developers. **Status:** live in Paystack **test mode** (2026-11-26).
**Replaces:** doc 13 (Stripe handoff) for the checkout flow. Stripe is on hold.

## Summary

- Prices are fixed in **USD**. Paystack charges **GHS** at the exchange rate on the day of each charge.
- **Card only.** No mobile money.
- **14-day free trial, card required.** At signup Paystack takes a **GHS 1 card check**, which we refund
  straight away. The plan is charged automatically on day 14, then every month or year.
- Payment is confirmed by Paystack's webhook **to us**. krongage.io has no webhook and needs no Paystack keys.

## 1. Prices — `GET https://admin.krongage.io/api/billing/prices`

Public, no secret. Cache for up to 1 hour (`Cache-Control: public, max-age=3600` is set).

```json
{
  "display_currency": "USD",
  "charge_currency": "GHS",
  "rate": 11.8773,
  "updated_at": "2026-11-25T14:37:09.790Z",
  "card_check_ghs": 1,
  "plans": [
    { "id": "growth",       "trial_days": 14,
      "monthly": { "usd": 59,  "ghs": 701  }, "annual": { "usd": 623.04,  "ghs": 7401  } },
    { "id": "professional", "trial_days": 14,
      "monthly": { "usd": 129, "ghs": 1533 }, "annual": { "usd": 1362.24, "ghs": 16180 } }
  ]
}
```

- `ghs` is exactly what Paystack would charge **today**. Annual figures are the **full annual total**.
- GHS amounts change at most once a day. Show them as **"≈ GHS 701"** with a note such as
  *"Billed in GHS at the exchange rate on the day of each charge."*
- `503 { "error": "prices not available" }` → fall back to USD-only display.

## 2. Start checkout — `POST https://admin.krongage.io/api/billing/checkout-session`

**Server-side only** (Vercel function), with the same shared secret as today:
`Authorization: Bearer <WEBHOOK_SECRET>`. Request body is unchanged:

```json
{
  "plan": { "id": "growth", "billing": "monthly" },
  "user": { "firstName": "Ama", "lastName": "Mensah", "email": "ama@example.com",
            "company": "Acme", "phone": "+233…" },
  "source": "krongage.io"
}
```

`plan.id`: `growth` | `professional`. `plan.billing`: `monthly` | `annual`.

**200 response:**

```json
{
  "provider": "paystack",
  "access_code": "nr7e9qjjng4qskv",
  "authorization_url": "https://checkout.paystack.com/nr7e9qjjng4qskv",
  "reference": "kgs_bbaee6124be944d583c1bfff2c6c3720",
  "card_check_ghs": 1,
  "trial_days": 14,
  "first_charge": { "usd": 59, "ghs": 701, "on": "2026-12-10" }
}
```

**Errors (unchanged from the Stripe contract):**

| Status | Body | Meaning |
|---|---|---|
| 400 | `{ "error": "…" }` | Missing/invalid email, names or plan |
| 401 | `{ "error": "unauthorized" }` | Wrong or missing shared secret |
| 409 | `{ "reason": "active_account", "login_url": "https://web.krongage.io" }` | Email already has a workspace |
| 409 | `{ "reason": "subscription_inactive", "login_url": "https://web.krongage.io/settings?section=billing" }` | Workspace exists but billing has lapsed. Send them to `login_url` (card update / reactivation happen inside the app) |
| 429 | `{ "error": "Too many requests" }` | Rate limited |
| 503 | `{ "error": "billing not configured" }` | Our side isn't ready (e.g. plans not synced) |

## 3. In the browser

```html
<script src="https://js.paystack.co/v2/inline.js"></script>
```

```js
const popup = new PaystackPop();
popup.resumeTransaction(access_code, {
  onSuccess: (tx) => location.assign(`/signup/complete?reference=${encodeURIComponent(tx.reference)}`),
  onCancel:  () => location.assign('/signup/cancelled'),
});
```

**Fallback:** if the script fails to load or the popup is blocked, redirect to `authorization_url`.
Paystack then returns the customer to `https://krongage.io/signup/complete?reference=…&trxref=…`
(both parameters are the same value), or to `https://krongage.io/signup/cancelled` if they cancel.

## 4. Pages and wording

- **`/signup/complete`**: "We're setting up your workspace — check your email." It is **not** proof of
  payment; we create the workspace from Paystack's webhook (usually within a minute). Keep `reference`
  for support.
- **Checkout / pricing wording** (suggested):
  *"Card required. We'll check your card with a GHS 1 charge, refunded immediately. $0 today.
  Your 14-day trial starts now; your first charge of $59 (≈ GHS 701) is on 10 Dec 2026."*
  Use `first_charge` from the checkout response for the amount and date.
- Remove any mobile money wording.

## 5. Don'ts

- Don't add a Paystack webhook on krongage.io, and don't bring back `/api/paystack/webhook`.
- Don't put any Paystack key in krongage.io. None is needed.
- Don't send the shared secret to the browser: call checkout-session from your server.
- Don't remove the Stripe code until after the live cutover.

## 6. Testing (Paystack test mode)

The endpoints above are in test mode now.

- Test card: **4084 0840 8408 4081**, CVV **408**, any future expiry date.
- Use a **real inbox you control** for test signups: a completed test checkout creates a real
  KronGage workspace and sends the welcome email. Tell us the addresses so we can clean up afterwards.

## 7. Cutover

1. We confirm test mode is ready ✅ (this doc).
2. You build and test behind your flag against test mode.
3. Joint test (one full signup, end to end).
4. We switch Paystack to live; you flip your flag.
5. Only then remove the Stripe code.

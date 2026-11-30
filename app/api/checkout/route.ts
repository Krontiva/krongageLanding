/**
 * POST /api/checkout
 *
 * Starts a paid Paystack checkout by proxying to the admin app, which answers
 * { access_code, authorization_url, reference, card_check_ghs, trial_days,
 * first_charge }. The browser opens the popup with access_code, or falls back to
 * authorization_url.
 *
 * The Stripe modes (hosted redirect → { url }, embedded → { client_secret,
 * publishable_key }) are commented out below, marked "STRIPE (on hold)".
 *
 * This MUST stay server-side: it carries WEBHOOK_SECRET as a bearer token, which
 * must never reach client-side JavaScript.
 *
 * We deliberately send NO amount, currency or price id — admin resolves the
 * price from its live catalog. That is what makes it impossible for a
 * tampered browser request to buy Professional at Starter prices, and it is why
 * this route needs no amount-verification guard of its own.
 *
 * Prices are fixed in USD. Under Paystack admin charges GHS at the daily rate;
 * the conversion happens entirely on their side.
 *
 * Contract: docs/16-KRONGAGE-IO-PAYSTACK-HANDOFF.md §2
 * (Stripe, on hold: docs/13-KRONGAGE-IO-STRIPE-HANDOFF.md §2).
 */

import { NextRequest, NextResponse } from 'next/server';

const ADMIN_CHECKOUT_URL = 'https://admin.krongage.io/api/billing/checkout-session';

/** Only these are self-serve. `starter` uses /api/signup/starter; `enterprise` is contract-sold. */
const SELF_SERVE_PLANS = ['growth', 'professional'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    console.error('[checkout] WEBHOOK_SECRET not set');
    return NextResponse.json({ error: 'Checkout is not configured' }, { status: 503 });
  }

  let body: {
    plan?: { id?: string; billing?: string };
    user?: { firstName?: string; lastName?: string; email?: string; company?: string; phone?: string };
    ui_mode?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const planId = body.plan?.id ?? '';
  const billing = body.plan?.billing === 'annual' ? 'annual' : 'monthly';
  // STRIPE (on hold): anything other than an explicit "embedded" was the redirect
  // flow; omitting ui_mode entirely kept admin's redirect response untouched.
  // const embedded = body.ui_mode === 'embedded';
  const user = body.user ?? {};
  // Email is the login identity, the payment customer email, and the key billing
  // events are matched on — normalise it here so one casing is used everywhere.
  const email = (user.email ?? '').trim().toLowerCase();

  if (!SELF_SERVE_PLANS.includes(planId)) {
    return NextResponse.json({ error: `plan '${planId}' is not self-serve` }, { status: 400 });
  }
  if (!EMAIL_RE.test(email) || !user.firstName?.trim() || !user.lastName?.trim()) {
    return NextResponse.json({ error: 'Name and a valid email are required' }, { status: 400 });
  }

  try {
    const res = await fetch(ADMIN_CHECKOUT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        plan: { id: planId, billing },
        user: {
          firstName: user.firstName.trim(),
          lastName: user.lastName.trim(),
          email,
          company: user.company?.trim() || '',
          phone: user.phone?.trim() || '',
        },
        source: 'krongage-web',
        // STRIPE (on hold): omitted entirely on the redirect path.
        // ...(embedded ? { ui_mode: 'embedded' } : {}),
      }),
      cache: 'no-store',
      // Session creation is normally ~1.3s. Without a ceiling, an admin host that
      // hangs rather than erroring leaves the customer's button spinning forever;
      // this fails into the visible "try again" state instead.
      signal: AbortSignal.timeout(15_000),
    });

    const data = await res.json().catch(() => null);

    if (res.ok) {
      // Either is enough: access_code opens the popup, authorization_url is the
      // full-page fallback if the popup can't load. Both should normally arrive.
      const accessCode = typeof data?.access_code === 'string' ? data.access_code : null;
      const authUrl =
        typeof data?.authorization_url === 'string' && data.authorization_url.startsWith('https://')
          ? data.authorization_url
          : null;
      if (!accessCode && !authUrl) {
        console.error('[checkout] Admin returned 200 without access_code/authorization_url:', JSON.stringify(data));
        return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });
      }
      return NextResponse.json({
        provider:          'paystack',
        access_code:       accessCode,
        authorization_url: authUrl,
        reference:         data?.reference ?? null,
        card_check_ghs:    typeof data?.card_check_ghs === 'number' ? data.card_check_ghs : null,
        trial_days:        typeof data?.trial_days === 'number' ? data.trial_days : null,
        first_charge:      data?.first_charge ?? null,
      });

      // STRIPE (on hold) — embedded and hosted-redirect responses:
      // // The two modes return different shapes, so the "is this session usable?"
      // // guard has to differ too. An embedded response carries no `url` at all —
      // // checking for one here would fail every embedded session as a 502.
      // if (embedded) {
      //   // Both are required: the secret mounts the form, and the key is what
      //   // Stripe.js authenticates with. Admin resolves the key from the same
      //   // config that created the session, so a cross-sandbox mismatch can't
      //   // happen — but a missing one still leaves nothing to mount.
      //   if (!data?.client_secret || !data?.publishable_key) {
      //     console.error('[checkout] Admin returned 200 without client_secret/publishable_key:', JSON.stringify(data));
      //     return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });
      //   }
      //   // The client secret is designed to live in the browser and is scoped to
      //   // this one session; the publishable key is publishable by definition.
      //   // Neither is WEBHOOK_SECRET, which never leaves this file.
      //   return NextResponse.json({
      //     client_secret:   data.client_secret,
      //     publishable_key: data.publishable_key,
      //     session_id:      data.session_id ?? null,
      //   });
      // }
      //
      // // A 200 without a url is not a usable session — treat it as an upstream
      // // failure rather than redirecting the browser to `undefined`.
      // if (!data?.url) {
      //   console.error('[checkout] Admin returned 200 without a url:', JSON.stringify(data));
      //   return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });
      // }
      // return NextResponse.json({ url: data.url, session_id: data.session_id ?? null });
    }

    // Already has an account — a real user path, not an error.
    //
    // `reason` splits it in two: `active_account` → "sign in instead";
    // `subscription_inactive` → a lapsed customer who reactivates inside the app
    // (Settings → Billing). Pass both fields through and treat
    // login_url as opaque — the inactive variant carries a path, so rebuilding it
    // from NEXT_PUBLIC_APP_URL would drop the destination.
    if (res.status === 409) {
      return NextResponse.json(
        {
          error: 'email already has an account',
          reason: data?.reason === 'subscription_inactive' ? 'subscription_inactive' : 'active_account',
          login_url: data?.login_url || process.env.NEXT_PUBLIC_APP_URL || 'https://web.krongage.io',
        },
        { status: 409 },
      );
    }

    if (res.status === 429) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    // 400 is our bug (bad payload), 401 is a secret mismatch, 503 is admin
    // misconfigured. None of those are the customer's fault or fixable by them,
    // so log the detail and show a generic message.
    console.error(`[checkout] Admin responded ${res.status}:`, JSON.stringify(data));
    return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });

  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    console.error(`[checkout] Admin fetch ${timedOut ? 'timed out' : 'failed'}:`, err);
    return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });
  }
}

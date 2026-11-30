/**
 * Paystack Inline (v2) popup for the paid-signup flow.
 *
 * Admin initialises the transaction server-side and returns an `access_code`;
 * we only resume it in the popup. No Paystack key of any kind lives on this
 * site, and no webhook either — Paystack reports payments straight to admin.
 *
 * The popup's onSuccess is NOT proof of payment and unlocks nothing. It just
 * moves the customer to /signup/complete; admin confirms the charge with
 * Paystack and provisions the account from that.
 *
 * Reference: https://paystack.com/docs/developer-tools/inlinejs/
 */

const SCRIPT_SRC = 'https://js.paystack.co/v2/inline.js';
const LOAD_TIMEOUT_MS = 10_000;

export interface PaystackCallbacks {
  onSuccess: (tx: { reference?: string; trxref?: string }) => void;
  onCancel: () => void;
  onError: (err: unknown) => void;
}

interface PaystackPopInstance {
  resumeTransaction: (accessCode: string, callbacks?: Partial<PaystackCallbacks> & { onLoad?: () => void }) => unknown;
}

declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopInstance;
  }
}

let loading: Promise<void> | null = null;

/** Load inline.js once. Rejects on network failure, a blocker, or timeout. */
export function loadPaystack(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.PaystackPop) return Promise.resolve();
  if (loading) return loading;

  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;

    const timer = window.setTimeout(() => fail(new Error('Paystack script timed out')), LOAD_TIMEOUT_MS);

    function fail(err: Error) {
      window.clearTimeout(timer);
      script.remove();
      loading = null; // allow a retry on the next attempt
      reject(err);
    }

    script.onload = () => {
      window.clearTimeout(timer);
      if (window.PaystackPop) resolve();
      else fail(new Error('Paystack script loaded without PaystackPop'));
    };
    script.onerror = () => fail(new Error('Paystack script failed to load'));

    document.head.appendChild(script);
  });

  return loading;
}

/**
 * Open the popup for an admin-initialised transaction. Throws synchronously if
 * the script isn't loaded, so the caller can fall back to the redirect URL.
 */
export function openPaystackPopup(accessCode: string, callbacks: PaystackCallbacks): void {
  if (!window.PaystackPop) throw new Error('PaystackPop unavailable');
  const popup = new window.PaystackPop();
  popup.resumeTransaction(accessCode, callbacks);
}

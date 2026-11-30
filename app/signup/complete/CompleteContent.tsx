/**
 * The body of /signup/complete.
 *
 * Deliberately a *server* component taking plain props. It used to read the
 * query with `useSearchParams`, which forced the whole card to render on the
 * client: the HTML arrived with a nav, a footer and nothing in between, so the
 * page could only show its real copy once JS had loaded and hydrated. This is
 * the screen a customer lands on in the second after paying — the one moment
 * where a spinner reads as a failed payment — and it was also unverifiable with
 * curl, which cost two rounds of "the page is missing" with admin.
 *
 * Two constraints from docs/13-KRONGAGE-IO-STRIPE-HANDOFF.md §5:
 *
 *  1. Landing here is NOT proof of payment. It's a plain redirect anyone can
 *     visit. Payment truth lives in the Stripe webhook admin receives, so this
 *     must not say "payment confirmed" or unlock anything.
 *  2. Don't promise instant access. Provisioning runs off that webhook and is
 *     asynchronous. "Check your email" is the correct message.
 *
 * `session_id` may be appended for support traceability only (§12a). We do not
 * read it, and nothing here depends on any query param being present.
 *
 * Under Paystack, the transaction `reference` is shown so a customer can quote
 * it to support. It is display-only; admin confirms payment with Paystack.
 */


interface Props {
  /** Optional plan label for the copy. Absent on the paid redirect path. */
  planName?: string;
  /** The free-starter modal passes ?type=free; paid arrivals carry nothing. */
  isFree?: boolean;
  /** Paystack transaction reference, already validated by the page. */
  reference?: string;
}

export default function CompleteContent({ planName = '', isFree = false, reference = '' }: Props) {
  // STRIPE (on hold): set to `Boolean(reference)` to show the Stripe wording
  // again for arrivals without a Paystack reference.
  const paystack = true;
  return (
    <>
      {/* Icon */}
      <div className="w-[72px] h-[72px] rounded-full bg-[#EEF5FD] flex items-center justify-center mx-auto mb-7">
        <svg width="34" height="34" viewBox="0 0 34 34" fill="none">
          <circle cx="17" cy="17" r="17" fill="#0D47A1" opacity=".12"/>
          <polyline
            points="9,17 14,22 25,11"
            stroke="#0D47A1"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Heading — never claims payment or ready-to-use access */}
      <h1 className="text-[30px] font-extrabold text-[#0f172a] tracking-[-0.8px] mb-3 leading-[1.2] max-[560px]:text-2xl">
        {isFree ? 'You\'re all set!' : 'Check your email'}
      </h1>
      <p className="text-[15px] text-[#64748b] leading-[1.7] mb-9 [&_strong]:text-[#0f172a] [&_strong]:font-bold">
        {isFree ? (
          <>Your free <strong>{planName || 'Starter'}</strong> workspace is being created. We&apos;re setting things up — this takes about a minute.</>
        ) : (
          <>
            Your{planName ? <> <strong>{planName}</strong></> : ''} account is being set up now.
            We&apos;ll email your login details to <strong>the address you signed up with</strong> —
            it usually arrives within a minute.
          </>
        )}
      </p>

      {/* Steps */}
      <div className="flex flex-col gap-[14px] text-left">
        <div className="flex items-start gap-3 text-sm text-[#475569] leading-[1.5]">
          <span className="w-6 h-6 rounded-full bg-[#0D47A1] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-px">1</span>
          <span>Check your inbox — you&apos;ll receive an email from <strong>info@krontiva.com</strong> with your login link and a temporary password.</span>
        </div>
        <div className="flex items-start gap-3 text-sm text-[#475569] leading-[1.5]">
          <span className="w-6 h-6 rounded-full bg-[#0D47A1] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-px">2</span>
          <span>Sign in with your temporary password. KronGage will prompt you to set a new one on your first login.</span>
        </div>
        {!isFree && (
          <div className="flex items-start gap-3 text-sm text-[#475569] leading-[1.5]">
            <span className="w-6 h-6 rounded-full bg-[#0D47A1] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-px">3</span>
            {paystack ? (
              <span>Nothing has been charged today apart from a <strong>small card check</strong>, which is refunded immediately. Your first payment is taken at the end of your <strong>14-day free trial</strong>, and you can cancel before then.</span>
            ) : (
              <span>Nothing has been charged today. Your first payment is taken at the end of your <strong>14-day free trial</strong>, and you can cancel before then.</span>
            )}
          </div>
        )}
      </div>

      {!isFree && reference && (
        <p className="text-xs text-[#94a3b8] mt-6">
          Payment reference: <span className="font-mono text-[#475569]">{reference}</span>
        </p>
      )}

      <div className="h-px bg-[#f1f5f9] my-9" />

      {/* CTA */}
      <a
        href={process.env.NEXT_PUBLIC_APP_URL || 'https://web.krongage.io'}
        className="inline-flex items-center gap-2 bg-[#0D47A1] text-white text-base font-extrabold px-10 py-4 rounded-full transition-[background,transform] hover:bg-[#0a3680] hover:-translate-y-px tracking-[0.01em] max-[560px]:text-[15px] max-[560px]:px-8 max-[560px]:py-[14px]"
      >
        Log in to KronGage
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M3 8h10M9 4l4 4-4 4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </a>

      <p className="text-[13px] text-[#94a3b8] mt-5 leading-[1.6]">
        Can&apos;t find the email? Check your spam folder (sender: <strong>info@krontiva.com</strong>)
        or contact <a href="mailto:support@krontiva.africa" className="text-[#0D47A1] font-semibold">support@krontiva.africa</a>.
      </p>
    </>
  );
}

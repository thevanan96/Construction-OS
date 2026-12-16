import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_EMAIL, LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Refund Policy — FieldMetrik',
  description: 'How refunds and cancellations work for FieldMetrik subscriptions.',
};

export default function RefundPage() {
  return (
    <LegalPage
      title="Refund Policy"
      intro="We want you to be happy with FieldMetrik. This policy explains when you can get your money back and how cancelling works."
    >
      <h2>1. Try before you pay</h2>
      <p>
        The Free plan has no time limit, so you can use FieldMetrik on a real site before paying anything. Pilot companies
        also get Pro features free for 4 weeks.
      </p>

      <h2>2. 14-day money-back guarantee</h2>
      <p>
        If you are not satisfied, you can ask for a full refund within 14 days of any subscription payment, whether it was
        your first payment, a renewal or an upgrade. You do not need to give a reason.
      </p>

      <h2>3. After 14 days</h2>
      <p>
        Payments older than 14 days are not normally refunded, but you can cancel at any time to stop future renewals. If
        something went wrong on our side, for example the service was unavailable for a long time or you were charged by
        mistake, contact us and we will put it right.
      </p>

      <h2>4. How to ask for a refund</h2>
      <p>
        Paddle.com, our reseller and Merchant of Record, processes all payments and refunds. Either reply to your Paddle
        receipt email, use <a href="https://paddle.net" target="_blank" rel="noreferrer">paddle.net</a> to find your order,
        or email us at <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a> with the email address you paid with. Refunds go
        back to the original payment method, usually within 5–10 business days depending on your bank.
      </p>

      <h2>5. Cancelling</h2>
      <p>
        Cancel any time in the app under Plan &amp; billing → Manage billing. Your plan stays active until the end of the
        period you paid for, then your account moves to Free. Cancelling or getting a refund never deletes your data:
        records above the Free plan&apos;s limits become read-only.
      </p>

      <h2>6. Plan changes</h2>
      <p>
        When you switch between Pro and Business, or between monthly and yearly, Paddle charges or credits the difference
        for the rest of your billing period straight away.
      </p>

      <p>
        See also our <Link href="/terms">terms of service</Link> and <Link href="/pricing">pricing</Link>.
      </p>
    </LegalPage>
  );
}

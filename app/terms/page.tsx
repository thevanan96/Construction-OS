import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_EMAIL, LEGAL_ENTITY, LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Terms of Service — FieldMetrik',
  description: 'The terms that apply when you use FieldMetrik.',
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={`These terms are an agreement between you (the company or person who creates a FieldMetrik account) and ${LEGAL_ENTITY} ("JTK LABS", "we", "us"), the maker of FieldMetrik. By creating an account or using FieldMetrik at fieldmetrik.com you agree to them.`}
    >
      <h2>1. The service</h2>
      <p>
        FieldMetrik is web software for construction companies to record workers, sites, daily attendance, wages,
        payments, site expenses and materials, and to produce reports and payslips. What you can use depends on your
        plan, described on our <Link href="/pricing">pricing page</Link>.
      </p>

      <h2>2. Your account</h2>
      <p>
        You must give accurate details and keep your password safe. You are responsible for what happens under your
        account, including the actions of people you let use it. Tell us straight away at {LEGAL_EMAIL} if you think your
        account has been used without permission.
      </p>

      <h2>3. Plans, payment and renewal</h2>
      <p>
        The Free plan costs nothing and has no time limit. Pro and Business are paid subscriptions, billed monthly or
        yearly in US dollars, in advance.
      </p>
      <p>
        Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all
        our orders. Paddle provides all customer service inquiries and handles returns. When you buy a subscription
        you also agree to Paddle&apos;s buyer terms. Paddle collects payment, issues invoices and adds any sales tax or VAT
        that applies where you are.
      </p>
      <p>
        Subscriptions renew automatically at the end of each billing period until you cancel. You can cancel at any time
        from Plan &amp; billing → Manage billing in the app; your plan stays active until the end of the period you have
        paid for. We will give at least 30 days&apos; notice by email before changing the price of an existing subscription.
      </p>
      <p>Refunds are covered by our <Link href="/refund">refund policy</Link>.</p>

      <h2>4. Plan limits, downgrades and failed payments</h2>
      <p>
        Each plan has limits on sites, workers and features. If your account is above its plan, for example after you
        downgrade, a pilot ends or a payment fails, we do not delete your data: the records above the limit, and features
        your plan does not include, become read-only until you upgrade or bring your usage within the limit.
      </p>

      <h2>5. Pilot programme</h2>
      <p>
        Companies we invite to the pilot get Pro features free for 4 weeks. At the end of the pilot the account moves to
        the plan you choose, or to Free if you do not choose one. Any founding discount offered to pilot companies applies
        as described when it is offered.
      </p>

      <h2>6. Your data</h2>
      <p>
        The information you enter, including details about your workers, stays yours. You give us permission to store
        and process it only to run FieldMetrik for you, as described in our <Link href="/privacy">privacy policy</Link>.
        You are responsible for having the right to record your workers&apos; information and for telling them about it
        where the law requires. You can delete records, or your whole account, from the app at any time.
      </p>

      <h2>7. Acceptable use</h2>
      <p>
        Do not use FieldMetrik to break the law, to store information you have no right to hold, to try to access other
        customers&apos; data, to overload or disrupt the service, or to resell it without our written agreement.
      </p>

      <h2>8. Wage calculations</h2>
      <p>
        FieldMetrik calculates wages and balances from the attendance, rates and payments you enter. Check the figures
        before paying your workers: you remain responsible for paying them correctly and for meeting employment, tax and
        social security obligations.
      </p>

      <h2>9. Availability and changes</h2>
      <p>
        We work to keep FieldMetrik available and your data backed up, but we do not promise uninterrupted service. We
        may improve or change features; if we remove a feature that is central to a paid plan, we will tell you in
        advance and you may cancel and ask for a pro-rata refund of the unused period.
      </p>

      <h2>10. Liability</h2>
      <p>
        To the extent the law allows, FieldMetrik is provided &quot;as is&quot;, and our total liability to you for any claim
        relating to the service is limited to the amount you paid us in the 12 months before the claim. We are not liable
        for indirect or consequential losses such as lost profits. Nothing in these terms limits liability that cannot be
        limited by law.
      </p>

      <h2>11. Ending the agreement</h2>
      <p>
        You can stop using FieldMetrik and delete your account at any time. We may suspend or close an account that
        seriously or repeatedly breaks these terms, after warning you where reasonable.
      </p>

      <h2>12. Law</h2>
      <p>
        These terms are governed by the laws of Sri Lanka, and the courts of Sri Lanka have jurisdiction, without taking
        away any rights you have under the consumer law of the country where you live.
      </p>

      <h2>13. Changes to these terms</h2>
      <p>
        We may update these terms. If a change is significant we will email account owners at least 14 days before it
        applies. The date at the top shows the latest version.
      </p>

      <h2>14. Contact</h2>
      <p>
        {LEGAL_ENTITY}, Sri Lanka. Email <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>, or see our{' '}
        <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}

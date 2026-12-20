import type { Metadata } from 'next';
import Link from 'next/link';
import { Check, Gift, Minus } from 'lucide-react';
import { PublicHeader } from '@/components/PublicHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PlanFeatureList } from '@/components/PlanFeatureList';
import { PILOT, PLAN_ORDER, PLANS } from '@/lib/plans';

export const metadata: Metadata = {
  title: 'Pricing — FieldMetrik',
  description: 'FieldMetrik plans: Free for one site, Pro at 50 USD/month, Business at 120 USD/month. Yearly billing gets two months free.',
};

const FOUNDING_LABEL = process.env.NEXT_PUBLIC_FOUNDING_OFFER_LABEL;

type Cell = boolean | string;

const comparison: { label: string; free: Cell; pro: Cell; business: Cell }[] = [
  { label: 'Price, monthly', free: '0 USD', pro: '50 USD', business: '120 USD' },
  { label: 'Price, yearly', free: '0 USD', pro: '500 USD', business: '1,200 USD' },
  { label: 'Sites', free: '1', pro: 'Up to 5', business: 'Unlimited' },
  { label: 'Workers', free: 'Up to 10', pro: 'Up to 100', business: 'Unlimited' },
  { label: 'Daily attendance and hours', free: true, pro: true, business: true },
  { label: 'Keeps working if the internet drops', free: true, pro: true, business: true },
  { label: 'Wages, advances and payments', free: false, pro: true, business: true },
  { label: 'Payslips', free: false, pro: true, business: true },
  { label: 'Site expenses and materials', free: false, pro: true, business: true },
  { label: 'Reports by site and date range', free: false, pro: true, business: true },
  { label: 'Multiple supervisors', free: false, pro: false, business: true },
  { label: 'Data exports (CSV)', free: false, pro: false, business: true },
  { label: 'Support', free: 'Email', pro: 'Email and WhatsApp', business: 'Priority WhatsApp' },
  { label: 'Time limit', free: 'None', pro: 'None', business: 'None' },
];

function CellValue({ value }: { value: Cell }) {
  if (value === true) return <Check size={18} aria-label="Included" className="pricing-yes" />;
  if (value === false) return <Minus size={18} aria-label="Not included" className="pricing-no" />;
  return <>{value}</>;
}

export default function PricingPage() {
  return (
    <div className="auth-landing pricing-page">
      <PublicHeader />

      <main className="legal-shell pricing-shell">
        <header className="pricing-hero">
          <span className="page-kicker">Pricing</span>
          <h1>Simple plans for construction companies</h1>
          <p>
            Start free with one site. Upgrade when you need wages, expenses, reports or more sites.
            All prices are in US dollars. Pay monthly, or yearly and get two months free. Cancel any time.
          </p>
        </header>

        <section className="plan-grid" aria-label="Plans">
          {PLAN_ORDER.map((id) => {
            const plan = PLANS[id];
            return (
              <article key={id} className={`plan-card${id === 'pro' ? ' plan-card-suggested' : ''}`}>
                <div className="plan-card-head">
                  <h2>{plan.name}</h2>
                  {id === 'pro' && <span className="plan-badge plan-badge-accent">Most popular</span>}
                </div>
                <p className="plan-card-tagline">{plan.tagline}</p>
                <div className="plan-price">
                  <strong>{plan.priceMonthlyUsd}</strong>
                  <span>USD {id === 'free' ? 'forever' : '/ month'}</span>
                </div>
                <p className="plan-price-alt">
                  {id === 'free' ? 'No card needed, no time limit' : `or ${plan.priceYearlyUsd.toLocaleString('en-US')} USD / year`}
                </p>
                <PlanFeatureList plan={id} />
                <div className="plan-card-action">
                  <Link href="/signup" className={`btn ${id === 'pro' ? 'btn-primary' : 'btn-outline'} btn-block`}>
                    {id === 'free' ? 'Start free' : `Choose ${plan.name}`}
                  </Link>
                </div>
              </article>
            );
          })}
        </section>

        <section className="pricing-pilot" aria-labelledby="pilot-heading">
          <Gift size={26} aria-hidden="true" />
          <div>
            <h2 id="pilot-heading">Pilot programme: {PILOT.weeks} weeks of Pro, free</h2>
            <p>
              We are working closely with up to {PILOT.maxCompanies} construction companies. Pilot companies get every Pro
              feature free for {PILOT.weeks} weeks, with setup help over WhatsApp. When the pilot ends you choose Free, Pro
              or Business. If you don&apos;t choose, your account moves to Free. Your data is never deleted.
            </p>
            <p>
              <strong>Founding offer:</strong> pilot companies that move to Pro get{' '}
              {FOUNDING_LABEL ? `${FOUNDING_LABEL} for the first year` : 'a founding discount for the first year'}.
            </p>
            <Link href="/contact" className="btn btn-dark">Ask about the pilot</Link>
          </div>
        </section>

        <section aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="pricing-section-title">Compare plans</h2>
          <div className="table-container pricing-compare">
            <table>
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  {PLAN_ORDER.map((id) => <th key={id} scope="col">{PLANS[id].name}</th>)}
                </tr>
              </thead>
              <tbody>
                {comparison.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td><CellValue value={row.free} /></td>
                    <td><CellValue value={row.pro} /></td>
                    <td><CellValue value={row.business} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pricing-notes" aria-labelledby="billing-heading">
          <h2 id="billing-heading" className="pricing-section-title">Billing questions</h2>
          <dl>
            <dt>Who handles payment?</dt>
            <dd>
              Our order process is conducted by our online reseller Paddle.com. Paddle is the Merchant of Record for all
              our orders and handles payment, invoices, sales tax and refunds.
            </dd>
            <dt>What happens if I go over my plan or downgrade?</dt>
            <dd>
              Nothing is deleted. Sites and workers above your plan&apos;s limit, and features your plan doesn&apos;t include,
              become read-only until you upgrade or reduce them.
            </dd>
            <dt>What if a payment fails?</dt>
            <dd>
              Your account uses Free limits until the payment goes through. Update your card from Plan &amp; billing in the
              app and your plan comes straight back.
            </dd>
            <dt>Can I cancel?</dt>
            <dd>
              Yes, any time from Plan &amp; billing → Manage billing. You keep your plan until the end of the period you paid
              for, then move to Free. See our <Link href="/refund">refund policy</Link>.
            </dd>
          </dl>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

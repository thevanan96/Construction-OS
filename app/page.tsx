import Image from 'next/image';
import Link from 'next/link';
import { PublicHeader } from '@/components/PublicHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PlanFeatureList } from '@/components/PlanFeatureList';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { LandingFaq } from '@/components/LandingFaq';
import { TypedHeadline } from '@/components/TypedHeadline';
import { TrustMarquee } from '@/components/TrustMarquee';
import { Check, Lock, MessageCircle, X } from 'lucide-react';

const WHATSAPP_URL = 'https://wa.me/94756999010';

// Plan-dependent items name their plan, so nothing here promises more than Free includes.
const trustItems = [
  'Free plan: 1 site, 10 workers, attendance',
  'Works offline on site',
  'Workers don’t need smartphones',
  'Add to your phone’s home screen',
  'Wages, advances and payslips on Pro',
  'CSV exports on Business',
];

/** The day in order: each step shows the real app screen (captured with demo data only). */
const dailySteps = [
  {
    title: 'Mark the day',
    text: 'Tap present, half day or absent for each worker, or mark the whole gang present at once. Hours and site are saved with each day.',
    image: '/landing/app-attendance.jpg',
    alt: 'FieldMetrik Attendance screen on a phone: Quick Mark with 5 of 8 workers marked (demo data)',
    plan: null,
  },
  {
    title: 'See who you owe',
    text: 'Each worker’s earned, paid and balance due updates as you mark attendance and record salary or advances. Biggest balances come first.',
    image: '/landing/app-balances.jpg',
    alt: 'FieldMetrik Payments screen on a phone: a worker with Rs. 35,000 balance due, Rs. 45,000 earned and Rs. 10,000 paid (demo data)',
    plan: 'On Pro',
  },
  {
    title: 'Pay and hand over a payslip',
    text: 'Record the payment, then print or download a PDF payslip with the days, hours and totals to show the worker.',
    image: '/landing/app-payslip.jpg',
    alt: 'FieldMetrik payslip on a phone: 110.5 hours, Rs. 63,000 earned, Rs. 30,000 paid, Rs. 33,000 balance due (demo data)',
    plan: 'On Pro',
  },
];

const siteFacts = [
  { title: 'Works with weak signal', text: 'Attendance and payments are saved on the phone and sync when the connection comes back.' },
  { title: 'One phone for the site', text: 'The owner or supervisor marks everyone. Workers don’t need an app, a login or a smartphone.' },
  { title: 'Made for daily wages', text: 'Half-days, overtime from hours, rate increases and split days across sites.' },
];

const paperVsApp = [
  {
    paper: 'Attendance book can get wet, torn or lost',
    app: 'Attendance saved safely and backed up online',
  },
  {
    paper: 'Adding up days, half-days and OT by hand every week',
    app: 'Earnings calculated automatically from attendance',
  },
  {
    paper: 'Advances written on loose paper or remembered',
    app: 'Every salary and advance payment recorded against the worker',
  },
  {
    paper: 'Arguments about how many days were worked',
    app: 'Clear payslip with days, hours and payments to show the worker',
  },
];

const faqItems = [
  {
    question: 'Who is FieldMetrik for?',
    answer: 'Building contractors, baas and site supervisors in Sri Lanka who pay workers a daily wage and want to stop adding up attendance books and advances by hand.',
  },
  {
    question: 'How much does it cost?',
    answer: `Free has no time limit and covers one site, up to 10 workers and attendance. Pro will be USD ${PLANS.pro.priceMonthlyUsd} a month for up to 5 sites and 100 workers, with wages, payments, payslips, expenses and reports. Business will be USD ${PLANS.business.priceMonthlyUsd} a month with unlimited sites and workers and CSV exports. These are launch prices: paid plans aren't on sale yet, so nobody is charged today. Ask us on WhatsApp about our free 4-week pilot.`,
  },
  {
    question: 'Do my workers need smartphones?',
    answer: 'No. The owner or supervisor marks attendance for the whole gang from one phone. Workers don’t need an app or a login.',
  },
  {
    question: 'Does it work when the site has no signal?',
    answer: 'Yes. Attendance and payments you record without a connection are saved on the phone and sync automatically when the signal comes back.',
  },
  {
    question: 'Do I need to install anything?',
    answer: 'No. FieldMetrik runs in the browser on any phone or computer. On your phone you can also add it to your home screen so it opens like an app.',
  },
  {
    question: 'How are overtime and half-days calculated?',
    answer: 'You enter each worker’s daily rate. Half-days pay half the daily rate, and when you record start and end times, overtime hours are added to that day’s earnings automatically.',
  },
  {
    question: 'Can I get my data out?',
    answer: 'Payslips download as PDF on Pro and Business. Exporting reports, payroll and expenses to CSV (opens in Excel) is on Business. If you change plans, your records are kept and stay visible.',
  },
  {
    question: 'Is our data kept private?',
    answer: 'Yes. Only your account can see or change your workers, attendance and payments. We don’t sell your data or use it for advertising, and you can delete records or your whole account from Settings.',
  },
  {
    question: 'Which languages are supported?',
    answer: 'FieldMetrik is currently in English. If you need Sinhala or Tamil, message us on WhatsApp — it helps us decide what to build next.',
  },
  {
    question: 'How do we get started?',
    answer: 'Create a free workspace, add your workers with their daily rates, and start marking attendance the same day. Message us on WhatsApp if you want help setting up.',
  },
];

export default function LandingPage() {
  return (
    <div className="auth-landing marketing-home">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="landing-main">
        <section id="top" className="marketing-hero landing-hero">
          <div className="marketing-copy">
            <TypedHeadline lead="Mark Every Worker." typed="Pay Every Rupee Right." />
            <p>
              The daily attendance &amp; salary book for Sri Lankan construction sites. Mark your gang in
              seconds and always know what you owe each worker. Runs in the browser on any phone or
              computer, with nothing to install.
            </p>
            <div className="hero-actions">
              <Link href="/signup" className="btn btn-primary btn-large">Start free</Link>
              <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="btn btn-outline btn-large">
                <MessageCircle size={18} aria-hidden="true" />
                Chat on WhatsApp
              </a>
            </div>
          </div>
          <BrowserShot
            src="/landing/app-dashboard.jpg"
            alt="FieldMetrik dashboard in a web browser: 63% of workers marked today, Rs. 157,000 owed to 8 workers, and who needs paying first (demo data)"
          />
        </section>

        <section className="trust-band" aria-label="What you get with FieldMetrik">
          <TrustMarquee items={trustItems} />
        </section>

        <section id="product" className="marketing-section landing-steps" aria-labelledby="steps-heading">
          <div className="marketing-section-header">
            <h2 id="steps-heading">Your Saturday book, done for you.</h2>
            <p>The same three jobs you do with the attendance book, on the phone you already carry.</p>
          </div>
          <ol className="landing-step-list">
            {dailySteps.map((step, index) => (
              <li key={step.title} className="landing-step">
                <PhoneShot src={step.image} alt={step.alt} className="landing-step-phone" sizes="(max-width: 860px) 132px, 236px" />
                <div className="landing-step-copy">
                  <span className="landing-step-number" aria-hidden="true">{index + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                  {step.plan && <p className="landing-step-plan">{step.plan}</p>}
                </div>
              </li>
            ))}
          </ol>
          <ul className="landing-facts">
            {siteFacts.map((fact) => (
              <li key={fact.title}>
                <strong>{fact.title}</strong>
                <span>{fact.text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="marketing-section paper-vs-app" aria-labelledby="paper-heading">
          <div className="marketing-section-header">
            <h2 id="paper-heading">Stop adding up the attendance book every Saturday.</h2>
          </div>
          <div className="paper-vs-app-grid">
            <div className="paper-vs-app-column before">
              <h3>Paper book &amp; calculator</h3>
              <ul>
                {paperVsApp.map((row) => (
                  <li key={row.paper}>
                    <X size={16} aria-hidden="true" />
                    <span>{row.paper}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="paper-vs-app-column after">
              <h3>With FieldMetrik</h3>
              <ul>
                {paperVsApp.map((row) => (
                  <li key={row.app}>
                    <Check size={16} aria-hidden="true" />
                    <span>{row.app}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="pricing" className="marketing-section pricing-panel" aria-labelledby="pricing-heading">
          <div className="marketing-section-header">
            <h2 id="pricing-heading">Start free. Upgrade when your sites grow.</h2>
            <p>Free has no time limit for one site and attendance. Pro and Business add wages, expenses, reports and more sites. Paid plans aren&apos;t on sale yet: these are their launch prices, and nobody is charged today. Ask us on WhatsApp about our free 4-week pilot.</p>
          </div>
          <div className="plan-grid plan-grid-landing">
            {PLAN_ORDER.map((id) => (
              <div key={id} className={`pricing-card plan-card${id === 'pro' ? ' plan-card-suggested' : ''}`}>
                <h3 className="pricing-card-heading">{PLANS[id].name}</h3>
                {id === 'free' ? (
                  <div className="pricing-amount">
                    <strong>USD 0</strong>
                    <span>/ month</span>
                  </div>
                ) : (
                  <div className="pricing-amount">
                    <span className="pricing-launch-label">Launch price</span>
                    <strong>USD {PLANS[id].priceMonthlyUsd}</strong>
                    <span>/ month</span>
                  </div>
                )}
                <PlanFeatureList plan={id} />
                {id === 'free' ? (
                  <Link href="/signup" className="btn btn-outline btn-large btn-block">Start free</Link>
                ) : (
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Ask about ${PLANS[id].name} on WhatsApp`}
                    className={`btn ${id === 'pro' ? 'btn-primary' : 'btn-outline'} btn-large btn-block`}
                  >
                    <MessageCircle size={18} aria-hidden="true" />
                    Ask on WhatsApp
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="marketing-section landing-faq-section" aria-labelledby="faq-heading">
          <div className="marketing-section-header">
            <h2 id="faq-heading">Questions contractors ask before switching from the book.</h2>
            <p>
              Something else? <a href={WHATSAPP_URL} target="_blank" rel="noreferrer">Ask us on WhatsApp</a>.
            </p>
          </div>
          <LandingFaq items={faqItems} />
        </section>

        <section className="landing-closing" aria-labelledby="closing-heading">
          <h2 id="closing-heading">Put the attendance book away.</h2>
          <p>Start with one site and up to 10 workers for free. Want to ask something first? Message us on WhatsApp.</p>
          <div className="hero-actions">
            <Link href="/signup" className="btn btn-primary btn-large">Start free</Link>
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="btn btn-on-dark btn-large">
              <MessageCircle size={18} aria-hidden="true" />
              Chat on WhatsApp
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** The web app on a computer (demo data): a browser window with an empty, locked address bar. */
function BrowserShot({ src, alt }: { src: string; alt: string }) {
  return (
    <figure className="browser-shot landing-hero-browser">
      <div className="browser-frame">
        <div className="browser-bar" aria-hidden="true">
          <span className="browser-dots"><i /><i /><i /></span>
          <span className="browser-address"><Lock size={12} /></span>
        </div>
        <Image src={src} alt={alt} width={1440} height={900} priority sizes="(max-width: 1100px) 94vw, 1040px" />
      </div>
      <figcaption>Demo data</figcaption>
    </figure>
  );
}

/** The same web app in a phone's browser (demo data), so it never reads as an app-store app. */
function PhoneShot({ src, alt, sizes, priority = false, className = '' }: {
  src: string;
  alt: string;
  /** Rendered width, so phones download a sharp but small image. */
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <figure className={`phone-shot ${className}`}>
      <div className="phone-frame">
        <div className="phone-browser-bar" aria-hidden="true">
          <span className="browser-address"><Lock size={10} /></span>
        </div>
        <Image
          src={src}
          alt={alt}
          width={780}
          height={1688}
          priority={priority}
          sizes={sizes}
        />
      </div>
      <figcaption>Demo data</figcaption>
    </figure>
  );
}

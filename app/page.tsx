import Image from 'next/image';
import Link from 'next/link';
import { PublicHeader } from '@/components/PublicHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PlanFeatureList } from '@/components/PlanFeatureList';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { LandingFaq } from '@/components/LandingFaq';
import { TypedHeadline } from '@/components/TypedHeadline';
import {
  BadgeCheck,
  CalendarCheck,
  Check,
  ClipboardList,
  ExternalLink,
  HardHat,
  Linkedin,
  Mail,
  MessageCircle,
  Phone,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';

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

const productCards = [
  {
    icon: Users,
    title: 'Crew directory',
    text: 'Each worker’s roles and daily rates — a mason who also works as a helper gets the right rate for each day.',
  },
  {
    icon: CalendarCheck,
    title: 'Fast attendance',
    text: 'Mark the whole gang present, absent or half-day in seconds, with hours and site for each day.',
  },
  {
    icon: Wallet,
    title: 'Payment clarity',
    text: 'Earned, paid and balance for every worker — overtime and advances included, no calculator needed.',
  },
];

const workflowSteps = [
  'Set up crews, roles, rates, and active sites',
  'Mark daily attendance from the Quick Mark workflow',
  'Review balances and record salary or advance payments',
  'Use reports to understand site labor cost',
];

const benefits = [
  {
    icon: Wallet,
    title: 'Always know who you owe',
    text: 'Every worker’s balance updates as you mark attendance and record salary or advance payments.',
  },
  {
    icon: HardHat,
    title: 'Made for daily wages',
    text: 'Daily rates, half-days, overtime from hours, rate increases and split days across sites.',
  },
  {
    icon: WifiOff,
    title: 'Works with weak signal',
    text: 'Attendance and payments are saved on the phone and sync when the connection comes back.',
  },
  {
    icon: Users,
    title: 'One phone for the site',
    text: 'The owner or supervisor marks everyone. Workers don’t need an app, a login or a smartphone.',
  },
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
      <PublicHeader />

      <main className="marketing-hero">
        <section className="marketing-copy">
          <div className="hero-badge">
            <ClipboardList size={16} />
            Built for Sri Lankan contractors
          </div>
          <TypedHeadline lead="Mark Every Worker." typed="Pay Every Rupee Right." />
          <p>
            FieldMetrik is the daily attendance &amp; salary book for Sri Lankan construction sites.
            Mark your whole gang in seconds and always know what every worker has earned,
            what you&apos;ve paid and what you still owe — overtime and advances included.
          </p>
          <div className="hero-actions">
            <Link href="/signup" className="btn btn-primary btn-large">Start free</Link>
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="btn btn-outline btn-large">
              <MessageCircle size={18} />
              Chat on WhatsApp
            </a>
          </div>
        </section>

        <section className="site-hero-visual" aria-label="Construction site operations preview">
          <Image
            src="/fieldmetrik-hero-site.png"
            alt="Construction site supervisors reviewing FieldMetrik operations on a tablet"
            width={1729}
            height={910}
            priority
          />
          <div className="site-hero-overlay">
            <div className="preview-topline">
              <span>Today&apos;s site pulse</span>
              <strong>Preview</strong>
            </div>
            <div className="preview-metrics">
              <div>
                <span>Active crew</span>
                <strong>48</strong>
              </div>
              <div>
                <span>Attendance</span>
                <strong>91%</strong>
              </div>
              <div>
                <span>Open balance</span>
                <strong>Rs. 186k</strong>
              </div>
            </div>
            <p className="preview-sample-note">Sample data for illustration</p>
          </div>
        </section>
      </main>

      <section className="trust-band" aria-label="What you get with FieldMetrik">
        <div className="trust-marquee">
          <ul className="trust-track">
            {[0, 1].map((copy) =>
              trustItems.map((item) => (
                <li key={`${copy}-${item}`} className="trust-chip" aria-hidden={copy === 1 ? true : undefined}>
                  <span className="trust-chip-icon">
                    <Check size={13} strokeWidth={3} />
                  </span>
                  {item}
                </li>
              )),
            )}
          </ul>
        </div>
      </section>

      <section id="product" className="marketing-section">
        <div className="marketing-section-header">
          <span>Product</span>
          <h2>Everything you used to write in the attendance book — and the maths done for you.</h2>
        </div>
        <div className="marketing-card-grid">
          {productCards.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title}>
                <Icon size={24} />
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            );
          })}
        </div>
        <div className="construction-image-grid">
          <figure>
            <Image
              src="/fieldmetrik-workflow-site.png"
              alt="Construction crew checking in at a site entrance with tablet attendance"
              width={1754}
              height={896}
            />
            <figcaption>Morning attendance with site-ready controls.</figcaption>
          </figure>
          <figure>
            <Image
              src="/fieldmetrik-crew-panel.png"
              alt="Construction managers reviewing site records and payment visibility"
              width={1536}
              height={1024}
            />
            <figcaption>Workforce, reports, and payment visibility in one review flow.</figcaption>
          </figure>
        </div>
      </section>

      <section className="marketing-section benefits-strip">
        <div className="marketing-section-header">
          <span>Why FieldMetrik</span>
          <h2>Built for how Sri Lankan sites actually pay workers.</h2>
        </div>
        <div className="benefits-grid">
          {benefits.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="benefit-card">
                <div className="benefit-icon">
                  <Icon size={22} />
                </div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="marketing-section paper-vs-app">
        <div className="marketing-section-header">
          <span>Paper book vs FieldMetrik</span>
          <h2>Stop adding up the attendance book every Saturday.</h2>
        </div>
        <div className="paper-vs-app-grid">
          <div className="paper-vs-app-column before">
            <h3>Paper book &amp; calculator</h3>
            <ul>
              {paperVsApp.map((row) => (
                <li key={row.paper}>
                  <X size={16} />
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
                  <Check size={16} />
                  <span>{row.app}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="workflow" className="marketing-section marketing-split">
        <div className="marketing-section-header">
          <span>Workflow</span>
          <h2>From morning site check-in to payment review.</h2>
        </div>
        <div className="workflow-visual-stack">
          <Image
            src="/fieldmetrik-workflow-site.png"
            alt="Site supervisor recording crew attendance at a construction gate"
            width={1754}
            height={896}
          />
          <div className="workflow-list">
            {workflowSteps.map((step, index) => (
              <div key={step}>
                <strong>{String(index + 1).padStart(2, '0')}</strong>
                <span>{step}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="marketing-section pricing-panel">
        <div className="marketing-section-header">
          <span>Pricing</span>
          <h2>Start free. Upgrade when your sites grow.</h2>
          <p>Free has no time limit for one site and attendance. Pro and Business add wages, expenses, reports and more sites. Paid plans aren&apos;t on sale yet: these are their launch prices, and nobody is charged today. Ask us on WhatsApp about our free 4-week pilot.</p>
          <div className="pricing-secondary-actions">
            <Link href="/pricing" className="btn btn-dark btn-large">Compare plans</Link>
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="btn btn-outline btn-large">
              <MessageCircle size={18} />
              Help with setup
            </a>
          </div>
        </div>
        <div className="plan-grid plan-grid-landing">
          {PLAN_ORDER.map((id) => (
            <div key={id} className={`pricing-card plan-card${id === 'pro' ? ' plan-card-suggested' : ''}`}>
              <div className="pricing-card-heading">
                <BadgeCheck size={22} />
                <span>{PLANS[id].name}</span>
              </div>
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

      <section className="marketing-section landing-faq-section">
        <div className="marketing-section-header">
          <span>FAQ</span>
          <h2>Questions contractors ask before switching from the book.</h2>
        </div>
        <LandingFaq items={faqItems} />
      </section>

      <section id="about" className="marketing-section about-strip">
        <div className="landing-about-product">
          <div className="about-product-heading">
            <Image src="/fieldmetrik-mark.png" alt="" width={300} height={300} />
            <div>
              <h2>FieldMetrik</h2>
              <p>A JTK LABS product</p>
            </div>
          </div>
          <p>
            FieldMetrik is built for practical construction workforce management,
            daily attendance, site records, reports, and payment clarity.
          </p>
          <div className="about-actions">
            <a href="https://jtklabs.net" target="_blank" rel="noreferrer" className="btn btn-outline btn-large">
              Visit JTK LABS
            </a>
            <Link href="/contact" className="btn btn-dark btn-large">
              Contact
            </Link>
          </div>
        </div>

        <aside className="connect-card landing-connect-card">
          <h2>Connect with us</h2>
          <div className="connect-list">
            <a href="https://www.linkedin.com/company/jtk-labs" target="_blank" rel="noreferrer" className="connect-item">
              <span className="connect-icon info">
                <Linkedin size={22} />
              </span>
              <span>
                <small>LinkedIn</small>
                <strong>JTK LABS</strong>
              </span>
              <ExternalLink size={16} />
            </a>
            <a href="mailto:info@jtklabs.net" className="connect-item">
              <span className="connect-icon warning">
                <Mail size={22} />
              </span>
              <span>
                <small>Email</small>
                <strong>info@jtklabs.net</strong>
              </span>
            </a>
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="connect-item">
              <span className="connect-icon success">
                <Phone size={22} />
              </span>
              <span>
                <small>WhatsApp support</small>
                <strong>+94 75 699 9010</strong>
              </span>
            </a>
          </div>
        </aside>
      </section>

      <SiteFooter />
    </div>
  );
}

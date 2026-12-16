'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Check, CreditCard, ExternalLink, Gift, Lock, Sparkles } from 'lucide-react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { toast, confirmDialog } from '@/lib/feedback';
import { loadPaddle, setPaddleEventHandler } from '@/lib/paddleClient';
import {
    daysUntil, LIMIT_LABELS, PLAN_ORDER, PLANS, planRank,
    type BillingInterval, type LimitKind, type PlanId,
} from '@/lib/plans';
import { PlanFeatureList } from '@/components/PlanFeatureList';

const FOUNDING_LABEL = process.env.NEXT_PUBLIC_FOUNDING_OFFER_LABEL;

async function callBillingApi<T>(path: string, body?: unknown): Promise<T> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Please sign in again.');
    const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(body ?? {}),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
    return json as T;
}

function formatDate(value: string | null) {
    if (!value) return '';
    return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function UsageRow({ label, used, limit }: { label: string; used: number; limit: number | null }) {
    const over = limit !== null && used > limit;
    const percent = limit === null ? 0 : Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
    return (
        <div className="plan-usage-row">
            <div className="plan-usage-label">
                <span>{label}</span>
                <strong className={over ? 'plan-usage-over' : undefined}>
                    {used} / {limit === null ? 'Unlimited' : limit}
                </strong>
            </div>
            {limit !== null && (
                <div className="plan-usage-bar" aria-hidden="true">
                    <span style={{ width: `${percent}%` }} className={over ? 'plan-usage-over' : undefined} />
                </div>
            )}
            {over && <p className="plan-usage-note">Above your plan. The extra {label.toLowerCase()} are read-only until you upgrade or reduce them.</p>}
        </div>
    );
}

function UpgradeContent() {
    const { entitlements, refreshEntitlements } = useApp();
    const searchParams = useSearchParams();
    const reason = searchParams.get('reason') as LimitKind | null;
    const suggested = searchParams.get('plan') as PlanId | null;

    const [interval, setBillingInterval] = useState<BillingInterval>(entitlements.interval ?? 'month');
    const [busy, setBusy] = useState<string | null>(null);
    const [waitingForPlan, setWaitingForPlan] = useState(false);
    const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const plan = entitlements.plan;
    const def = PLANS[plan];
    const hasSubscription = entitlements.hasSubscription;

    // After checkout or a plan change, wait for the webhook to update the company's plan.
    const waitForPlanChange = (previousPlan: PlanId, previousInterval: BillingInterval | null) => {
        setWaitingForPlan(true);
        let attempts = 0;
        const tick = async () => {
            attempts += 1;
            const next = await refreshEntitlements();
            const changed = next.plan !== previousPlan || next.interval !== previousInterval || next.hasSubscription;
            if ((changed && next.source === 'paid') || attempts >= 20) {
                setWaitingForPlan(false);
                if (changed && next.source === 'paid') toast.success(`You're on ${PLANS[next.plan].name}`, { description: 'Thanks! Your new plan is active.' });
                else toast.info('Payment received', { description: 'Your plan will update in a minute. Refresh the page if it does not.' });
                return;
            }
            pollRef.current = setTimeout(tick, 2000);
        };
        tick();
    };

    useEffect(() => {
        setPaddleEventHandler(event => {
            if (event.name === 'checkout.completed') {
                waitForPlanChange(entitlements.plan, entitlements.interval);
            }
        });
        return () => {
            setPaddleEventHandler(null);
            if (pollRef.current) clearTimeout(pollRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entitlements.plan, entitlements.interval]);

    const startCheckout = async (target: PlanId) => {
        setBusy(target);
        try {
            const [{ transactionId }, paddle] = await Promise.all([
                callBillingApi<{ transactionId: string }>('/api/billing/checkout', { plan: target, interval }),
                loadPaddle(),
            ]);
            paddle.Checkout.open({ transactionId, settings: { displayMode: 'overlay', theme: 'light' } });
        } catch (err) {
            toast.error("Couldn't open checkout", { description: err instanceof Error ? err.message : undefined });
        } finally {
            setBusy(null);
        }
    };

    const changePlan = async (target: PlanId) => {
        const targetDef = PLANS[target];
        const price = interval === 'year' ? `${targetDef.priceYearlyUsd} USD/year` : `${targetDef.priceMonthlyUsd} USD/month`;
        const ok = await confirmDialog({
            title: `Switch to ${targetDef.name} (${interval === 'year' ? 'yearly' : 'monthly'})?`,
            message: `Your subscription changes to ${price} now. Paddle charges or credits the difference for the rest of this billing period.`,
            confirmLabel: 'Switch plan',
        });
        if (!ok) return;

        setBusy(target);
        try {
            await callBillingApi('/api/billing/change-plan', { plan: target, interval });
            waitForPlanChange(entitlements.paidPlan, entitlements.interval);
        } catch (err) {
            toast.error("Couldn't change plan", { description: err instanceof Error ? err.message : undefined });
        } finally {
            setBusy(null);
        }
    };

    const openPortal = async () => {
        setBusy('portal');
        try {
            const { url } = await callBillingApi<{ url: string }>('/api/billing/portal');
            window.location.href = url;
        } catch (err) {
            toast.error("Couldn't open billing", { description: err instanceof Error ? err.message : undefined });
            setBusy(null);
        }
    };

    const planStatusLine = () => {
        if (entitlements.source === 'pilot') {
            const days = daysUntil(entitlements.pilotEndsAt);
            return `Pilot: all Pro features free until ${formatDate(entitlements.pilotEndsAt)} (${days} day${days === 1 ? '' : 's'} left). If you don't choose a plan, you move to Free. Your data is kept either way.`;
        }
        if (entitlements.source === 'complimentary') return 'Complimentary plan from the FieldMetrik team.';
        if (entitlements.source === 'paid') {
            const cadence = entitlements.interval === 'year' ? 'Yearly' : 'Monthly';
            if (entitlements.cancelAtPeriodEnd) return `${cadence} subscription, cancelled. Ends on ${formatDate(entitlements.currentPeriodEnd)}, then you move to Free.`;
            return `${cadence} subscription. Renews on ${formatDate(entitlements.currentPeriodEnd)}.`;
        }
        if (entitlements.status === 'past_due') return 'Your last payment failed, so the account is on Free limits for now. Update your card in Manage billing to restore your plan.';
        return 'Free forever: 1 site, up to 10 workers, attendance.';
    };

    const buttonFor = (target: PlanId) => {
        const targetDef = PLANS[target];
        const isCurrentPaid = hasSubscription && entitlements.paidPlan === target && entitlements.interval === interval;

        if (target === 'free') {
            if (plan === 'free') return <button type="button" className="btn btn-outline btn-block" disabled>Current plan</button>;
            if (hasSubscription) {
                return (
                    <button type="button" className="btn btn-outline btn-block" onClick={openPortal} disabled={busy !== null}>
                        Cancel in billing portal
                    </button>
                );
            }
            return <p className="plan-card-note">You move to Free automatically when your {entitlements.source === 'pilot' ? 'pilot' : 'plan'} ends.</p>;
        }

        if (isCurrentPaid) return <button type="button" className="btn btn-outline btn-block" disabled>Current plan</button>;

        if (hasSubscription) {
            const label = planRank(target) > planRank(entitlements.paidPlan) ? `Upgrade to ${targetDef.name}`
                : planRank(target) < planRank(entitlements.paidPlan) ? `Switch to ${targetDef.name}`
                    : `Switch to ${interval === 'year' ? 'yearly' : 'monthly'}`;
            return (
                <button type="button" className="btn btn-primary btn-block" onClick={() => changePlan(target)} disabled={busy !== null || waitingForPlan}>
                    {busy === target ? 'Updating…' : label}
                </button>
            );
        }

        return (
            <button type="button" className="btn btn-primary btn-block" onClick={() => startCheckout(target)} disabled={busy !== null || waitingForPlan}>
                {busy === target ? 'Opening checkout…' : `Upgrade to ${targetDef.name}`}
            </button>
        );
    };

    return (
        <div className="shell upgrade-page">
            <header className="page-header">
                <div>
                    <div className="page-kicker">Plan &amp; billing</div>
                    <h1 className="page-title">Choose your plan</h1>
                    <p className="page-subtitle">Prices in USD. Payments are handled by Paddle, our reseller and merchant of record.</p>
                </div>
                {entitlements.hasPaddleCustomer && (
                    <button type="button" className="btn btn-outline" onClick={openPortal} disabled={busy !== null}>
                        <CreditCard size={18} />
                        {busy === 'portal' ? 'Opening…' : 'Manage billing'}
                        <ExternalLink size={14} />
                    </button>
                )}
            </header>

            {reason && LIMIT_LABELS[reason] && (
                <div className="plan-alert plan-alert-warning" role="status">
                    <Lock size={18} aria-hidden="true" />
                    <span>
                        <strong>{LIMIT_LABELS[reason]} reached on the {def.name} plan.</strong>{' '}
                        {suggested && suggested !== 'free' ? `${PLANS[suggested].name} includes it.` : ''} Nothing has been deleted.
                    </span>
                </div>
            )}

            {entitlements.status === 'past_due' && (
                <div className="plan-alert plan-alert-danger" role="alert">
                    <AlertTriangle size={18} aria-hidden="true" />
                    <span>Your last payment didn&apos;t go through. Update your card in <button type="button" className="plan-link-button" onClick={openPortal}>Manage billing</button> to restore your plan.</span>
                </div>
            )}

            {waitingForPlan && (
                <div className="plan-alert" role="status">
                    <Sparkles size={18} aria-hidden="true" />
                    <span>Confirming your payment with Paddle…</span>
                </div>
            )}

            <section className="panel plan-current">
                <div>
                    <div className="page-kicker">Current plan</div>
                    <h2 className="plan-current-name">{def.name}</h2>
                    <p className="page-subtitle">{planStatusLine()}</p>
                </div>
                <div className="plan-usage">
                    <UsageRow label="Open sites" used={entitlements.openSites} limit={def.maxSites} />
                    <UsageRow label="Active workers" used={entitlements.activeWorkers} limit={def.maxWorkers} />
                </div>
            </section>

            {entitlements.isPilot && (
                <div className="plan-alert plan-alert-offer">
                    <Gift size={18} aria-hidden="true" />
                    <span>
                        <strong>Founding offer for pilot companies:</strong>{' '}
                        {FOUNDING_LABEL ? `${FOUNDING_LABEL} on Pro for your first year` : 'a discount on Pro for your first year'}, applied automatically when you upgrade to Pro.
                    </span>
                </div>
            )}

            <div className="plan-interval-toggle" role="radiogroup" aria-label="Billing period">
                {(['month', 'year'] as BillingInterval[]).map(option => (
                    <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={interval === option}
                        className={interval === option ? 'active' : undefined}
                        onClick={() => setBillingInterval(option)}
                    >
                        {option === 'month' ? 'Monthly' : 'Yearly'}
                        {option === 'year' && <small>2 months free</small>}
                    </button>
                ))}
            </div>

            <div className="plan-grid">
                {PLAN_ORDER.map(id => {
                    const card = PLANS[id];
                    const price = interval === 'year' ? card.priceYearlyUsd : card.priceMonthlyUsd;
                    const isCurrent = plan === id;
                    const isSuggested = suggested === id && !isCurrent;
                    return (
                        <article key={id} className={`plan-card${isCurrent ? ' plan-card-current' : ''}${isSuggested ? ' plan-card-suggested' : ''}`}>
                            <div className="plan-card-head">
                                <h3>{card.name}</h3>
                                {isCurrent && <span className="plan-badge">Current</span>}
                                {isSuggested && <span className="plan-badge plan-badge-accent">Recommended</span>}
                            </div>
                            <p className="plan-card-tagline">{card.tagline}</p>
                            <div className="plan-price">
                                <strong>{price === 0 ? '0' : price.toLocaleString()}</strong>
                                <span>USD {id === 'free' ? 'forever' : interval === 'year' ? '/ year' : '/ month'}</span>
                            </div>
                            <PlanFeatureList plan={id} />
                            <div className="plan-card-action">{buttonFor(id)}</div>
                        </article>
                    );
                })}
            </div>

            <p className="plan-footnote">
                <Check size={14} aria-hidden="true" /> Downgrading or a failed payment never deletes data: anything above the plan becomes read-only.
                See <Link href="/pricing">full comparison</Link> and our <Link href="/refund">refund policy</Link>.
            </p>
        </div>
    );
}

export default function UpgradePage() {
    return (
        <Suspense fallback={null}>
            <UpgradeContent />
        </Suspense>
    );
}

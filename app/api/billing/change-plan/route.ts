import { NextResponse } from 'next/server';
import { loadBilling, paddleFetch, priceIdFor, requireUser } from '@/lib/paddle';
import type { BillingInterval, PlanId } from '@/lib/plans';

/**
 * Switches an existing subscription between Pro and Business (or monthly and yearly),
 * prorated immediately. The webhook (subscription.updated) then records the new plan.
 * Moving to Free is done by cancelling in the Paddle customer portal.
 */
export async function POST(request: Request) {
    const { user, admin, error } = await requireUser(request);
    if (!user) return NextResponse.json({ error }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const plan = body.plan as PlanId;
    const interval = body.interval as BillingInterval;

    if ((plan !== 'pro' && plan !== 'business') || (interval !== 'month' && interval !== 'year')) {
        return NextResponse.json({ error: 'Choose Pro or Business, monthly or yearly.' }, { status: 400 });
    }

    const priceId = priceIdFor(plan, interval);
    if (!priceId) return NextResponse.json({ error: 'This plan is not set up yet.' }, { status: 500 });

    try {
        const billing = await loadBilling(admin, user.id);
        if (!billing.paddle_subscription_id || !['active', 'trialing', 'past_due', 'paused'].includes(billing.status)) {
            return NextResponse.json({ error: 'There is no subscription to change.', code: 'no_subscription' }, { status: 409 });
        }

        await paddleFetch(`/subscriptions/${encodeURIComponent(billing.paddle_subscription_id)}`, {
            method: 'PATCH',
            body: {
                items: [{ price_id: priceId, quantity: 1 }],
                proration_billing_mode: 'prorated_immediately',
            },
        });

        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('Change plan error:', err);
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not change plan.' }, { status: 502 });
    }
}

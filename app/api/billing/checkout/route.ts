import { NextResponse } from 'next/server';
import { ensurePaddleCustomer, foundingDiscountId, loadBilling, paddleFetch, priceIdFor, requireUser } from '@/lib/paddle';
import type { BillingInterval, PlanId } from '@/lib/plans';

/**
 * Creates a Paddle transaction for the signed-in company and returns its id; the Upgrade
 * page opens it with Paddle.js overlay checkout. Doing this on the server means the company
 * id in custom_data and the founding discount can't be tampered with in the browser.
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
    if (!priceId) {
        return NextResponse.json({ error: 'This plan is not set up for checkout yet.' }, { status: 500 });
    }

    try {
        const billing = await loadBilling(admin, user.id);

        if (billing.paddle_subscription_id && ['active', 'trialing', 'past_due', 'paused'].includes(billing.status)) {
            return NextResponse.json(
                { error: 'You already have a subscription. Change your plan instead.', code: 'has_subscription' },
                { status: 409 }
            );
        }

        const customerId = await ensurePaddleCustomer(admin, billing, user.email!, user.user_metadata?.full_name);

        const discountId = plan === 'pro' && billing.pilot_started_at ? foundingDiscountId(interval) : undefined;

        const transaction = await paddleFetch<{ id: string }>('/transactions', {
            method: 'POST',
            body: {
                items: [{ price_id: priceId, quantity: 1 }],
                customer_id: customerId,
                custom_data: { company_id: user.id },
                collection_mode: 'automatic',
                ...(discountId ? { discount_id: discountId } : {}),
            },
        });

        return NextResponse.json({ transactionId: transaction.id, discountApplied: !!discountId });
    } catch (err) {
        console.error('Checkout error:', err);
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not start checkout.' }, { status: 502 });
    }
}

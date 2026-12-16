import { NextResponse } from 'next/server';
import { loadBilling, paddleFetch, requireUser } from '@/lib/paddle';

type PortalSession = {
    urls: {
        general: { overview: string };
        subscriptions?: { id: string; cancel_subscription: string; update_subscription_payment_method: string }[];
    };
};

/** Returns a one-time link to the Paddle customer portal (card, invoices, cancel). */
export async function POST(request: Request) {
    const { user, admin, error } = await requireUser(request);
    if (!user) return NextResponse.json({ error }, { status: 401 });

    try {
        const billing = await loadBilling(admin, user.id);
        if (!billing.paddle_customer_id) {
            return NextResponse.json({ error: 'No billing account yet. Choose a plan first.' }, { status: 404 });
        }

        const session = await paddleFetch<PortalSession>(
            `/customers/${encodeURIComponent(billing.paddle_customer_id)}/portal-sessions`,
            {
                method: 'POST',
                body: billing.paddle_subscription_id ? { subscription_ids: [billing.paddle_subscription_id] } : {},
            }
        );

        return NextResponse.json({ url: session.urls.general.overview });
    } catch (err) {
        console.error('Portal error:', err);
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not open billing portal.' }, { status: 502 });
    }
}

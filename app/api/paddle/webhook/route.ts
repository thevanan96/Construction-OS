import { NextResponse } from 'next/server';
import { adminSupabase, planFromPrice, verifyPaddleSignature } from '@/lib/paddle';

/**
 * Paddle Billing webhook. Subscribe the notification destination to:
 *   subscription.created, subscription.updated, subscription.canceled, subscription.past_due
 *   (subscription.activated / paused / resumed / trialing are handled the same way if enabled)
 *
 * Every subscription event carries the full subscription, so each one simply records its
 * current plan, status, customer, period end and scheduled cancellation on the company.
 * Data is never deleted here: a canceled or past_due subscription only changes the plan the
 * database enforces (see v12_billing.sql).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['active', 'trialing', 'past_due', 'paused', 'canceled']);

type SubscriptionPayload = {
    id: string;
    status: string;
    customer_id: string;
    custom_data?: { company_id?: string } | null;
    items?: { price?: { id?: string; custom_data?: Record<string, unknown> | null } }[];
    billing_cycle?: { interval?: string } | null;
    current_billing_period?: { ends_at?: string } | null;
    scheduled_change?: { action?: string } | null;
    canceled_at?: string | null;
};

type PaddleEvent = {
    event_id: string;
    event_type: string;
    occurred_at: string;
    data: SubscriptionPayload;
};

export async function POST(request: Request) {
    const secret = process.env.PADDLE_WEBHOOK_SECRET;
    if (!secret) {
        console.error('PADDLE_WEBHOOK_SECRET is not set');
        return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
    }

    // The signature covers the exact raw bytes, so read the body as text before parsing.
    const rawBody = await request.text();
    if (!verifyPaddleSignature(rawBody, request.headers.get('paddle-signature'), secret)) {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    let event: PaddleEvent;
    try {
        event = JSON.parse(rawBody);
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    if (!event.event_type?.startsWith('subscription.')) {
        return NextResponse.json({ ignored: event.event_type });
    }

    const sub = event.data;
    if (!sub?.id || !STATUSES.has(sub.status)) {
        return NextResponse.json({ ignored: 'unrecognised subscription payload' });
    }

    const admin = adminSupabase();

    // Which company is this for? custom_data first, then what we already know.
    let companyId: string | null = null;
    const fromCustomData = sub.custom_data?.company_id;
    if (fromCustomData && UUID.test(fromCustomData)) {
        const { data } = await admin.auth.admin.getUserById(fromCustomData);
        if (data?.user) companyId = data.user.id;
    }
    if (!companyId) {
        const { data } = await admin.from('company_billing').select('user_id').eq('paddle_subscription_id', sub.id).maybeSingle();
        companyId = data?.user_id ?? null;
    }
    if (!companyId && sub.customer_id) {
        const { data } = await admin.from('company_billing').select('user_id').eq('paddle_customer_id', sub.customer_id).maybeSingle();
        companyId = data?.user_id ?? null;
    }
    if (!companyId) {
        console.error('Paddle webhook: no company for subscription', sub.id, event.event_id);
        // 200 so Paddle stops retrying an event we can never match; it is logged above.
        return NextResponse.json({ ignored: 'unknown company' });
    }

    const { data: current, error: loadError } = await admin
        .from('company_billing')
        .select('paddle_subscription_id, status, paddle_event_at')
        .eq('user_id', companyId)
        .maybeSingle();
    if (loadError) {
        console.error('Paddle webhook load error:', loadError);
        return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }

    // Ignore events older than the last one applied to the same subscription (Paddle may
    // deliver out of order or retry).
    if (current?.paddle_subscription_id === sub.id && current.paddle_event_at
        && new Date(current.paddle_event_at) > new Date(event.occurred_at)) {
        return NextResponse.json({ ignored: 'stale event' });
    }

    // Don't let an old, ended subscription overwrite a different live one.
    if (current?.paddle_subscription_id && current.paddle_subscription_id !== sub.id
        && ['active', 'trialing', 'past_due', 'paused'].includes(current.status)
        && !['active', 'trialing'].includes(sub.status)) {
        return NextResponse.json({ ignored: 'event for a superseded subscription' });
    }

    const plan = planFromPrice(sub.items?.[0]?.price);
    if (!plan) {
        console.error('Paddle webhook: price does not map to a plan', sub.items?.[0]?.price?.id);
        return NextResponse.json({ error: 'Unknown price' }, { status: 500 });
    }

    const interval = sub.billing_cycle?.interval === 'year' ? 'year' : sub.billing_cycle?.interval === 'month' ? 'month' : null;

    const { error: upsertError } = await admin.from('company_billing').upsert({
        user_id: companyId,
        plan,
        status: sub.status,
        billing_interval: interval,
        paddle_customer_id: sub.customer_id,
        paddle_subscription_id: sub.id,
        current_period_end: sub.current_billing_period?.ends_at ?? null,
        cancel_at_period_end: sub.scheduled_change?.action === 'cancel',
        paddle_event_at: event.occurred_at,
        updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

    if (upsertError) {
        console.error('Paddle webhook upsert error:', upsertError);
        return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }

    return NextResponse.json({ received: true });
}

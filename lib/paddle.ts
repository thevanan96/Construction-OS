/**
 * Server-only Paddle Billing helpers. Never import this from a client component:
 * it reads the secret API key.
 *
 * Environment (see docs/billing.md):
 *   PADDLE_ENV                      'sandbox' (default) or 'production'
 *   PADDLE_API_KEY                  server API key for that environment
 *   PADDLE_WEBHOOK_SECRET           notification destination secret key
 *   NEXT_PUBLIC_PADDLE_PRICE_PRO_MONTHLY / _PRO_YEARLY / _BUSINESS_MONTHLY / _BUSINESS_YEARLY
 *   PADDLE_FOUNDING_DISCOUNT_ID_MONTHLY / _YEARLY   optional, pilot founding offer on Pro
 */
import { createHmac, timingSafeEqual } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BillingInterval, PlanId } from './plans';

export function paddleApiBase(): string {
    return process.env.PADDLE_ENV === 'production'
        ? 'https://api.paddle.com'
        : 'https://sandbox-api.paddle.com';
}

export class PaddleApiError extends Error {
    status: number;
    code?: string;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export async function paddleFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const apiKey = process.env.PADDLE_API_KEY;
    if (!apiKey) throw new PaddleApiError('PADDLE_API_KEY is not set.', 500);

    const response = await fetch(`${paddleApiBase()}${path}`, {
        method: init.method ?? 'GET',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: 'no-store',
    });

    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
        const detail = json?.error?.detail || json?.error?.code || response.statusText;
        throw new PaddleApiError(`Paddle API ${response.status}: ${detail}`, response.status, json?.error?.code);
    }
    return json.data as T;
}

/** Price IDs from the environment, keyed by plan and interval. */
export function priceTable(): Record<'pro' | 'business', Record<BillingInterval, string | undefined>> {
    return {
        pro: {
            month: process.env.NEXT_PUBLIC_PADDLE_PRICE_PRO_MONTHLY,
            year: process.env.NEXT_PUBLIC_PADDLE_PRICE_PRO_YEARLY,
        },
        business: {
            month: process.env.NEXT_PUBLIC_PADDLE_PRICE_BUSINESS_MONTHLY,
            year: process.env.NEXT_PUBLIC_PADDLE_PRICE_BUSINESS_YEARLY,
        },
    };
}

export function priceIdFor(plan: PlanId, interval: BillingInterval): string | undefined {
    if (plan === 'free') return undefined;
    return priceTable()[plan][interval];
}

/** Works out the plan from a Paddle price: env mapping first, then the price/product custom_data. */
export function planFromPrice(price: { id?: string; custom_data?: Record<string, unknown> | null; product?: { custom_data?: Record<string, unknown> | null } } | undefined): PlanId | null {
    if (!price) return null;
    const table = priceTable();
    for (const plan of ['pro', 'business'] as const) {
        if (price.id && (table[plan].month === price.id || table[plan].year === price.id)) return plan;
    }
    const tagged = price.custom_data?.plan ?? price.product?.custom_data?.plan;
    return tagged === 'pro' || tagged === 'business' ? tagged : null;
}

export function foundingDiscountId(interval: BillingInterval): string | undefined {
    return interval === 'year'
        ? process.env.PADDLE_FOUNDING_DISCOUNT_ID_YEARLY || undefined
        : process.env.PADDLE_FOUNDING_DISCOUNT_ID_MONTHLY || undefined;
}

/**
 * Verifies a Paddle-Signature header ("ts=...;h1=...") against the raw request body.
 * Rejects signatures older than `toleranceSeconds` to stop replays.
 */
export function verifyPaddleSignature(rawBody: string, header: string | null, secret: string, toleranceSeconds = 300): boolean {
    if (!header) return false;

    const parts = Object.fromEntries(
        header.split(';').map(part => {
            const index = part.indexOf('=');
            return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
        })
    );
    const ts = parts.ts;
    const signatures = header
        .split(';')
        .map(part => part.trim())
        .filter(part => part.startsWith('h1='))
        .map(part => part.slice(3));

    if (!ts || signatures.length === 0) return false;

    const timestamp = Number(ts);
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false;

    const expected = createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex');
    const expectedBuffer = Buffer.from(expected, 'hex');

    return signatures.some(signature => {
        const received = Buffer.from(signature, 'hex');
        return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer);
    });
}

export function adminSupabase(): SupabaseClient {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceRoleKey) throw new Error('Server is missing Supabase admin configuration.');
    return createClient(url, serviceRoleKey, { auth: { persistSession: false } });
}

/** Resolves the signed-in user from the request's "Authorization: Bearer <access token>". */
export async function requireUser(request: Request) {
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : null;
    if (!token) return { user: null, admin: null, error: 'Missing authorization token.' } as const;

    const admin = adminSupabase();
    const { data: { user }, error } = await admin.auth.getUser(token);
    if (error || !user) return { user: null, admin: null, error: error?.message || 'Invalid authorization token.' } as const;
    return { user, admin, error: null } as const;
}

export type BillingRow = {
    user_id: string;
    plan: PlanId;
    status: string;
    billing_interval: BillingInterval | null;
    paddle_customer_id: string | null;
    paddle_subscription_id: string | null;
    pilot_started_at: string | null;
    pilot_ends_at: string | null;
};

export async function loadBilling(admin: SupabaseClient, userId: string): Promise<BillingRow> {
    const { data, error } = await admin.from('company_billing').select('*').eq('user_id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data as BillingRow;

    const { data: inserted, error: insertError } = await admin
        .from('company_billing')
        .upsert({ user_id: userId }, { onConflict: 'user_id' })
        .select('*')
        .single();
    if (insertError) throw new Error(insertError.message);
    return inserted as BillingRow;
}

/** Finds the company's Paddle customer, or creates one, and remembers its id. */
export async function ensurePaddleCustomer(admin: SupabaseClient, billing: BillingRow, email: string, name?: string): Promise<string> {
    if (billing.paddle_customer_id) return billing.paddle_customer_id;

    const existing = await paddleFetch<{ id: string }[]>(`/customers?email=${encodeURIComponent(email)}`);
    const customerId = existing[0]?.id
        ?? (await paddleFetch<{ id: string }>('/customers', {
            method: 'POST',
            body: { email, ...(name ? { name } : {}) },
        })).id;

    await admin
        .from('company_billing')
        .update({ paddle_customer_id: customerId, updated_at: new Date().toISOString() })
        .eq('user_id', billing.user_id);

    return customerId;
}

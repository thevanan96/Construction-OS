/**
 * Subscription plans: the single source of truth for limits, features and list prices.
 *
 * The database enforces the same numbers (see v12_billing.sql → public.plan_limit and
 * public.plan_has_feature). If you change a limit here, change it there too.
 */

export type PlanId = 'free' | 'pro' | 'business';
export type BillingInterval = 'month' | 'year';

/** Features that can be switched on or off per plan. */
export type PlanFeature =
    | 'attendance'
    | 'wages'        // salary, advances, bonuses, payslips
    | 'expenses'     // site expenses and materials
    | 'reports'
    | 'exports'      // CSV downloads
    | 'supervisors'; // more than one login per company (not built yet)

export type LimitKind = 'sites' | 'workers' | PlanFeature;

export interface PlanDefinition {
    id: PlanId;
    name: string;
    tagline: string;
    /** null = unlimited */
    maxSites: number | null;
    maxWorkers: number | null;
    features: PlanFeature[];
    support: string;
    priceMonthlyUsd: number;
    priceYearlyUsd: number;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
    free: {
        id: 'free',
        name: 'Free',
        tagline: 'For a single site and a small gang.',
        maxSites: 1,
        maxWorkers: 10,
        features: ['attendance'],
        support: 'Email support',
        priceMonthlyUsd: 0,
        priceYearlyUsd: 0,
    },
    pro: {
        id: 'pro',
        name: 'Pro',
        tagline: 'For contractors running several sites.',
        maxSites: 5,
        maxWorkers: 100,
        features: ['attendance', 'wages', 'expenses', 'reports'],
        support: 'Email and WhatsApp support',
        priceMonthlyUsd: 50,
        priceYearlyUsd: 500,
    },
    business: {
        id: 'business',
        name: 'Business',
        tagline: 'For larger companies with supervisors on every site.',
        maxSites: null,
        maxWorkers: null,
        features: ['attendance', 'wages', 'expenses', 'reports', 'exports', 'supervisors'],
        support: 'Priority WhatsApp support',
        priceMonthlyUsd: 120,
        priceYearlyUsd: 1200,
    },
};

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'business'];

export const PILOT = {
    maxCompanies: 5,
    weeks: 4,
    plan: 'pro' as PlanId,
};

export function planRank(plan: PlanId): number {
    return PLAN_ORDER.indexOf(plan);
}

export function planHasFeature(plan: PlanId, feature: PlanFeature): boolean {
    return PLANS[plan].features.includes(feature);
}

/** The cheapest plan that unlocks a limit or feature. */
export function planNeededFor(kind: LimitKind, currentPlan: PlanId = 'free'): PlanId {
    for (const id of PLAN_ORDER) {
        if (planRank(id) <= planRank(currentPlan)) continue;
        const plan = PLANS[id];
        if (kind === 'sites' && (plan.maxSites === null || plan.maxSites > (PLANS[currentPlan].maxSites ?? Infinity))) return id;
        if (kind === 'workers' && (plan.maxWorkers === null || plan.maxWorkers > (PLANS[currentPlan].maxWorkers ?? Infinity))) return id;
        if (kind !== 'sites' && kind !== 'workers' && plan.features.includes(kind)) return id;
    }
    return 'business';
}

export const LIMIT_LABELS: Record<LimitKind, string> = {
    sites: 'Site limit',
    workers: 'Worker limit',
    attendance: 'Attendance',
    wages: 'Wages and payments',
    expenses: 'Site expenses and materials',
    reports: 'Reports',
    exports: 'Data exports',
    supervisors: 'Multiple supervisors',
};

export function describeLimit(kind: LimitKind, plan: PlanId): string {
    const def = PLANS[plan];
    if (kind === 'sites') {
        return `The ${def.name} plan includes ${def.maxSites} open site${def.maxSites === 1 ? '' : 's'}. Sites above the limit stay visible but are read-only.`;
    }
    if (kind === 'workers') {
        return `The ${def.name} plan includes ${def.maxWorkers} active workers. Workers above the limit stay visible but are read-only.`;
    }
    return `${LIMIT_LABELS[kind]} ${kind === 'exports' || kind === 'supervisors' ? 'are' : 'is'} not included in the ${def.name} plan. Your existing records are kept and stay visible.`;
}

/** What the database says about the signed-in company (from the my_entitlements() RPC). */
export interface Entitlements {
    plan: PlanId;                 // effective plan right now
    source: 'free' | 'paid' | 'pilot' | 'complimentary';
    paidPlan: PlanId;             // plan on the Paddle subscription, if any
    status: string;               // Paddle subscription status, or 'none'
    interval: BillingInterval | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pilotEndsAt: string | null;
    isPilot: boolean;             // was ever enrolled in the pilot (founding offer eligibility)
    hasPaddleCustomer: boolean;
    hasSubscription: boolean;
    openSites: number;
    activeWorkers: number;
}

export const DEFAULT_ENTITLEMENTS: Entitlements = {
    plan: 'free',
    source: 'free',
    paidPlan: 'free',
    status: 'none',
    interval: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    pilotEndsAt: null,
    isPilot: false,
    hasPaddleCustomer: false,
    hasSubscription: false,
    openSites: 0,
    activeWorkers: 0,
};

/**
 * Used until the company's plan is loaded, and whenever it can't be (for example before
 * v12_billing.sql is applied). Plans aren't final yet, so nothing is locked by default:
 * the same complimentary Business access the billing script gives early-access accounts.
 */
export const EARLY_ACCESS_ENTITLEMENTS: Entitlements = {
    ...DEFAULT_ENTITLEMENTS,
    plan: 'business',
    source: 'complimentary',
};

/** Whole days from now until an ISO date (0 if past). */
export function daysUntil(value: string | null): number {
    if (!value) return 0;
    return Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000));
}

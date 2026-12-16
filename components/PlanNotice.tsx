'use client';

import Link from 'next/link';
import { Lock } from 'lucide-react';
import { usePlan } from '@/lib/usePlan';
import { LIMIT_LABELS, PLANS, planNeededFor, type PlanFeature } from '@/lib/plans';

/**
 * Banner for pages whose feature isn't in the company's plan. Existing records stay
 * visible; the database refuses new ones and edits.
 */
export function PlanNotice({ feature }: { feature: PlanFeature }) {
    const { plan, can } = usePlan();
    if (can(feature)) return null;
    const needed = planNeededFor(feature, plan);

    return (
        <div className="plan-alert plan-alert-warning plan-notice" role="status">
            <Lock size={18} aria-hidden="true" />
            <span>
                <strong>{LIMIT_LABELS[feature]} {feature === 'exports' ? 'are' : 'is'} part of {PLANS[needed].name}.</strong>{' '}
                You&apos;re on {PLANS[plan].name}: existing records stay visible but are read-only.
            </span>
            <Link href={`/upgrade?reason=${feature}&plan=${needed}`} className="btn btn-primary btn-sm">Upgrade</Link>
        </div>
    );
}

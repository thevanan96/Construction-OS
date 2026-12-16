'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Clock } from 'lucide-react';
import { useApp } from '@/lib/store';
import { daysUntil } from '@/lib/plans';

/** App-wide reminder for a pilot that is ending or a payment that failed. */
export function PlanBanner() {
    const { entitlements } = useApp();
    const pathname = usePathname();
    if (pathname === '/upgrade') return null;

    if (entitlements.status === 'past_due') {
        return (
            <div className="plan-alert plan-alert-danger plan-banner" role="alert">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>Your last payment failed, so your account is on Free limits. Nothing is deleted. Update your card to restore your plan.</span>
                <Link href="/upgrade" className="btn btn-primary btn-sm">Fix billing</Link>
            </div>
        );
    }

    if (entitlements.source === 'pilot' && entitlements.pilotEndsAt) {
        const days = daysUntil(entitlements.pilotEndsAt);
        if (days > 7) return null;
        return (
            <div className="plan-alert plan-alert-warning plan-banner" role="status">
                <Clock size={18} aria-hidden="true" />
                <span>
                    Your pilot ends {days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}. Choose Free, Pro or Business; if you don&apos;t, you move to Free and keep all your data.
                </span>
                <Link href="/upgrade" className="btn btn-primary btn-sm">Choose a plan</Link>
            </div>
        );
    }

    return null;
}

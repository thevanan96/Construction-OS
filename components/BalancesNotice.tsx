'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '@/lib/store';

/** Says when amounts owed are missing or out of date, with a Retry button. Shows nothing when they are fine. */
export function BalancesNotice() {
    const { balancesStatus, balancesLoadedAt, isOffline, reloadData } = useApp();
    const [isRetrying, setIsRetrying] = useState(false);

    if (balancesStatus === 'ready') return null;

    if (balancesStatus === 'loading') {
        return (
            <div className="plan-alert no-print" role="status">
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                <span>Loading pay records…</span>
            </div>
        );
    }

    const handleRetry = async () => {
        setIsRetrying(true);
        try {
            await reloadData();
        } finally {
            setIsRetrying(false);
        }
    };

    const loadedAt = balancesLoadedAt?.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' });
    const isStale = balancesStatus === 'stale';

    return (
        <div className={`plan-alert no-print ${isStale ? 'plan-alert-warning' : 'plan-alert-danger'}`} role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>
                {isStale ? (
                    <>
                        <strong>Couldn&apos;t refresh.</strong> You&apos;re seeing pay records loaded at {loadedAt}, plus your own changes since then.
                    </>
                ) : (
                    <>
                        <strong>Pay records couldn&apos;t load.</strong>{' '}
                        {isOffline
                            ? 'You’re offline. Connect to the internet, then press Retry. Pay is off until then.'
                            : 'We can’t show what each worker is owed, so Pay is off until they load.'}
                    </>
                )}
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleRetry} disabled={isRetrying}>
                <RefreshCw size={15} className={isRetrying ? 'animate-spin' : undefined} aria-hidden="true" />
                {isRetrying ? 'Retrying…' : 'Retry'}
            </button>
        </div>
    );
}

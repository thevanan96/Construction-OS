'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '@/lib/store';
import type { LoadStatus } from '@/lib/store';

interface LoadNoticeProps {
    status: LoadStatus;
    loading: string;
    /** Shown when the records never loaded, with a Retry button. */
    failed: string;
    /** Shown when a refresh failed and older records are on the screen. */
    stale: string;
}

/** Says when records are missing or out of date. Shows nothing when they are fine. */
export function LoadNotice({ status, loading, failed, stale }: LoadNoticeProps) {
    const { reloadData } = useApp();
    const [isRetrying, setIsRetrying] = useState(false);

    if (status === 'ready') return null;

    if (status === 'loading') {
        return (
            <div className="plan-alert" role="status">
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                <span>{loading}</span>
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

    return (
        <div className={`plan-alert ${status === 'stale' ? 'plan-alert-warning' : 'plan-alert-danger'}`} role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{status === 'stale' ? stale : failed}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleRetry} disabled={isRetrying}>
                <RefreshCw size={15} className={isRetrying ? 'animate-spin' : undefined} aria-hidden="true" />
                {isRetrying ? 'Retrying…' : 'Retry'}
            </button>
        </div>
    );
}

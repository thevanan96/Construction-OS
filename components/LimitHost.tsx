'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { Modal } from './Modal';
import { subscribeToLimits, type LimitReachedEvent } from '@/lib/limits';
import { describeLimit, LIMIT_LABELS, PLANS, planNeededFor } from '@/lib/plans';
import { useApp } from '@/lib/store';

/** Renders the "limit reached" dialog requested through lib/limits.ts. Mount once, in the root layout. */
export function LimitHost() {
    const router = useRouter();
    const { entitlements, refreshEntitlements } = useApp();
    const [current, setCurrent] = useState<LimitReachedEvent | null>(null);

    useEffect(() => subscribeToLimits(event => {
        setCurrent(event);
        // The refusal may mean the plan changed (pilot ended, payment failed): re-read it.
        refreshEntitlements();
    }), [refreshEntitlements]);

    if (!current) return null;

    const plan = current.plan ?? entitlements.plan;
    const needed = planNeededFor(current.kind, plan);
    const close = () => setCurrent(null);

    return (
        <Modal onClose={close} role="alertdialog" className="confirm-dialog" closeOnBackdrop>
            <div className="confirm-dialog-content">
                <div className="soft-icon warning" aria-hidden="true">
                    <Lock size={20} />
                </div>
                <div className="min-w-0">
                    <h2 className="modal-title">{LIMIT_LABELS[current.kind]} reached</h2>
                    <p className="confirm-dialog-message">{current.message || describeLimit(current.kind, plan)}</p>
                    <p className="confirm-dialog-message">
                        You&apos;re on the {PLANS[plan].name} plan. {PLANS[needed].name} includes this. Nothing has been deleted.
                    </p>
                </div>
            </div>
            <div className="confirm-dialog-actions">
                <button type="button" className="btn btn-outline" onClick={close}>Not now</button>
                <button
                    type="button"
                    className="btn btn-primary"
                    data-autofocus=""
                    onClick={() => {
                        close();
                        router.push(`/upgrade?reason=${current.kind}&plan=${needed}`);
                    }}
                >
                    Upgrade
                </button>
            </div>
        </Modal>
    );
}

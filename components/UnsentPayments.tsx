'use client';

import { useState } from 'react';
import { CloudUpload, XCircle } from 'lucide-react';
import { useApp } from '@/lib/store';
import { confirmDialog, toast } from '@/lib/feedback';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate } from '@/lib/dateUtils';

/** Payments still waiting to be sent, and payments the server refused, which need a decision. */
export function UnsentPayments() {
    const { employees, waitingPaymentIds, refusedPayments, retryRefusedPayment, removeRefusedPayment } = useApp();
    const [busyId, setBusyId] = useState<string | null>(null);

    const getName = (employeeId: string) => employees.find(employee => employee.id === employeeId)?.name || 'a worker not in your list';

    const handleRetry = async (id: string) => {
        setBusyId(id);
        try {
            if (await retryRefusedPayment(id) === 'saved') toast.success('Payment saved');
        } finally {
            setBusyId(null);
        }
    };

    const handleRemove = async (id: string, label: string) => {
        const confirmed = await confirmDialog({
            title: 'Remove this payment?',
            message: `${label}.\nIt was never saved, so no balance will change.`,
            confirmLabel: 'Remove',
            tone: 'danger',
        });
        if (confirmed) removeRefusedPayment(id);
    };

    const waiting = waitingPaymentIds.length;

    return (
        <>
            {refusedPayments.map(({ id, payment, reason }) => {
                const label = `${formatCurrency(payment.amount)} to ${getName(payment.employeeId)} for ${formatDisplayDate(payment.date)}`;
                return (
                    <div key={id} className="plan-alert plan-alert-danger" role="alert">
                        <XCircle size={18} aria-hidden="true" />
                        <span>
                            <strong>Payment not saved: {label}.</strong> It isn&apos;t counted in the balance. {reason}
                        </span>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRetry(id)} disabled={busyId !== null}>
                            {busyId === id ? 'Trying…' : 'Try again'}
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRemove(id, label)} disabled={busyId !== null}>
                            Remove
                        </button>
                    </div>
                );
            })}
            {waiting > 0 && (
                <div className="plan-alert plan-alert-warning" role="status">
                    <CloudUpload size={18} aria-hidden="true" />
                    <span>
                        <strong>{waiting === 1 ? '1 payment is' : `${waiting} payments are`} waiting to send.</strong>{' '}
                        {waiting === 1 ? 'It is' : 'They are'} saved on this computer and already counted below. Don&apos;t enter {waiting === 1 ? 'it' : 'them'} again.
                    </span>
                </div>
            )}
        </>
    );
}

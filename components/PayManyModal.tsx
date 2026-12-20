'use client';

import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { PaymentDateField } from '@/components/PaymentDateField';
import { getBalanceState } from '@/lib/balances';
import { formatCurrency } from '@/lib/currency';
import { getSriLankaDate } from '@/lib/dateUtils';
import { confirmDialog } from '@/lib/feedback';
import { balanceToText, getAmountError, getPaymentDateError, parseRupees } from '@/lib/paymentInput';

interface PayManyModalProps {
    workers: { id: string; name: string; balance: number }[];
    initialDate: string;
    onPay: (payments: { employeeId: string; amount: number }[], date: string) => void;
    onClose: () => void;
}

/** Check and change the amount for each chosen worker before any payment is saved. */
export function PayManyModal({ workers, initialDate, onPay, onClose }: PayManyModalProps) {
    const id = useId();
    const [amounts, setAmounts] = useState<Record<string, string>>(
        () => Object.fromEntries(workers.map(worker => [worker.id, balanceToText(worker.balance)]))
    );
    const [date, setDate] = useState(initialDate);
    const formRef = useRef<HTMLFormElement>(null);
    const dateRef = useRef<HTMLInputElement>(null);
    const isSubmittingRef = useRef(false);

    const today = getSriLankaDate();
    const dateError = getPaymentDateError(date, today);
    const rows = workers.map(worker => {
        const text = amounts[worker.id];
        const amount = parseRupees(text);
        const error = getAmountError(text);
        const extra = error || amount === null ? 0 : amount - Math.max(0, worker.balance);
        return { ...worker, text, amount: amount ?? 0, error, extra, isOverpaying: getBalanceState(extra) === 'owed' };
    });
    const hasErrors = rows.some(row => row.error);
    const total = rows.reduce((sum, row) => sum + (row.error ? 0 : row.amount), 0);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (isSubmittingRef.current) return;

        if (hasErrors) {
            formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
            return;
        }
        if (dateError) {
            dateRef.current?.focus();
            return;
        }

        isSubmittingRef.current = true;
        const overpaid = rows.filter(row => row.isOverpaying);
        if (overpaid.length > 0) {
            const confirmed = await confirmDialog({
                title: overpaid.length === 1 ? `Pay ${overpaid[0].name} more than the Balance Due?` : `Pay ${overpaid.length} workers more than the Balance Due?`,
                message: [
                    ...overpaid.map(row => `${row.name}: ${formatCurrency(row.amount)}, which is ${formatCurrency(row.extra)} more.`),
                    'The extra will come off future wages.',
                ].join('\n'),
                confirmLabel: `Pay ${formatCurrency(total)}`,
                focusCancel: true,
            });
            if (!confirmed) {
                isSubmittingRef.current = false;
                return;
            }
        }
        onPay(rows.map(row => ({ employeeId: row.id, amount: row.amount })), date);
        onClose();
    };

    return (
        <Modal onClose={onClose} className="pay-many-modal">
            <div className="modal-header">
                <div>
                    <h3 className="modal-title">Pay {workers.length === 1 ? '1 worker' : `${workers.length} workers`}</h3>
                    <p className="modal-subtitle">Check each amount. Nothing is saved until you confirm.</p>
                </div>
                <button onClick={onClose} className="icon-button" type="button" aria-label="Close">
                    <X size={20} />
                </button>
            </div>

            <form ref={formRef} onSubmit={handleSubmit} noValidate>
                <PaymentDateField ref={dateRef} value={date} today={today} error={dateError} onChange={setDate} />

                <div className="pay-many-list">
                    <table className="pay-table">
                        <thead>
                            <tr>
                                <th scope="col">Worker</th>
                                <th scope="col" className="pay-number">Balance Due</th>
                                <th scope="col" className="pay-number">Amount to Pay (Rs.)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, index) => (
                                <tr key={row.id}>
                                    <th scope="row"><span className="pay-worker">{row.name}</span></th>
                                    <td className="pay-number">{formatCurrency(row.balance)}</td>
                                    <td className="pay-number">
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="off"
                                            className="input pay-many-amount"
                                            data-autofocus={index === 0 ? '' : undefined}
                                            aria-label={`Amount to pay ${row.name}, in rupees`}
                                            aria-invalid={Boolean(row.error)}
                                            aria-describedby={`${id}-${row.id}`}
                                            value={row.text}
                                            onFocus={event => event.target.select()}
                                            onChange={event => setAmounts(prev => ({ ...prev, [row.id]: event.target.value }))}
                                        />
                                        <p id={`${id}-${row.id}`} className={`pay-many-note ${row.error ? 'pay-note-error' : 'pay-note-warning'}`}>
                                            {row.error || (row.isOverpaying && `${formatCurrency(row.extra)} more than the Balance Due`)}
                                        </p>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <p className="pay-many-total" aria-live="polite">
                    <span>Total</span>
                    <strong>{hasErrors ? 'Fix the amounts above' : formatCurrency(total)}</strong>
                </p>

                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="btn btn-outline">Cancel</button>
                    <button type="submit" className="btn btn-primary">
                        Confirm {workers.length === 1 ? 'Payment' : `${workers.length} Payments`}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

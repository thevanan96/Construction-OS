'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Loader2, Paperclip, X } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getBalanceState } from '@/lib/balances';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate, getSriLankaDate } from '@/lib/dateUtils';
import { confirmDialog } from '@/lib/feedback';
import { discardReceipt, RECEIPT_FILE_TYPES, uploadReceipt } from '@/lib/receipts';

interface PayModalProps {
    employeeName: string;
    balance: number;
    initialDate: string;
    userId: string;
    onPay: (payment: { amount: number; date: string; receiptPath?: string }) => void;
    onClose: () => void;
}

/** Whole rupees from what was typed: "33000", "33,000" and "33000.00" all work. Null when it isn't a whole amount. */
function parseRupees(text: string): number | null {
    const cleaned = text.replace(/[,\s]/g, '');
    return /^\d+(\.0*)?$/.test(cleaned) ? Number(cleaned) : null;
}

function getAmountError(text: string): string {
    if (!text.trim()) return 'Type the amount to pay.';
    const amount = parseRupees(text);
    if (amount === null) return /^[\d,\s]*\.\d+$/.test(text.trim()) ? 'Use whole rupees, without cents.' : 'Use numbers only.';
    return amount < 1 ? 'The amount must be Rs. 1 or more.' : '';
}

function getDateError(date: string, today: string): string {
    if (!date) return 'Choose the payment date.';
    if (date > today) return "The date can't be in the future.";
    return date < '2000-01-01' ? 'Check the year.' : '';
}

/**
 * The window for recording one payment. Mount a new one for each worker, so an amount
 * or a receipt can never carry over to the next.
 */
export function PayModal({ employeeName, balance, initialDate, userId, onPay, onClose }: PayModalProps) {
    const id = useId();
    const [amountText, setAmountText] = useState('');
    const [date, setDate] = useState(initialDate);
    const [receiptPath, setReceiptPath] = useState<string | undefined>(undefined);
    const [isUploading, setIsUploading] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    const amountRef = useRef<HTMLInputElement>(null);
    const dateRef = useRef<HTMLInputElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const isOpenRef = useRef(true);
    const isSubmittingRef = useRef(false);

    useEffect(() => {
        isOpenRef.current = true;
        return () => {
            isOpenRef.current = false;
        };
    }, []);

    const today = getSriLankaDate();
    const amount = parseRupees(amountText);
    const amountError = getAmountError(amountText);
    const dateError = getDateError(date, today);
    const isOwed = getBalanceState(balance) === 'owed';
    const extra = amount === null ? 0 : amount - Math.max(0, balance);
    const isOverpaying = !amountError && getBalanceState(extra) === 'owed';
    // Say a typing mistake straight away, but wait for Confirm before asking for an empty amount.
    const visibleAmountError = showErrors || amountText.trim() ? amountError : '';

    const handleClose = () => {
        discardReceipt(receiptPath);
        onClose();
    };

    const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setIsUploading(true);
        const path = await uploadReceipt(file, userId);
        if (!isOpenRef.current) {
            // The window was closed meanwhile, so this receipt belongs to no payment.
            discardReceipt(path ?? undefined);
            return;
        }
        setIsUploading(false);
        if (!path) return;
        discardReceipt(receiptPath);
        setReceiptPath(path);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (isSubmittingRef.current || isUploading) return;

        if (amountError || amount === null) {
            setShowErrors(true);
            amountRef.current?.focus();
            return;
        }
        if (dateError) {
            dateRef.current?.focus();
            return;
        }

        isSubmittingRef.current = true;
        if (isOverpaying) {
            const confirmed = await confirmDialog({
                title: `Pay ${employeeName} ${formatCurrency(amount)}?`,
                message: [
                    isOwed ? `The Balance Due is ${formatCurrency(balance)}.` : `${employeeName} has no Balance Due.`,
                    `This is ${formatCurrency(extra)} more. The extra will come off future wages.`,
                ].join('\n'),
                confirmLabel: `Pay ${formatCurrency(amount)}`,
                focusCancel: true,
            });
            if (!confirmed) {
                isSubmittingRef.current = false;
                amountRef.current?.select();
                return;
            }
        }
        onPay({ amount, date, receiptPath });
        onClose();
    };

    return (
        <Modal onClose={handleClose} className="max-w-sm">
            <div className="modal-header">
                <div>
                    <h3 className="modal-title">Pay {employeeName}</h3>
                    <p className="modal-subtitle">Record a salary payment.</p>
                </div>
                <button onClick={handleClose} className="icon-button" type="button" aria-label="Close">
                    <X size={20} />
                </button>
            </div>

            <div className="payment-modal-balance">
                <div className="flex justify-between mb-1">
                    <span className="pay-balance-label">{isOwed || balance >= 0 ? 'Balance Due:' : 'Settled Balance:'}</span>
                    <span className="font-bold">{formatCurrency(balance)}</span>
                </div>
                <button
                    type="button"
                    className="btn btn-outline btn-sm btn-block mt-4"
                    onClick={() => {
                        setAmountText(Math.round(balance).toLocaleString('en-US'));
                        amountRef.current?.focus();
                    }}
                    disabled={!isOwed}
                >
                    Fill Full Balance
                </button>
            </div>

            <form onSubmit={handleSubmit} noValidate>
                <div className="mb-4">
                    <label className="label" htmlFor={`${id}-amount`}>Amount to Pay (Rs.)</label>
                    {/* A text field, because number fields change when the mouse wheel turns over them. */}
                    <input
                        ref={amountRef}
                        id={`${id}-amount`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        className="input text-lg"
                        data-autofocus
                        value={amountText}
                        onChange={event => setAmountText(event.target.value)}
                        aria-invalid={Boolean(visibleAmountError)}
                        aria-describedby={`${id}-amount-note`}
                    />
                    <p id={`${id}-amount-note`} className={`pay-note ${visibleAmountError ? 'pay-note-error' : isOverpaying ? 'pay-note-warning' : ''}`} aria-live="polite">
                        {visibleAmountError
                            || (isOverpaying && `${formatCurrency(amount!)} is ${formatCurrency(extra)} more than the Balance Due.`)
                            || (!amountError && `Paying ${formatCurrency(amount!)}. Balance after: ${formatCurrency(Math.max(0, Math.round(balance - amount!)))}`)
                            || 'Whole rupees, for example 5000'}
                    </p>
                </div>

                <div className="mb-4">
                    <label className="label" htmlFor={`${id}-date`}>Payment Date</label>
                    <input
                        ref={dateRef}
                        id={`${id}-date`}
                        type="date"
                        className="input"
                        value={date}
                        max={today}
                        onChange={event => setDate(event.target.value)}
                        aria-invalid={Boolean(dateError)}
                        aria-describedby={`${id}-date-note`}
                    />
                    <p id={`${id}-date-note`} className={`pay-note ${dateError ? 'pay-note-error' : date !== today ? 'pay-note-warning' : ''}`} aria-live="polite">
                        {dateError || (date === today ? `Today, ${formatDisplayDate(date)}` : `${formatDisplayDate(date)}. This is not today.`)}
                    </p>
                </div>

                <div className="mb-4">
                    <span className="label" id={`${id}-receipt`}>Receipt (Optional)</span>
                    <div className="receipt-upload-row">
                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => fileRef.current?.click()}
                            disabled={isUploading}
                        >
                            {isUploading ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
                            {isUploading ? 'Uploading…' : receiptPath ? 'Replace Receipt' : 'Attach Receipt'}
                        </button>
                        {receiptPath && !isUploading && (
                            <>
                                <span className="pay-receipt-ready">Receipt attached</span>
                                <button
                                    type="button"
                                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                                    onClick={() => {
                                        discardReceipt(receiptPath);
                                        setReceiptPath(undefined);
                                    }}
                                    title="Remove receipt"
                                    aria-label="Remove receipt"
                                >
                                    <X size={16} />
                                </button>
                            </>
                        )}
                    </div>
                    <input
                        ref={fileRef}
                        type="file"
                        accept={RECEIPT_FILE_TYPES}
                        className="hidden"
                        aria-labelledby={`${id}-receipt`}
                        onChange={handleFile}
                    />
                </div>

                <div className="flex justify-end gap-2">
                    <button type="button" onClick={handleClose} className="btn btn-outline">
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={isUploading}>
                        {isUploading ? 'Receipt uploading…' : 'Confirm Payment'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

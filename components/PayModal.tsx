'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Loader2, Paperclip, X } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { PaymentDateField } from '@/components/PaymentDateField';
import { getBalanceState } from '@/lib/balances';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate, getSriLankaDate } from '@/lib/dateUtils';
import { confirmDialog } from '@/lib/feedback';
import { balanceToText, getAmountError, getPaymentDateError, parseRupees } from '@/lib/paymentInput';
import { discardReceipt, openReceipt, RECEIPT_FILE_TYPES, uploadReceipt } from '@/lib/receipts';
import type { Payment } from '@/lib/types';

type PaymentType = NonNullable<Payment['type']>;

export interface PaymentValues {
    amount: number;
    date: string;
    type: PaymentType;
    notes: string;
    receiptPath?: string;
}

interface PayModalProps {
    employeeName: string;
    /** What the worker is owed now. */
    balance: number;
    initialDate: string;
    userId: string;
    /** The payment to edit. Leave out to record a new one. */
    payment?: Payment;
    /** Resolves to false when nothing was saved and the window should stay open. The parent closes it otherwise. */
    onSave: (values: PaymentValues) => Promise<boolean>;
    onClose: () => void;
}

/**
 * The window for recording or editing one payment. Mount a new one each time, so an amount
 * or a receipt can never carry over to the next.
 */
export function PayModal({ employeeName, balance: currentBalance, initialDate, userId, payment, onSave, onClose }: PayModalProps) {
    const id = useId();
    const [initialAmountText] = useState(payment ? payment.amount.toLocaleString('en-US') : '');
    const [amountText, setAmountText] = useState(initialAmountText);
    const [date, setDate] = useState(payment ? payment.date.split('T')[0] : initialDate);
    const [type, setType] = useState<PaymentType>(payment?.type ?? 'salary');
    const [notes, setNotes] = useState(payment?.notes ?? '');
    const [receiptPath, setReceiptPath] = useState(payment?.receiptPath);
    // The balance before this payment. Kept from when the window opened, as saving changes the current one.
    const [balance] = useState(currentBalance + (payment?.amount ?? 0));
    const [isSaving, setIsSaving] = useState(false);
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
    // An old payment may have cents: leaving its amount as it was is fine.
    const isAmountUnchanged = payment !== undefined && payment.amount >= 1 && amountText === initialAmountText;
    const amount = isAmountUnchanged ? payment.amount : parseRupees(amountText);
    const amountError = isAmountUnchanged ? '' : getAmountError(amountText);
    const dateError = getPaymentDateError(date, today);
    const isOwed = getBalanceState(balance) === 'owed';
    const extra = amount === null ? 0 : amount - Math.max(0, balance);
    const isOverpaying = !amountError && getBalanceState(extra) === 'owed';
    // Say a typing mistake straight away, but wait for Confirm before asking for an empty amount.
    const visibleAmountError = showErrors || amountText.trim() ? amountError : '';

    /** Delete a receipt uploaded here but not saved. The payment's saved receipt is left alone. */
    const discardUnsavedReceipt = () => {
        if (receiptPath !== payment?.receiptPath) discardReceipt(receiptPath);
    };

    const handleClose = () => {
        if (isSaving) return;
        discardUnsavedReceipt();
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
        discardUnsavedReceipt();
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
        // Editing asks only when the amount goes up, not for fixing a date on a payment that was already too much.
        if (isOverpaying && amount > (payment?.amount ?? 0)) {
            const confirmed = await confirmDialog({
                title: payment ? `Change this payment to ${formatCurrency(amount)}?` : `Pay ${employeeName} ${formatCurrency(amount)}?`,
                message: [
                    isOwed ? `The Balance Due ${payment ? 'before this payment was' : 'is'} ${formatCurrency(balance)}.` : `${employeeName} has no Balance Due.`,
                    `This is ${formatCurrency(extra)} more. The extra will come off future wages.`,
                ].join('\n'),
                confirmLabel: payment ? 'Save Changes' : `Pay ${formatCurrency(amount)}`,
                focusCancel: true,
            });
            if (!confirmed) {
                isSubmittingRef.current = false;
                amountRef.current?.select();
                return;
            }
        }
        setIsSaving(true);
        const isDone = await onSave({ amount, date, type, notes: notes.trim(), receiptPath });
        if (isDone || !isOpenRef.current) return;
        // Not saved: keep what was typed.
        isSubmittingRef.current = false;
        setIsSaving(false);
    };

    return (
        <Modal onClose={handleClose} className={payment ? 'pay-edit-modal' : 'max-w-sm'}>
            <div className="modal-header">
                <div>
                    <h3 className="modal-title">{payment ? `Edit Payment to ${employeeName}` : `Pay ${employeeName}`}</h3>
                    {payment && <p className="modal-subtitle">Saved as {formatCurrency(payment.amount)} on {formatDisplayDate(payment.date.split('T')[0])}.</p>}
                </div>
                <button onClick={handleClose} className="icon-button" type="button" aria-label="Close">
                    <X size={20} />
                </button>
            </div>

            <div className="payment-modal-balance">
                <span>
                    <span className="pay-balance-label">{isOwed || balance >= 0 ? 'Balance Due' : 'Settled Balance'}{payment && ' before this'}: </span>
                    <strong>{formatCurrency(balance)}</strong>
                </span>
                <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                        setAmountText(balanceToText(balance));
                        amountRef.current?.focus();
                    }}
                    disabled={!isOwed}
                >
                    Fill Full Balance
                </button>
            </div>

            <form onSubmit={handleSubmit} noValidate>
                <div className="pay-type">
                    <span className="label" id={`${id}-type`}>Type</span>
                    <div className="att-toggle" role="group" aria-labelledby={`${id}-type`}>
                        {([['salary', 'Salary'], ['advance', 'Advance'], ['bonus', 'Bonus']] as const)
                            // Bonus can't be chosen for new payments, but an old one keeps its type.
                            .filter(([value]) => value !== 'bonus' || payment?.type === 'bonus')
                            .map(([value, label]) => (
                                <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{label}</button>
                            ))}
                    </div>
                </div>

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

                <PaymentDateField ref={dateRef} value={date} today={today} error={dateError} onChange={setDate} />

                {payment && (
                    <div className="mb-4">
                        <label className="label" htmlFor={`${id}-notes`}>Notes</label>
                        <input id={`${id}-notes`} type="text" className="input" value={notes} onChange={event => setNotes(event.target.value)} />
                    </div>
                )}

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
                                {receiptPath === payment?.receiptPath ? (
                                    <button type="button" className="receipt-attachment-link" onClick={() => openReceipt(receiptPath)}>
                                        <Paperclip size={14} />
                                        View receipt
                                    </button>
                                ) : (
                                    <span className="pay-receipt-ready">Receipt attached</span>
                                )}
                                <button
                                    type="button"
                                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                                    onClick={() => {
                                        discardUnsavedReceipt();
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
                    <button type="button" onClick={handleClose} className="btn btn-outline" disabled={isSaving}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={isUploading || isSaving}>
                        {isUploading ? 'Receipt uploading…' : isSaving ? 'Saving…' : payment ? 'Save Changes' : 'Confirm Payment'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

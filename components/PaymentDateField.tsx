'use client';

import { useId } from 'react';
import type { Ref } from 'react';
import { formatDisplayDate } from '@/lib/dateUtils';

interface PaymentDateFieldProps {
    value: string;
    today: string;
    error: string;
    onChange: (date: string) => void;
    ref?: Ref<HTMLInputElement>;
}

/** The payment date, spelled out below the field so an old date is noticed. */
export function PaymentDateField({ value, today, error, onChange, ref }: PaymentDateFieldProps) {
    const id = useId();

    return (
        <div className="mb-4">
            <label className="label" htmlFor={id}>Payment Date</label>
            <input
                ref={ref}
                id={id}
                type="date"
                className="input"
                value={value}
                max={today}
                onChange={event => onChange(event.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby={`${id}-note`}
            />
            <p id={`${id}-note`} className={`pay-note ${error ? 'pay-note-error' : value !== today ? 'pay-note-warning' : ''}`} aria-live="polite">
                {error || (value === today ? `Today, ${formatDisplayDate(value)}` : `${formatDisplayDate(value)}. This is not today.`)}
            </p>
        </div>
    );
}

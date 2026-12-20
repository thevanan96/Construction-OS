'use client';

import { useRef } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDisplayDate, shiftDate } from '@/lib/dateUtils';

interface DayPickerProps {
    value: string;
    today: string;
    onChange: (date: string) => void;
    /** Accessible name of the date field, e.g. "Attendance date". */
    label: string;
}

/** Choose a day up to today: previous and next buttons, the calendar, and a way back to today. */
export function DayPicker({ value, today, onChange, label }: DayPickerProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const isLatestDay = value >= today;

    const openCalendar = () => {
        try {
            inputRef.current?.showPicker();
        } catch {
            inputRef.current?.focus();
        }
    };

    return (
        <>
            {!isLatestDay && (
                <button type="button" className="btn btn-outline" onClick={() => onChange(today)}>Go to today</button>
            )}
            <div className="att-date">
                <button onClick={() => onChange(shiftDate(value, -1))} className="icon-button" type="button" aria-label="Previous day">
                    <ChevronLeft size={20} />
                </button>
                <div className="att-date-field">
                    <CalendarDays size={17} aria-hidden="true" />
                    <span aria-hidden="true">{isLatestDay ? 'Today, ' : ''}{formatDisplayDate(value)}</span>
                    <input
                        ref={inputRef}
                        type="date"
                        value={value}
                        max={today}
                        onChange={event => onChange(event.target.value)}
                        onClick={openCalendar}
                        aria-label={label}
                    />
                </div>
                <button onClick={() => onChange(shiftDate(value, 1))} className="icon-button" type="button" aria-label="Next day" disabled={isLatestDay}>
                    <ChevronRight size={20} />
                </button>
            </div>
        </>
    );
}

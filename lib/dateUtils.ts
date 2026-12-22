/**
 * Returns the current date in 'Asia/Colombo' timezone formatted as YYYY-MM-DD.
 * This ensures consistency regardless of the client's local system time or UTC.
 */
export function getSriLankaDate(): string {
    const options: Intl.DateTimeFormatOptions = {
        timeZone: 'Asia/Colombo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    };
    // en-CA locale formats date as YYYY-MM-DD
    const formatter = new Intl.DateTimeFormat('en-CA', options);
    return formatter.format(new Date());
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Formats a UTC-based Date as YYYY-MM-DD without any local-timezone shift. */
const toDateString = (date: Date) =>
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** Parses a YYYY-MM-DD string as a UTC date so arithmetic never crosses a timezone boundary. */
const parseDateString = (value: string) => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
};

/**
 * Adds (or subtracts) whole days to a YYYY-MM-DD string and returns a YYYY-MM-DD string.
 */
export function shiftDate(value: string, days: number): string {
    const date = parseDateString(value);
    date.setUTCDate(date.getUTCDate() + days);
    return toDateString(date);
}

/**
 * Returns the first and last day of a month (Asia/Colombo) as YYYY-MM-DD strings.
 * 0 is the current month and -1 is the month before.
 */
export function getMonthRange(offset = 0): { start: string; end: string } {
    const [year, month] = getSriLankaDate().split('-').map(Number);
    const start = toDateString(new Date(Date.UTC(year, month - 1 + offset, 1)));
    const end = toDateString(new Date(Date.UTC(year, month + offset, 0)));
    return { start, end };
}

export const getCurrentMonthRange = () => getMonthRange();

/**
 * Formats a YYYY-MM-DD string for display, e.g. "Wed, 10 Dec 2026".
 */
export function formatDisplayDate(value: string): string {
    if (!value) return '';
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(parseDateString(value));
}

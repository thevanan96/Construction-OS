/** A random UUID. `crypto.randomUUID` is missing on plain-http pages, so fall back to random bytes. */
export function newId(): string {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return toUuid(Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''));
}

/**
 * The fixed id of a worker's main record for one day, built from the worker's own UUID and the date.
 * Saving the same day twice (a double click, a retry, a second computer) always writes the same
 * row, so it can never create a second one and double the pay.
 */
export function attendanceDayId(employeeId: string, date: string): string {
    const hex = employeeId.replace(/-/g, '');
    const day = Number(date.slice(0, 10).replace(/-/g, ''));
    const tail = ((parseInt(hex.slice(24), 16) ^ day) >>> 0).toString(16).padStart(8, '0');
    return toUuid(hex.slice(0, 24) + tail);
}

function toUuid(hex: string): string {
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

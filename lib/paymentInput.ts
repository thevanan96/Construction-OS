/** Rules for typing a payment, shared by the window for one worker and the one for several. */

/** Whole rupees from what was typed: "33000", "33,000" and "33000.00" all work. Null when it isn't a whole amount. */
export function parseRupees(text: string): number | null {
    const cleaned = text.replace(/[,\s]/g, '');
    return /^\d+(\.0*)?$/.test(cleaned) ? Number(cleaned) : null;
}

export function getAmountError(text: string): string {
    if (!text.trim()) return 'Type the amount to pay.';
    const amount = parseRupees(text);
    if (amount === null) return /^[\d,\s]*\.\d+$/.test(text.trim()) ? 'Use whole rupees, without cents.' : 'Use numbers only.';
    return amount < 1 ? 'The amount must be Rs. 1 or more.' : '';
}

export function getPaymentDateError(date: string, today: string): string {
    if (!date) return 'Choose the payment date.';
    if (date > today) return "The date can't be in the future.";
    return date < '2000-01-01' ? 'Check the year.' : '';
}

/** A balance as the text to put in an amount field. */
export function balanceToText(balance: number): string {
    return Math.round(balance).toLocaleString('en-US');
}

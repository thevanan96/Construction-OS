/**
 * App-wide feedback: toast notifications and confirm dialogs.
 *
 * Both work from anywhere (components, the store, plain helpers) because they are
 * module-level event emitters. <Toaster /> and <ConfirmHost /> in the root layout
 * subscribe to them and render the UI.
 */

export type ToastTone = 'success' | 'error' | 'info';

/** A button on the toast, such as Undo. Pressing it also closes the toast. */
export interface ToastAction {
    label: string;
    onClick: () => void;
}

export interface ToastItem {
    id: string;
    tone: ToastTone;
    title: string;
    description?: string;
    duration: number;
    action?: ToastAction;
}

export interface ToastOptions {
    description?: string;
    /** Toasts with the same key replace each other instead of stacking. */
    key?: string;
    duration?: number;
    action?: ToastAction;
}

type ToastListener = (toast: ToastItem) => void;
const toastListeners = new Set<ToastListener>();
let toastCounter = 0;

const DEFAULT_DURATION: Record<ToastTone, number> = {
    success: 3500,
    info: 4500,
    error: 7000,
};

function showToast(tone: ToastTone, title: string, options: ToastOptions = {}) {
    const item: ToastItem = {
        id: options.key ?? `toast-${++toastCounter}`,
        tone,
        title,
        description: options.description,
        duration: options.duration ?? DEFAULT_DURATION[tone],
        action: options.action,
    };
    toastListeners.forEach(listener => listener(item));
}

export const toast = {
    success: (title: string, options?: ToastOptions) => showToast('success', title, options),
    error: (title: string, options?: ToastOptions) => showToast('error', title, options),
    info: (title: string, options?: ToastOptions) => showToast('info', title, options),
    /** Shown when a change was queued because the device is offline. */
    savedOffline: () => showToast('info', 'Saved offline', {
        key: 'saved-offline',
        description: 'Your change will sync automatically when you are back online.',
    }),
    /** Shown when a payment change could not reach the server yet. */
    paymentWaiting: () => showToast('info', 'Saved on this computer, not sent yet', {
        key: 'payment-waiting',
        description: "It will be sent when the connection is back. Don't enter it again.",
        duration: 8000,
    }),
};

export function subscribeToToasts(listener: ToastListener) {
    toastListeners.add(listener);
    return () => {
        toastListeners.delete(listener);
    };
}

export interface ConfirmOptions {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** 'danger' styles the confirm button red, for deletes and other destructive actions. */
    tone?: 'default' | 'danger';
    /** Start on Cancel, so pressing Enter twice can't confirm by accident. Always on for 'danger'. */
    focusCancel?: boolean;
}

export interface ConfirmRequest extends ConfirmOptions {
    id: number;
    resolve: (confirmed: boolean) => void;
}

type ConfirmListener = (request: ConfirmRequest) => void;
const confirmListeners = new Set<ConfirmListener>();
let confirmCounter = 0;

/**
 * Opens a styled confirm dialog and resolves to true when the user confirms.
 * Falls back to the browser's confirm() if no <ConfirmHost /> is mounted.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
    if (confirmListeners.size === 0) {
        if (typeof window === 'undefined') return Promise.resolve(false);
        return Promise.resolve(window.confirm([options.title, options.message].filter(Boolean).join('\n\n')));
    }

    return new Promise(resolve => {
        const request: ConfirmRequest = { ...options, id: ++confirmCounter, resolve };
        confirmListeners.forEach(listener => listener(request));
    });
}

export function subscribeToConfirms(listener: ConfirmListener) {
    confirmListeners.add(listener);
    return () => {
        confirmListeners.delete(listener);
    };
}

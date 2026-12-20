'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { subscribeToConfirms, subscribeToToasts } from '@/lib/feedback';
import type { ConfirmRequest, ToastItem } from '@/lib/feedback';

const TOAST_ICONS = {
    success: CheckCircle2,
    error: XCircle,
    info: Info,
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
    const Icon = TOAST_ICONS[toast.tone];
    const [isPaused, setIsPaused] = useState(false);

    useEffect(() => {
        if (isPaused) return;
        const timer = window.setTimeout(() => onDismiss(toast.id), toast.duration);
        return () => window.clearTimeout(timer);
        // Re-arm the timer when a toast with the same key is replaced (new title/description).
    }, [isPaused, onDismiss, toast]);

    return (
        <div
            className={`toast toast-${toast.tone}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
        >
            <Icon size={20} className="toast-icon" aria-hidden="true" />
            <div className="toast-body">
                <p className="toast-title">{toast.title}</p>
                {toast.description && <p className="toast-description">{toast.description}</p>}
            </div>
            {toast.action && (
                <button
                    type="button"
                    className="toast-action"
                    onClick={() => {
                        onDismiss(toast.id);
                        toast.action?.onClick();
                    }}
                >
                    {toast.action.label}
                </button>
            )}
            <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification">
                <X size={16} />
            </button>
        </div>
    );
}

/** Renders toast notifications raised with `toast.success/error/info` from lib/feedback. */
export function Toaster() {
    const [toasts, setToasts] = useState<ToastItem[]>([]);
    const dismiss = useCallback((id: string) => setToasts(prev => prev.filter(item => item.id !== id)), []);

    useEffect(() => subscribeToToasts(item => {
        setToasts(prev => {
            const withoutDuplicate = prev.filter(existing => existing.id !== item.id);
            // Keep the stack short on small screens.
            return [...withoutDuplicate, item].slice(-4);
        });
    }), []);

    return (
        <div className="toast-region" aria-live="polite" aria-label="Notifications">
            {toasts.map(item => (
                <ToastCard key={item.id} toast={item} onDismiss={dismiss} />
            ))}
        </div>
    );
}

/** Renders confirm dialogs opened with `confirmDialog()` from lib/feedback, one at a time. */
export function ConfirmHost() {
    const [queue, setQueue] = useState<ConfirmRequest[]>([]);
    const current = queue[0];

    useEffect(() => subscribeToConfirms(request => {
        setQueue(prev => [...prev, request]);
    }), []);

    const settle = (confirmed: boolean) => {
        if (!current) return;
        current.resolve(confirmed);
        setQueue(prev => prev.slice(1));
    };

    if (!current) return null;

    const isDanger = current.tone === 'danger';
    const focusCancel = isDanger || current.focusCancel;
    const paragraphs = (current.message ?? '').split('\n').map(line => line.trim()).filter(Boolean);

    return (
        <Modal key={current.id} onClose={() => settle(false)} role="alertdialog" className="confirm-dialog" closeOnBackdrop>
            <div className="confirm-dialog-content">
                <div className={`soft-icon ${isDanger ? 'danger' : 'warning'}`} aria-hidden="true">
                    <AlertTriangle size={20} />
                </div>
                <div className="min-w-0">
                    <h2 className="modal-title">{current.title}</h2>
                    {paragraphs.map(paragraph => (
                        <p className="confirm-dialog-message" key={paragraph}>{paragraph}</p>
                    ))}
                </div>
            </div>
            <div className="confirm-dialog-actions">
                <button type="button" className="btn btn-outline" onClick={() => settle(false)} data-autofocus={focusCancel ? '' : undefined}>
                    {current.cancelLabel ?? 'Cancel'}
                </button>
                <button
                    type="button"
                    className={`btn ${isDanger ? 'btn-danger' : 'btn-primary'}`}
                    onClick={() => settle(true)}
                    data-autofocus={focusCancel ? undefined : ''}
                >
                    {current.confirmLabel ?? 'Confirm'}
                </button>
            </div>
        </Modal>
    );
}

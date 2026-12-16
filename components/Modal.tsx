'use client';

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

// Open modals, topmost last. Only the topmost one reacts to Escape and traps focus.
const modalStack: string[] = [];
let scrollLockCount = 0;

interface ModalProps {
    onClose: () => void;
    children: ReactNode;
    /** Extra classes for the card, e.g. a width such as "max-w-sm". */
    className?: string;
    /** Use "alertdialog" for confirmations that interrupt the user. */
    role?: 'dialog' | 'alertdialog';
    /** Close when the dimmed backdrop is clicked. Off by default so forms aren't lost by accident. */
    closeOnBackdrop?: boolean;
}

/**
 * Accessible modal shell. Renders the backdrop and the `.modal-card`; put the
 * usual `.modal-header` / `.modal-title` markup inside. The first `.modal-title`
 * becomes the dialog's accessible name, Escape closes it, focus is kept inside
 * while open and returned to the trigger afterwards.
 *
 * Add `data-autofocus` to an element to focus it when the modal opens.
 */
export function Modal({ onClose, children, className = '', role = 'dialog', closeOnBackdrop = false }: ModalProps) {
    const modalId = useId();
    const cardRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        const card = cardRef.current;
        if (!card) return;

        const previouslyFocused = document.activeElement as HTMLElement | null;
        modalStack.push(modalId);

        scrollLockCount += 1;
        if (scrollLockCount === 1) document.body.style.overflow = 'hidden';

        const title = card.querySelector<HTMLElement>('.modal-title');
        if (title) {
            if (!title.id) title.id = `${modalId}-title`;
            card.setAttribute('aria-labelledby', title.id);
        }

        const autofocusTarget = card.querySelector<HTMLElement>('[data-autofocus]');
        (autofocusTarget ?? card).focus({ preventScroll: true });

        const handleKeyDown = (event: KeyboardEvent) => {
            if (modalStack[modalStack.length - 1] !== modalId) return;

            if (event.key === 'Escape') {
                event.stopPropagation();
                onCloseRef.current();
                return;
            }

            if (event.key !== 'Tab') return;

            const focusable = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE))
                .filter(element => element.offsetParent !== null || element === document.activeElement);
            if (focusable.length === 0) {
                event.preventDefault();
                card.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;

            if (event.shiftKey && (active === first || active === card)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            } else if (!card.contains(active)) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            const index = modalStack.lastIndexOf(modalId);
            if (index !== -1) modalStack.splice(index, 1);

            scrollLockCount = Math.max(0, scrollLockCount - 1);
            if (scrollLockCount === 0) document.body.style.overflow = '';

            if (previouslyFocused && document.contains(previouslyFocused)) {
                previouslyFocused.focus({ preventScroll: true });
            }
        };
    }, [modalId]);

    if (typeof document === 'undefined') return null;

    return createPortal(
        <div
            className="modal-backdrop"
            onMouseDown={(event) => {
                if (closeOnBackdrop && event.target === event.currentTarget) onCloseRef.current();
            }}
        >
            <div
                ref={cardRef}
                className={`modal-card ${className}`.trim()}
                role={role}
                aria-modal="true"
                tabIndex={-1}
            >
                {children}
            </div>
        </div>,
        document.body,
    );
}

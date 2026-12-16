'use client';

/**
 * Loads Paddle.js (v2) once and initialises it with the public client-side token.
 *
 *   NEXT_PUBLIC_PADDLE_ENV           'sandbox' (default) or 'production'
 *   NEXT_PUBLIC_PADDLE_CLIENT_TOKEN  client-side token for that environment
 */

type PaddleEvent = { name?: string; data?: unknown };

interface PaddleJs {
    Environment: { set: (env: 'sandbox' | 'production') => void };
    Initialize: (options: { token: string; eventCallback?: (event: PaddleEvent) => void }) => void;
    Checkout: {
        open: (options: {
            transactionId: string;
            settings?: { displayMode?: 'overlay'; theme?: 'light' | 'dark'; locale?: string; successUrl?: string };
        }) => void;
    };
}

declare global {
    interface Window {
        Paddle?: PaddleJs;
    }
}

let loading: Promise<PaddleJs> | null = null;
let eventHandler: ((event: PaddleEvent) => void) | null = null;

/** Paddle.js only takes one event callback at init, so pages swap the handler here. */
export function setPaddleEventHandler(handler: ((event: PaddleEvent) => void) | null) {
    eventHandler = handler;
}

export function loadPaddle(): Promise<PaddleJs> {
    if (loading) return loading;

    loading = new Promise<PaddleJs>((resolve, reject) => {
        const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
        if (!token) {
            reject(new Error('Checkout is not configured (missing Paddle client token).'));
            return;
        }

        const init = () => {
            const paddle = window.Paddle;
            if (!paddle) {
                reject(new Error('Paddle.js failed to load.'));
                return;
            }
            if (process.env.NEXT_PUBLIC_PADDLE_ENV !== 'production') paddle.Environment.set('sandbox');
            paddle.Initialize({ token, eventCallback: event => eventHandler?.(event) });
            resolve(paddle);
        };

        if (window.Paddle) {
            init();
            return;
        }

        const script = document.createElement('script');
        script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
        script.async = true;
        script.onload = init;
        script.onerror = () => {
            loading = null;
            reject(new Error('Could not load Paddle checkout. Check your connection and try again.'));
        };
        document.head.appendChild(script);
    });

    return loading;
}

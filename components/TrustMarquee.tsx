'use client';

import { useState } from 'react';
import { Check, Pause, Play } from 'lucide-react';

/**
 * Scrolling list of what FieldMetrik does. It moves for longer than 5 seconds, so it has a
 * pause button (WCAG 2.2.2). On phones and with reduced motion it is a static list instead.
 */
export function TrustMarquee({ items }: { items: string[] }) {
    const [paused, setPaused] = useState(false);

    return (
        <div className={`trust-marquee-wrap${paused ? ' is-paused' : ''}`}>
            <div className="trust-marquee">
                <ul className="trust-track">
                    {[0, 1].map((copy) =>
                        items.map((item) => (
                            <li key={`${copy}-${item}`} className="trust-chip" aria-hidden={copy === 1 ? true : undefined}>
                                <span className="trust-chip-icon" aria-hidden="true">
                                    <Check size={13} strokeWidth={3} />
                                </span>
                                {item}
                            </li>
                        )),
                    )}
                </ul>
            </div>
            <button
                type="button"
                className="trust-marquee-toggle"
                aria-pressed={paused}
                onClick={() => setPaused((current) => !current)}
            >
                {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                {paused ? 'Play' : 'Pause'}
                <span className="sr-only"> scrolling list</span>
            </button>
        </div>
    );
}

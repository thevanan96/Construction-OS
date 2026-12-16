'use client';

import { useEffect, useState } from 'react';

type TypedHeadlineProps = {
    /** First line, shown immediately in the dark text colour. */
    lead: string;
    /** Second line, typed out letter by letter in the accent gradient. */
    typed: string;
    /** Delay before typing starts, in ms. */
    startDelay?: number;
    /** Time per character, in ms. */
    speed?: number;
};

/**
 * Two-line hero headline whose second line types itself out with a blinking caret.
 *
 * - Screen readers and search engines get the full sentence via the visually hidden copy.
 * - An invisible copy of the second line reserves its space, so the page doesn't jump while typing.
 * - Users who prefer reduced motion see the full text straight away.
 */
export function TypedHeadline({ lead, typed, startDelay = 450, speed = 55 }: TypedHeadlineProps) {
    const [count, setCount] = useState(0);
    const [done, setDone] = useState(false);

    useEffect(() => {
        // With reduced motion, CSS shows the full line (the "ghost" copy) instead of typing it.
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        let index = 0;
        let timer: ReturnType<typeof setTimeout>;

        const tick = () => {
            index += 1;
            setCount(index);
            if (index < typed.length) {
                timer = setTimeout(tick, speed);
            } else {
                setDone(true);
            }
        };

        timer = setTimeout(tick, startDelay);
        return () => clearTimeout(timer);
    }, [typed, speed, startDelay]);

    return (
        <h1 className="typed-headline">
            <span className="sr-only">{`${lead} ${typed}`}</span>
            <span className="typed-headline-lead" aria-hidden="true">{lead}</span>
            <span className="typed-headline-line" aria-hidden="true">
                <span className="typed-headline-ghost">{typed}</span>
                <span className="typed-headline-typed">
                    {typed.slice(0, count)}
                    <span className={`typed-caret ${done ? 'is-done' : ''}`} />
                </span>
            </span>
        </h1>
    );
}

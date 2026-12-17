'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

type FaqItem = {
    question: string;
    answer: string;
};

export function LandingFaq({ items }: { items: FaqItem[] }) {
    const [openIndex, setOpenIndex] = useState<number | null>(0);
    const baseId = useId();

    return (
        <div className="landing-faq">
            {items.map((item, index) => {
                const isOpen = openIndex === index;
                const answerId = `${baseId}-answer-${index}`;
                return (
                    <div key={item.question} className={`landing-faq-item ${isOpen ? 'open' : ''}`}>
                        <button
                            type="button"
                            className="landing-faq-question"
                            aria-expanded={isOpen}
                            aria-controls={answerId}
                            onClick={() => setOpenIndex(isOpen ? null : index)}
                        >
                            <span>{item.question}</span>
                            <ChevronDown size={18} className="landing-faq-chevron" aria-hidden="true" />
                        </button>
                        {/* Always rendered so find-in-page and search engines see every answer. */}
                        <p id={answerId} className="landing-faq-answer" hidden={!isOpen}>
                            {item.answer}
                        </p>
                    </div>
                );
            })}
        </div>
    );
}

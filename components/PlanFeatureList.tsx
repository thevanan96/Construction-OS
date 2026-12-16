import { Check } from 'lucide-react';
import { PLANS, type PlanId } from '@/lib/plans';

const FEATURE_LINES: Record<PlanId, string[]> = {
    free: ['1 site', 'Up to 10 workers', 'Attendance', 'Email support', 'No time limit'],
    pro: ['Up to 5 sites', 'Up to 100 workers', 'Attendance', 'Wages and payments', 'Site expenses', 'Reports', 'Email and WhatsApp support'],
    business: ['Unlimited sites', 'Unlimited workers', 'Everything in Pro', 'Multiple supervisors', 'Data exports', 'Priority WhatsApp support'],
};

export function PlanFeatureList({ plan }: { plan: PlanId }) {
    return (
        <ul className="pricing-feature-list plan-feature-list" aria-label={`${PLANS[plan].name} plan includes`}>
            {FEATURE_LINES[plan].map(line => (
                <li key={line}>
                    <Check size={16} aria-hidden="true" />
                    <span>{line}</span>
                </li>
            ))}
        </ul>
    );
}

/**
 * Plan-limit feedback. The database refuses writes above the plan (v12_billing.sql) with a
 * hint like "plan_limit:sites:free"; this module recognises those errors and asks the
 * <LimitHost /> in the root layout to show the "limit reached → Upgrade" dialog.
 * UI code can also call showLimitReached() before even trying a write.
 */
import { toast } from './feedback';
import type { LimitKind, PlanId } from './plans';

export interface LimitReachedEvent {
    kind: LimitKind;
    plan?: PlanId;
    message?: string;
}

type Listener = (event: LimitReachedEvent) => void;
const listeners = new Set<Listener>();

export function showLimitReached(event: LimitReachedEvent) {
    if (listeners.size === 0) {
        toast.error('Plan limit reached', { description: event.message });
        return;
    }
    listeners.forEach(listener => listener(event));
}

export function subscribeToLimits(listener: Listener) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

const KINDS = new Set<LimitKind>(['sites', 'workers', 'attendance', 'wages', 'expenses', 'reports', 'exports', 'supervisors']);
const PLAN_IDS = new Set<PlanId>(['free', 'pro', 'business']);

type MaybeDbError = { message?: string; hint?: string | null } | null | undefined;

export function planLimitFromError(error: MaybeDbError): LimitReachedEvent | null {
    const hint = error?.hint;
    if (!hint || !hint.startsWith('plan_limit:')) return null;
    const [, kind, plan] = hint.split(':');
    if (!KINDS.has(kind as LimitKind)) return null;
    return {
        kind: kind as LimitKind,
        plan: PLAN_IDS.has(plan as PlanId) ? (plan as PlanId) : undefined,
        message: error?.message,
    };
}

/** What went wrong with a save, in plain words. The technical message belongs in the console. */
export function describeWriteError(error: MaybeDbError): string {
    const isConnectionProblem = (typeof navigator !== 'undefined' && !navigator.onLine)
        || /failed to fetch|networkerror|load failed|fetch failed|timeout|timed out|abort/i.test(error?.message ?? '');
    return isConnectionProblem
        ? "We couldn't reach the server. Check your internet connection, then try again."
        : "The server didn't accept this change. Please try again in a moment.";
}

/** Shows the limit dialog for plan-limit errors, otherwise an ordinary error toast. */
export function reportWriteError(title: string, error: MaybeDbError) {
    const limit = planLimitFromError(error);
    if (limit) {
        showLimitReached(limit);
        return;
    }
    toast.error(title, { description: describeWriteError(error) });
}

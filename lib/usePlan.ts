'use client';

import { useApp } from './store';
import { showLimitReached } from './limits';
import { PLANS, planHasFeature, type PlanFeature } from './plans';

/**
 * Plan checks for the UI. These only decide what to show and when to open the
 * "limit reached" dialog early; the database enforces the real limits (v12_billing.sql).
 */
export function usePlan() {
    const { entitlements, sites, employees } = useApp();
    const plan = entitlements.plan;
    const def = PLANS[plan];

    const openSites = sites.filter(site => site.status !== 'completed').length;
    const activeWorkers = employees.filter(employee => employee.active).length;

    const can = (feature: PlanFeature) => planHasFeature(plan, feature);

    /** Returns true if allowed; otherwise opens the upgrade dialog and returns false. */
    const guardFeature = (feature: PlanFeature) => {
        if (can(feature)) return true;
        showLimitReached({ kind: feature, plan });
        return false;
    };

    const guardNewSite = () => {
        if (def.maxSites === null || openSites < def.maxSites) return true;
        showLimitReached({ kind: 'sites', plan });
        return false;
    };

    const guardNewWorker = () => {
        if (def.maxWorkers === null || activeWorkers < def.maxWorkers) return true;
        showLimitReached({ kind: 'workers', plan });
        return false;
    };

    return { plan, def, entitlements, openSites, activeWorkers, can, guardFeature, guardNewSite, guardNewWorker };
}

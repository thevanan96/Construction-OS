'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/lib/store';
import { usePlan } from '@/lib/usePlan';
import { PlanNotice } from '@/components/PlanNotice';
import { LoadNotice } from '@/components/LoadNotice';
import { BadgeDollarSign, CalendarDays, Clock, Download, FileText, Package, Printer, Target, Users } from 'lucide-react';
import { calculateAttendanceSegmentCosts } from '@/lib/salary';
import { downloadCSV } from '@/lib/exportUtils';
import { formatExpenseCategoryLabel, Site } from '@/lib/types';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate, getMonthRange, getSriLankaDate } from '@/lib/dateUtils';

const CLOSE_TO_BUDGET_PERCENT = 85;

/** Works on whole rupees, so the label always agrees with the amounts on the card. */
function getBudgetStatus(budget: number, actual: number) {
    if (actual > budget) return { label: 'Over Budget', badge: 'status-badge-danger', tone: 'danger' } as const;
    if (actual === budget) return { label: 'Budget Used Up', badge: 'budget-badge-close', tone: 'close' } as const;
    if ((actual / budget) * 100 >= CLOSE_TO_BUDGET_PERCENT) {
        return { label: 'Close to Budget', badge: 'budget-badge-close', tone: 'close' } as const;
    }
    return { label: 'On Track', badge: 'status-badge-success', tone: 'ok' } as const;
}

const BUDGET_AMOUNT_CLASS = {
    danger: 'budget-amount-over',
    close: 'budget-amount-close',
    ok: 'budget-amount-ok',
};
const BUDGET_BAR_CLASS = { danger: 'progress-fill-danger', close: 'progress-fill-close', ok: '' };

const MIN_DATE = '2000-01-01';
const MAX_DATE = '2099-12-31';
/** While a year is being typed the browser reports years like 0002, so those count as unfinished. */
const isFinishedDate = (value: string) => value.length === 10 && value >= MIN_DATE && value <= MAX_DATE;

type Period = 'month' | 'last' | 'all' | 'custom';
interface ReportFilters {
    /** A site id, '' for all sites, or NO_SITE. */
    site: string;
    period: Period;
    /** Only used when the period is 'custom'. */
    from: string;
    to: string;
}

const NO_SITE = 'none';
const SITE_STATUS_NOTE: Record<string, string> = { completed: 'Completed', 'on-hold': 'On hold' };

function readFilters(params: { get: (name: string) => string | null }): ReportFilters {
    const period = params.get('period');
    return {
        site: params.get('site') ?? '',
        period: period === 'last' || period === 'all' || period === 'custom' ? period : 'month',
        from: params.get('from') ?? '',
        to: params.get('to') ?? '',
    };
}

/** Keeps the choices in the address, so they survive a refresh. */
function rememberFilters({ site, period, from, to }: ReportFilters) {
    const params = new URLSearchParams();
    if (site) params.set('site', site);
    if (period !== 'month') params.set('period', period);
    if (period === 'custom') {
        if (from) params.set('from', from);
        if (to) params.set('to', to);
    }
    const query = params.toString();
    window.history.replaceState(null, '', query ? `/reports?${query}` : '/reports');
}

function getShareText(amount: number, total: number) {
    if (total <= 0 || amount <= 0) return '0%';
    const percent = (amount / total) * 100;
    return percent < 1 ? 'Under 1%' : `${Math.round(percent)}%`;
}

/** Adds up amounts by key. */
function sumBy<T>(items: T[], getKey: (item: T) => string, getAmount: (item: T) => number) {
    const totals = new Map<string, number>();
    items.forEach(item => totals.set(getKey(item), (totals.get(getKey(item)) ?? 0) + getAmount(item)));
    return totals;
}

export default function ReportsPage() {
    return (
        <Suspense>
            <Reports />
        </Suspense>
    );
}

function Reports() {
    const { employees, attendance, expenses, sites, costsStatus, user } = useApp();
    const { guardFeature, can } = usePlan();
    const searchParams = useSearchParams();
    const [filters, setFilters] = useState(() => readFilters(searchParams));

    const updateFilters = (changes: Partial<ReportFilters>) => {
        const next = { ...filters, ...changes };
        setFilters(next);
        rememberFilters(next);
    };

    const hasCosts = costsStatus === 'ready' || costsStatus === 'stale';
    const siteNames = new Map(sites.map(site => [site.id, site.name]));
    const siteKey = (siteId: string | undefined | null) => siteId && siteNames.has(siteId) ? siteId : NO_SITE;
    // A remembered site may have been removed since.
    const reportSite = hasCosts && filters.site !== NO_SITE && !siteNames.has(filters.site) ? '' : filters.site;
    const isInSite = (siteId: string | undefined | null) => !reportSite || siteKey(siteId) === reportSite;

    // Cost each worker's whole day first, then share it between sites. Costing one site's
    // hours alone would treat part of a split day as a full day of its own.
    const labourLines = useMemo(() => {
        const byEmployee = new Map<string, typeof attendance>();
        attendance.forEach(record => {
            const records = byEmployee.get(record.employeeId);
            if (records) records.push(record);
            else byEmployee.set(record.employeeId, [record]);
        });
        return employees.flatMap(employee =>
            calculateAttendanceSegmentCosts(employee, byEmployee.get(employee.id) ?? [])
                .filter(({ hours }) => hours > 0)
                .map(({ record, hours, cost }) => ({ employee, siteId: record.site, date: record.date, hours, cost })));
    }, [employees, attendance]);

    const siteLabour = labourLines.filter(line => isInSite(line.siteId));
    const siteExpenses = expenses.filter(expense => isInSite(expense.siteId));

    const getPeriodRange = () => {
        if (filters.period === 'month') return getMonthRange();
        if (filters.period === 'last') return getMonthRange(-1);
        if (filters.period === 'custom') return { start: filters.from, end: filters.to };
        const dates = [...siteLabour, ...siteExpenses].map(item => item.date.slice(0, 10)).sort();
        return { start: dates[0] ?? '', end: dates[dates.length - 1] ?? '' };
    };
    const { start: reportStart, end: reportEnd } = getPeriodRange();
    const isAllTime = filters.period === 'all';
    const hasPeriod = isAllTime || (isFinishedDate(reportStart) && isFinishedDate(reportEnd));
    const isPeriodReversed = !isAllTime && hasPeriod && reportStart > reportEnd;

    const siteActuals = sumBy(labourLines, line => siteKey(line.siteId), line => line.cost);
    expenses.forEach(expense => {
        const key = siteKey(expense.siteId);
        siteActuals.set(key, (siteActuals.get(key) ?? 0) + expense.amount);
    });
    const hasNoSiteCosts = siteActuals.has(NO_SITE);

    const budgetRows = sites
        .filter((s): s is Site & { budget: number } => s.budget !== undefined && s.budget > 0)
        .map(site => {
            const budget = Math.round(site.budget);
            const actual = Math.round(siteActuals.get(site.id) ?? 0);
            const percentUsed = budget > 0 ? (actual / budget) * 100 : 0;
            return {
                site,
                budget,
                actual,
                variance: budget - actual,
                percentUsed,
                // Never round to 100% while money is left, or down to 100% once it is overspent.
                percentLabel: actual > budget ? Math.ceil(percentUsed) : Math.floor(percentUsed),
                status: getBudgetStatus(budget, actual)
            };
        })
        .filter(row => !reportSite || row.site.id === reportSite)
        .sort((a, b) => b.percentUsed - a.percentUsed);

    const calculateReport = () => {
        if (!hasCosts || !hasPeriod || isPeriodReversed) return null;

        const isInPeriod = (date: string) => isAllTime || (date.slice(0, 10) >= reportStart && date.slice(0, 10) <= reportEnd);
        const labour = siteLabour.filter(line => isInPeriod(line.date));
        const expenseRows = siteExpenses.filter(expense => isInPeriod(expense.date)).sort((a, b) => b.amount - a.amount);

        const employeeCosts = new Map<string, { id: string; name: string; hours: number; cost: number }>();
        labour.forEach(({ employee, hours, cost }) => {
            const row = employeeCosts.get(employee.id) ?? { id: employee.id, name: employee.name, hours: 0, cost: 0 };
            row.hours += hours;
            row.cost += cost;
            employeeCosts.set(employee.id, row);
        });
        const rows = [...employeeCosts.values()].sort((a, b) => b.cost - a.cost);
        const totalCost = rows.reduce((sum, item) => sum + item.cost, 0);
        const totalHours = rows.reduce((sum, item) => sum + item.hours, 0);
        const totalExpenses = expenseRows.reduce((sum, e) => sum + e.amount, 0);

        const labourBySite = sumBy(labour, line => siteKey(line.siteId), line => line.cost);
        const expensesBySite = sumBy(expenseRows, expense => siteKey(expense.siteId), expense => expense.amount);
        const siteRows = [...new Set([...labourBySite.keys(), ...expensesBySite.keys()])]
            .map(id => {
                const labourCost = labourBySite.get(id) ?? 0;
                const expenseCost = expensesBySite.get(id) ?? 0;
                return { id, name: siteNames.get(id) ?? 'No site', labour: labourCost, expenses: expenseCost, total: labourCost + expenseCost };
            })
            .sort((a, b) => Number(a.id === NO_SITE) - Number(b.id === NO_SITE) || b.total - a.total);

        const typeRows = [
            { name: 'Labour', amount: totalCost },
            ...[...sumBy(expenseRows, expense => formatExpenseCategoryLabel(expense.category), expense => expense.amount)]
                .map(([name, amount]) => ({ name, amount }))
                .sort((a, b) => b.amount - a.amount),
        ];

        return { total: totalCost + totalExpenses, totalCost, rows, totalHours, expenseRows, totalExpenses, siteRows, typeRows };
    };

    const reportData = calculateReport();
    const selectedSiteName = !reportSite ? 'All sites' : reportSite === NO_SITE ? 'No site' : siteNames.get(reportSite) ?? 'Selected site';
    const periodText = reportStart && reportEnd ? `${formatDisplayDate(reportStart)} to ${formatDisplayDate(reportEnd)}` : 'No records yet';
    const periodOptions: { value: Period; label: string }[] = [
        { value: 'month', label: 'This month' },
        { value: 'last', label: 'Last month' },
        { value: 'all', label: reportSite && reportSite !== NO_SITE ? 'Whole job' : 'All time' },
    ];
    const siteSlug = selectedSiteName.replace(/\s+/g, '-').toLowerCase();
    const getExportName = (kind: string) => {
        return `${kind}-report_${siteSlug}_${reportStart && reportEnd ? `${reportStart}_to_${reportEnd}` : 'all-time'}.csv`;
    };

    const handleExportCSV = () => {
        if (!guardFeature('exports')) return;
        if (!reportData) return;

        const rows: (string | number)[][] = reportData.rows.map(item => [
            item.name,
            item.hours.toFixed(1),
            item.cost.toFixed(2),
        ]);
        rows.push(['Total', reportData.totalHours.toFixed(1), reportData.totalCost.toFixed(2)]);

        downloadCSV(
            getExportName('labour'),
            ['Employee', 'Total Hours', 'Labour Cost'],
            rows
        );
    };

    const handleExportExpensesCSV = () => {
        if (!guardFeature('exports')) return;
        if (!reportData) return;

        const rows: (string | number)[][] = reportData.expenseRows.map(expense => [
            expense.date.split('T')[0],
            siteNames.get(expense.siteId) ?? 'No site',
            formatExpenseCategoryLabel(expense.category),
            expense.description,
            expense.vendor || '',
            expense.amount.toFixed(2),
            expense.notes || '',
        ]);
        rows.push(['', '', '', '', 'Total', reportData.totalExpenses.toFixed(2), '']);

        downloadCSV(
            getExportName('expense'),
            ['Date', 'Site', 'Category', 'Description', 'Vendor', 'Amount', 'Notes'],
            rows
        );
    };

    const handleExportBudgetsCSV = () => {
        if (!guardFeature('exports')) return;

        downloadCSV(
            `budget-report_${siteSlug}_${getSriLankaDate()}.csv`,
            ['Site', 'Site Status', 'Budget', 'Actual', 'Remaining', 'Budget Used %', 'Budget Status'],
            budgetRows.map(row => [
                row.site.name,
                SITE_STATUS_NOTE[row.site.status ?? 'active'] ?? 'Active',
                row.budget,
                row.actual,
                row.variance,
                row.percentLabel,
                row.status.label,
            ])
        );
    };

    if (!can('reports')) {
        return (
            <div className="shell reports-page">
                <div className="page-header reports-header">
                    <div>
                        <div className="page-kicker">Analysis</div>
                        <h1 className="page-title">Reports</h1>
                        <p className="page-subtitle">Labour and expense costs by site and date range.</p>
                    </div>
                </div>
                <PlanNotice feature="reports" />
            </div>
        );
    }

    const budgetPanel = (
        <div className="panel reports-breakdown-panel">
            <div className="section-header mb-4">
                <div>
                    <h2 className="text-xl font-bold">Budget vs Actual</h2>
                    <p className="page-subtitle">Everything spent since the job started, whatever dates you choose above.</p>
                </div>
                <div className="flex items-center gap-3">
                    <button type="button" className="btn btn-outline btn-sm" onClick={handleExportBudgetsCSV} disabled={budgetRows.length === 0}>
                        <Download size={16} />
                        Export CSV
                    </button>
                    <div className="soft-icon warning">
                        <Target size={20} />
                    </div>
                </div>
            </div>

            {budgetRows.length === 0 ? (
                <div className="empty-state">
                    <div>
                        <Target size={44} className="mx-auto" />
                        <h3>{reportSite ? `${selectedSiteName} has no budget` : 'No site budgets set'}</h3>
                        <p>
                            {reportSite
                                ? 'Add a budget to this site to compare it with what you have spent.'
                                : 'Add a budget to a site to compare it with what you have spent.'}
                        </p>
                        <Link href="/sites" className="btn btn-outline btn-sm mt-4">Go to Sites</Link>
                    </div>
                </div>
            ) : (
                <div className="budget-vs-actual-grid">
                    {budgetRows.map(row => {
                        const { label, badge, tone } = row.status;
                        const statusNote = SITE_STATUS_NOTE[row.site.status ?? 'active'];
                        return (
                            <div key={row.site.id} className="budget-vs-actual-card">
                                <div className="budget-vs-actual-header">
                                    <span className="budget-vs-actual-site-name">
                                        {row.site.name}
                                        {statusNote && <small>{statusNote}</small>}
                                    </span>
                                    <span className={`status-badge ${badge}`}>{label}</span>
                                </div>
                                <div className="budget-vs-actual-figures">
                                    <div>
                                        <span>Budget</span>
                                        <strong>{formatCurrency(row.budget)}</strong>
                                    </div>
                                    <div>
                                        <span>Actual</span>
                                        <strong>{formatCurrency(row.actual)}</strong>
                                    </div>
                                    <div>
                                        <span>{tone === 'danger' ? 'Over by' : 'Remaining'}</span>
                                        <strong className={BUDGET_AMOUNT_CLASS[tone]}>
                                            {formatCurrency(Math.abs(row.variance))}
                                        </strong>
                                    </div>
                                </div>
                                <div className="progress-track">
                                    <div
                                        className={`progress-fill ${BUDGET_BAR_CLASS[tone]}`}
                                        style={{ width: `${Math.min(row.percentUsed, 100)}%` }}
                                    />
                                </div>
                                <span className="budget-vs-actual-percent">{row.percentLabel}% of budget used</span>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );

    return (
        <div className="shell reports-page">
            <div className="page-header reports-header">
                <div>
                    <div className="page-kicker">Analysis</div>
                    <p className="reports-print-company">{user?.companyName}</p>
                    <h1 className="page-title">Reports</h1>
                    <p className="page-subtitle reports-screen-only">See what each site costs in labour and expenses.</p>
                </div>
                <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={!reportData}>
                    <Printer size={18} />
                    Print
                </button>
            </div>

            <LoadNotice
                status={costsStatus}
                loading="Loading your costs…"
                failed="Your costs couldn't load, so no totals are shown. Your records are still saved. Check your internet connection, then press Retry."
                stale="Couldn't refresh. These figures are from the last time your costs loaded, so newer records may be missing."
            />

            <div className="panel reports-filter-panel mb-8">
                <div className="reports-filter-grid">
                    <div>
                        <label className="label" htmlFor="report-site">Site</label>
                        <select
                            id="report-site"
                            className="input w-full"
                            value={reportSite}
                            onChange={(e) => updateFilters({ site: e.target.value })}
                        >
                            <option value="">All Sites</option>
                            {sites.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                            {(hasNoSiteCosts || reportSite === NO_SITE) && <option value={NO_SITE}>No site</option>}
                        </select>
                    </div>
                    <div role="group" aria-labelledby="report-period">
                        <span id="report-period" className="label">Period</span>
                        <div className="site-filter-tabs reports-period-tabs">
                            {periodOptions.map(option => (
                                <button
                                    key={option.value}
                                    type="button"
                                    className={`site-filter-tab ${filters.period === option.value ? 'active' : ''}`}
                                    aria-pressed={filters.period === option.value}
                                    onClick={() => updateFilters({ period: option.value })}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="label" htmlFor="report-start">Start Date</label>
                        <input
                            id="report-start"
                            aria-invalid={isPeriodReversed}
                            aria-describedby="report-date-error"
                            type="date"
                            min={MIN_DATE}
                            max={MAX_DATE}
                            className="input w-full"
                            value={reportStart}
                            onChange={(e) => updateFilters({ period: 'custom', from: e.target.value, to: reportEnd })}
                        />
                    </div>
                    <div>
                        <label className="label" htmlFor="report-end">End Date</label>
                        <input
                            id="report-end"
                            aria-invalid={isPeriodReversed}
                            aria-describedby="report-date-error"
                            type="date"
                            min={MIN_DATE}
                            max={MAX_DATE}
                            className="input w-full"
                            value={reportEnd}
                            onChange={(e) => updateFilters({ period: 'custom', from: reportStart, to: e.target.value })}
                        />
                    </div>
                </div>
                <p id="report-date-error" className="site-field-error" role="alert">
                    {isPeriodReversed ? 'The start date is after the end date. Change one of them to see the report.' : ''}
                </p>
            </div>

            {hasCosts && (<>
            {reportData ? (
                <div className="reports-results">
                    <div className="reports-summary-panel mb-8">
                        <div>
                            <p>Total Cost</p>
                            <strong>{formatCurrency(reportData.total)}</strong>
                            <span>{selectedSiteName} · {periodText}</span>
                        </div>
                        <div className="reports-summary-grid">
                            <div>
                                <BadgeDollarSign size={18} />
                                <span>Labour Cost</span>
                                <strong>{formatCurrency(reportData.totalCost)}</strong>
                            </div>
                            <div>
                                <Package size={18} />
                                <span>Expenses</span>
                                <strong>{formatCurrency(reportData.totalExpenses)}</strong>
                            </div>
                            <div>
                                <Clock size={18} />
                                <span>Hours</span>
                                <strong>{reportData.totalHours.toFixed(1)}</strong>
                            </div>
                            <div>
                                <Users size={18} />
                                <span>Workers</span>
                                <strong>{reportData.rows.length}</strong>
                            </div>
                        </div>
                    </div>

                    <div className="reports-split mb-8">
                        {!reportSite && (
                            <div className="panel reports-breakdown-panel">
                                <h2 className="text-xl font-bold">Cost by Site</h2>
                                <p className="page-subtitle reports-screen-only mb-4">Choose a site name to see only that site.</p>
                                <div className="table-container reports-table-container">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Site</th>
                                                <th className="text-right">Labour</th>
                                                <th className="text-right">Expenses</th>
                                                <th className="text-right">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {reportData.siteRows.map(row => (
                                                <tr key={row.id} className="reports-table-row">
                                                    <td data-label="Site">
                                                        <button type="button" className="reports-site-link" onClick={() => updateFilters({ site: row.id })}>{row.name}</button>
                                                    </td>
                                                    <td data-label="Labour" className="reports-amount">{formatCurrency(row.labour)}</td>
                                                    <td data-label="Expenses" className="reports-amount">{formatCurrency(row.expenses)}</td>
                                                    <td data-label="Total" className="reports-amount reports-amount-total">{formatCurrency(row.total)}</td>
                                                </tr>
                                            ))}
                                            {reportData.siteRows.length === 0 && (
                                                <tr>
                                                    <td colSpan={4} className="reports-no-rows">No costs in this period.</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                                {reportData.siteRows.some(row => row.id === NO_SITE) && (
                                    <p className="reports-note">&ldquo;No site&rdquo; is work or expenses saved without a site.</p>
                                )}
                            </div>
                        )}
                        <div className="panel reports-breakdown-panel">
                            <div className="section-header mb-4">
                                <div>
                                    <h2 className="text-xl font-bold">Cost by Type</h2>
                                    <p className="page-subtitle">{selectedSiteName}</p>
                                </div>
                                {reportSite && (
                                    <button type="button" className="btn btn-outline btn-sm" onClick={() => updateFilters({ site: '' })}>Show all sites</button>
                                )}
                            </div>
                            <div className="table-container reports-table-container">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Type</th>
                                            <th className="text-right">Share</th>
                                            <th className="text-right">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportData.typeRows.map((row, index) => (
                                            <tr key={index === 0 ? 'labour-cost' : `expense-${row.name}`} className="reports-table-row">
                                                <td data-label="Type" className="reports-name">{row.name}</td>
                                                <td data-label="Share" className="reports-amount">{getShareText(row.amount, reportData.total)}</td>
                                                <td data-label="Amount" className="reports-amount reports-amount-total">{formatCurrency(row.amount)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        {reportSite && reportSite !== NO_SITE && budgetPanel}
                    </div>

                    {!reportSite && <div className="mb-8">{budgetPanel}</div>}

                    <div className="panel reports-breakdown-panel">
                        <div className="section-header mb-4">
                            <div>
                                <h2 className="text-xl font-bold">Labour by Employee</h2>
                                <p className="page-subtitle">Highest cost first.</p>
                            </div>
                            <div className="flex items-center gap-3">
                                <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCSV} disabled={reportData.rows.length === 0}>
                                    <Download size={16} />
                                    Export CSV
                                </button>
                                <div className="soft-icon primary">
                                    <FileText size={20} />
                                </div>
                            </div>
                        </div>

                        <div className="table-container reports-table-container reports-table-narrow">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th className="text-right">Total Hours</th>
                                        <th className="text-right">Labour Cost</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.rows
                                        .map(item => (
                                            <tr key={item.id} className="reports-table-row">
                                                <td data-label="Employee" className="reports-name">{item.name}</td>
                                                <td data-label="Total Hours" className="reports-amount">{item.hours.toFixed(1)}</td>
                                                <td data-label="Labour Cost" className="reports-amount reports-amount-total">{formatCurrency(item.cost)}</td>
                                            </tr>
                                        ))}
                                    {reportData.rows.length === 0 && (
                                        <tr>
                                            <td colSpan={3} className="reports-no-rows">No work records found for this period.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="panel reports-breakdown-panel mt-8">
                        <div className="section-header mb-4">
                            <div>
                                <h2 className="text-xl font-bold">Expenses</h2>
                                <p className="page-subtitle">Highest amount first.</p>
                            </div>
                            <div className="flex items-center gap-3">
                                <button type="button" className="btn btn-outline btn-sm" onClick={handleExportExpensesCSV} disabled={reportData.expenseRows.length === 0}>
                                    <Download size={16} />
                                    Export CSV
                                </button>
                                <div className="soft-icon primary">
                                    <Package size={20} />
                                </div>
                            </div>
                        </div>

                        <div className="table-container reports-table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Date</th>
                                        {!reportSite && <th>Site</th>}
                                        <th>Category</th>
                                        <th>Description</th>
                                        <th className="text-right">Amount</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.expenseRows.map(expense => (
                                        <tr key={expense.id} className="reports-table-row">
                                            <td data-label="Date" className="reports-date">{formatDisplayDate(expense.date.split('T')[0])}</td>
                                            {!reportSite && <td data-label="Site" className="reports-name">{siteNames.get(expense.siteId) ?? 'No site'}</td>}
                                            <td data-label="Category" className="reports-category">{formatExpenseCategoryLabel(expense.category)}</td>
                                            <td data-label="Description" className="reports-name">{expense.description}</td>
                                            <td data-label="Amount" className="reports-amount reports-amount-total">{formatCurrency(expense.amount)}</td>
                                        </tr>
                                    ))}
                                    {reportData.expenseRows.length === 0 && (
                                        <tr>
                                            <td colSpan={reportSite ? 4 : 5} className="reports-no-rows">No expenses recorded for this period.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            ) : (<>
                {!isPeriodReversed && <div className="empty-state mb-8">
                    <div>
                        <CalendarDays size={44} className="mx-auto" />
                        <h3>{reportStart && reportEnd ? 'Check the year' : 'Select a date range'}</h3>
                        <p>
                            {reportStart && reportEnd
                                ? 'Use dates between 2000 and 2099 to see the report.'
                                : 'Choose a period, or a start and end date, to see the report.'}
                        </p>
                    </div>
                </div>}
                {reportSite !== NO_SITE && budgetPanel}
            </>)}
            </>)}
        </div>
    );
}

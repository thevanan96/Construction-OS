'use client';

import Link from 'next/link';
import { useState, type ElementType } from 'react';
import { useApp } from '@/lib/store';
import { AlertTriangle, Banknote, Building, CalendarCheck, CheckCircle2, Clock, FileText, HandCoins, Receipt, RefreshCw, UserCheck, UserPlus, Users, Wallet } from 'lucide-react';
import { calculateAttendanceRecordsEarnings, getAttendanceHours } from '@/lib/salary';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate, getSriLankaDate } from '@/lib/dateUtils';

export default function DashboardPage() {
  const {
    employees, attendance, payments, sites, materials, materialTransactions,
    isOffline, dataLoadedAt, dataLoadFailed, reloadData,
  } = useApp();
  const [isRetrying, setIsRetrying] = useState(false);
  // Only treat figures as trustworthy once every table has loaded from the server.
  const dataConfirmed = dataLoadedAt !== null && !dataLoadFailed;
  const loadedAtLabel = dataLoadedAt
    ? dataLoadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' })
    : null;

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await reloadData();
    } finally {
      setIsRetrying(false);
    }
  };

  const today = getSriLankaDate();
  const todaysAttendance = attendance.filter((record) => record.date === today);
  const activeEmployeeRecords = employees.filter((employee) => employee.active);
  const employeeDayStats = activeEmployeeRecords.map((employee) => {
    const records = todaysAttendance.filter((record) => record.employeeId === employee.id);
    const hours = records.reduce((sum, record) => sum + getAttendanceHours(record), 0);
    const hasAbsentOnly = records.length > 0 && records.every((record) => record.status === 'absent');
    return { employee, hours, hasAbsentOnly, marked: records.length > 0 };
  });
  const presentToday = employeeDayStats.filter((item) => item.hours >= 10.5).length;
  const halfDayToday = employeeDayStats.filter((item) => item.hours > 0 && item.hours < 10.5).length;
  const absentWorkers = employeeDayStats.filter((item) => item.hasAbsentOnly).map((item) => item.employee);
  const absentToday = absentWorkers.length;
  const totalHoursToday = todaysAttendance.reduce((sum, record) => sum + getAttendanceHours(record), 0);
  const markedToday = employeeDayStats.filter((item) => item.marked).length;
  const notMarkedToday = Math.max(0, activeEmployeeRecords.length - markedToday);
  const attendanceCompletion = activeEmployeeRecords.length
    ? Math.round((markedToday / activeEmployeeRecords.length) * 100)
    : 0;
  // Per-worker balances, worked out the same way as the Payments page (earned − paid).
  const workerBalances = employees.map((employee) => {
    const earned = calculateAttendanceRecordsEarnings(
      employee,
      attendance.filter((record) => record.employeeId === employee.id),
    );
    const paid = payments
      .filter((payment) => payment.employeeId === employee.id)
      .reduce((sum, payment) => sum + payment.amount, 0);
    return { employee, earned, paid, balance: earned - paid };
  });
  const totalEarnings = workerBalances.reduce((sum, item) => sum + item.earned, 0);
  const totalPaid = workerBalances.reduce((sum, item) => sum + item.paid, 0);
  const workersOwed = workerBalances
    .filter((item) => item.balance > 0.5)
    .sort((a, b) => b.balance - a.balance);
  const workersPaidAhead = workerBalances
    .filter((item) => item.balance < -0.5)
    .sort((a, b) => a.balance - b.balance);
  // Money you still owe workers — overpaid workers no longer cancel this out.
  const youOwe = workersOwed.reduce((sum, item) => sum + item.balance, 0);
  // Paid out ahead of work done (e.g. advances not yet worked off).
  const paidAhead = workersPaidAhead.reduce((sum, item) => sum - item.balance, 0);

  const lowStockMaterials = materials.filter((material) => {
    const onHand = materialTransactions
      .filter((transaction) => transaction.materialId === material.id)
      .reduce((sum, transaction) => sum + transaction.quantity, 0);
    return onHand <= material.reorderPoint;
  });
  const activeSiteRecords = sites.filter((site) => (site.status || 'active') === 'active');
  const onHoldSites = sites.filter((site) => site.status === 'on-hold').length;
  const activeSites = activeSiteRecords.length;
  const activeEmployees = activeEmployeeRecords.length;
  const hasActiveWorkers = activeEmployees > 0;
  const sitePulseRows = activeSiteRecords.slice(0, 4).map((site) => {
    const records = todaysAttendance.filter((record) => record.site === site.id);
    const workers = new Set(records.map((record) => record.employeeId)).size;
    const hours = records.reduce((sum, record) => sum + getAttendanceHours(record), 0);

    return { site, workers, hours };
  });
  const sitesWithoutAttendance = markedToday > 0
    ? activeSiteRecords.filter((site) => !todaysAttendance.some((record) => record.site === site.id))
    : [];

  type AttentionItem = { key: string; label: string; detail: string; value: string | number; href: string; tone: 'warning' | 'danger' | 'info' };
  const needsAttention: AttentionItem[] = [];

  if (notMarkedToday > 0) {
    needsAttention.push({
      key: 'unmarked',
      label: 'Attendance not marked',
      detail: `${markedToday} of ${activeEmployees} active workers marked today`,
      value: notMarkedToday,
      href: '/attendance',
      tone: 'warning',
    });
  }
  if (absentToday > 0) {
    const names = absentWorkers.slice(0, 2).map((employee) => employee.name).join(', ');
    const more = absentToday > 2 ? ` +${absentToday - 2} more` : '';
    needsAttention.push({
      key: 'absent',
      label: 'Absent today',
      detail: `${names}${more}`,
      value: absentToday,
      href: '/attendance',
      tone: 'danger',
    });
  }
  const owedShown = 3;
  workersOwed.slice(0, owedShown).forEach((item) => {
    needsAttention.push({
      key: `owed-${item.employee.id}`,
      label: `You owe ${item.employee.name}`,
      detail: `Earned ${formatCurrency(item.earned)} · paid ${formatCurrency(item.paid)}`,
      value: formatCurrency(item.balance),
      href: '/salary',
      tone: 'danger',
    });
  });
  if (workersOwed.length > owedShown) {
    const hidden = workersOwed.slice(owedShown);
    const hiddenTotal = hidden.reduce((sum, item) => sum + item.balance, 0);
    needsAttention.push({
      key: 'owed-more',
      label: `${hidden.length} more worker${hidden.length === 1 ? '' : 's'} owed`,
      detail: 'See every balance on Payments',
      value: formatCurrency(hiddenTotal),
      href: '/salary',
      tone: 'danger',
    });
  }
  if (workersPaidAhead.length > 0) {
    const names = workersPaidAhead.slice(0, 2).map((item) => item.employee.name).join(', ');
    const more = workersPaidAhead.length > 2 ? ` +${workersPaidAhead.length - 2} more` : '';
    needsAttention.push({
      key: 'paid-ahead',
      label: `${workersPaidAhead.length} worker${workersPaidAhead.length === 1 ? '' : 's'} paid ahead of work`,
      detail: `${names}${more} — advances not yet worked off`,
      value: formatCurrency(paidAhead),
      href: '/salary',
      tone: 'info',
    });
  }
  if (lowStockMaterials.length > 0) {
    const names = lowStockMaterials.slice(0, 2).map((material) => material.name).join(', ');
    const more = lowStockMaterials.length > 2 ? ` +${lowStockMaterials.length - 2} more` : '';
    needsAttention.push({
      key: 'low-stock',
      label: 'Materials at or below reorder level',
      detail: `${names}${more}`,
      value: lowStockMaterials.length,
      href: '/materials',
      tone: 'warning',
    });
  }
  if (sitesWithoutAttendance.length > 0) {
    const names = sitesWithoutAttendance.slice(0, 2).map((site) => site.name).join(', ');
    const more = sitesWithoutAttendance.length > 2 ? ` +${sitesWithoutAttendance.length - 2} more` : '';
    needsAttention.push({
      key: 'quiet-sites',
      label: 'Active sites with no attendance today',
      detail: `${names}${more}`,
      value: sitesWithoutAttendance.length,
      href: '/attendance',
      tone: 'info',
    });
  }

  const quickActions = [
    { href: '/attendance', label: 'Mark attendance', icon: CalendarCheck, primary: true },
    { href: '/salary', label: 'Pay worker', icon: HandCoins },
    { href: '/expenses', label: 'Add expense', icon: Receipt },
    { href: '/employees', label: 'Add worker', icon: UserPlus },
  ];

  return (
    <div className="shell dashboard-page">
      <header className="page-header dashboard-header">
        <div>
          <div className="page-kicker">Today&apos;s operations</div>
          <h1 className="page-title">Workforce overview</h1>
          <p className="page-subtitle">Track attendance completion, active sites, and payment exposure for {formatDisplayDate(today)}.</p>
          <p className="dashboard-freshness" aria-live="polite">
            {dataConfirmed
              ? `${isOffline ? 'Offline · showing figures loaded at' : 'Figures loaded at'} ${loadedAtLabel}`
              : dataLoadedAt
                ? `Last full load at ${loadedAtLabel} · latest refresh failed`
                : 'Figures not loaded from the server yet'}
          </p>
        </div>
      </header>

      {!dataConfirmed && (
        <div className="plan-alert plan-alert-danger dashboard-load-alert" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>
            {isOffline
              ? "You're offline and some figures couldn't load. Totals below may be missing or out of date, so don't use them to pay workers until they refresh."
              : "Some figures couldn't load. Totals below may be missing or out of date, so don't use them to pay workers until they refresh."}
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleRetry} disabled={isRetrying}>
            <RefreshCw size={15} className={isRetrying ? 'sync-status-spin' : undefined} aria-hidden="true" />
            {isRetrying ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}

      <nav className="dashboard-quick-actions mb-6" aria-label="Quick actions">
        {quickActions.map(({ href, label, icon: Icon, primary }) => (
          <Link key={label} href={href} className={`dashboard-quick-action ${primary ? 'primary' : ''}`}>
            <Icon size={22} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      {hasActiveWorkers ? (
        <section className="dashboard-priority-panel mb-6" aria-labelledby="dashboard-attendance-heading">
          <div>
            <h2 id="dashboard-attendance-heading" className="page-kicker">Attendance today</h2>
            <p className="dashboard-priority-value">{attendanceCompletion}% marked</p>
            <p>{markedToday} of {activeEmployees} active workers marked today</p>
          </div>
          <div className="dashboard-progress-track" aria-hidden="true">
            <div className="dashboard-progress-fill" style={{ width: `${attendanceCompletion}%` }} />
          </div>
        </section>
      ) : (
        <section className="dashboard-priority-panel dashboard-empty-workers mb-6">
          <div>
            <div className="page-kicker">{employees.length > 0 ? 'No active workers' : 'Get started'}</div>
            <h2>{employees.length > 0 ? 'Reactivate or add a worker' : 'Add your first worker'}</h2>
            <p>
              {employees.length > 0
                ? 'All your workers are marked inactive. Attendance, hours and pay show here once a worker is active.'
                : 'Attendance, hours and pay show here once you add your crew.'}
            </p>
          </div>
          <Link href="/employees" className="btn btn-primary">
            <Users size={17} aria-hidden="true" />
            {employees.length > 0 ? 'Go to workers' : 'Add worker'}
          </Link>
        </section>
      )}

      <section className={`metric-grid dashboard-metric-grid mb-6 ${hasActiveWorkers ? '' : 'dashboard-metric-grid-3'}`}>
        {hasActiveWorkers && (
          <MetricCard
            title="Full Days Today"
            value={presentToday}
            note={`${halfDayToday} partial (under 10.5 h), ${absentToday} absent`}
            icon={UserCheck}
            tone="success"
          />
        )}
        <MetricCard
          title="Active Sites"
          value={activeSites}
          note={`${onHoldSites} on hold, ${sites.length} total`}
          icon={Building}
          tone="info"
        />
        <MetricCard
          title="You Owe"
          value={formatCurrency(youOwe)}
          note={`${workersOwed.length} worker${workersOwed.length === 1 ? '' : 's'} with a balance`}
          icon={Banknote}
          tone={!dataConfirmed ? 'default' : youOwe > 0 ? 'danger' : 'success'}
        />
        <MetricCard
          title="Paid Ahead"
          value={formatCurrency(paidAhead)}
          note={`${workersPaidAhead.length} worker${workersPaidAhead.length === 1 ? '' : 's'} with advances not worked off`}
          icon={Wallet}
          tone="info"
        />
      </section>

      <section className="content-grid">
        <div className="panel">
          <div className="section-header mb-4">
            <div>
              <h2 className="text-xl font-bold">Today&apos;s Site Pulse</h2>
              <p className="page-subtitle">Active sites with workers and hours logged today</p>
            </div>
            <div className="soft-icon primary">
              <Clock size={20} />
            </div>
          </div>

          <div className="list-stack">
            <div className="detail-row">
              <span>Employees marked</span>
              <strong>{markedToday} / {activeEmployees}</strong>
            </div>
            <div className="detail-row">
              <span>Total hours logged</span>
              <strong>{totalHoursToday.toFixed(1)} hrs</strong>
            </div>
            <div className="detail-row">
              <span>Sites available</span>
              <strong>{sites.length}</strong>
            </div>
            <div className="divider" />
            {sitePulseRows.length === 0 ? (
              <div className="dashboard-empty-note">
                Add active sites to see today&apos;s site pulse.
              </div>
            ) : (
              <div className="dashboard-site-list">
                {sitePulseRows.map(({ site, workers, hours }) => (
                  <Link href="/sites" className="dashboard-site-row" key={site.id}>
                    <div>
                      <strong>{site.name}</strong>
                      <span>{site.location}</span>
                    </div>
                    <div>
                      <strong>{workers}</strong>
                      <span>{hours.toFixed(1)} hrs</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            <div className="divider" />
            <div className="toolbar">
              <Link href="/reports" className="btn btn-outline">
                <FileText size={17} />
                Build Report
              </Link>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="section-header mb-4">
            <div>
              <h2 className="text-xl font-bold">Needs Attention</h2>
              <p className="page-subtitle">The highest-priority follow-ups for today</p>
            </div>
            <div className="soft-icon warning">
              <AlertTriangle size={20} />
            </div>
          </div>

          <div className="dashboard-attention-list">
            {needsAttention.length === 0 && !dataConfirmed && (
              <div className="dashboard-attention-row warning">
                <div>
                  <span>Can&apos;t confirm</span>
                  <strong>Figures haven&apos;t fully loaded, so follow-ups can&apos;t be checked yet</strong>
                </div>
              </div>
            )}
            {needsAttention.length === 0 && dataConfirmed && !hasActiveWorkers && (
              <div className="dashboard-attention-row info">
                <div>
                  <span>Nothing to follow up yet</span>
                  <strong>Add an active worker to start tracking attendance and pay</strong>
                </div>
              </div>
            )}
            {needsAttention.length === 0 && dataConfirmed && hasActiveWorkers && (
              <div className="dashboard-attention-row success">
                <div>
                  <span>All clear</span>
                  <strong>Attendance marked, no balances owed, stock above reorder levels</strong>
                </div>
                <CheckCircle2 size={22} aria-hidden="true" />
              </div>
            )}
            {needsAttention.length > 0 && (
              // role="list" keeps list semantics in Safari, which drops them when list-style is none.
              <ul className="dashboard-attention-items" role="list" aria-label="Follow-ups for today">
                {needsAttention.map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className={`dashboard-attention-row ${item.tone}`}>
                      <div>
                        <span>{item.label}</span>
                        <strong>{item.detail}</strong>
                      </div>
                      <strong>{item.value}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="divider" />
            <div className="list-stack">
              <div className="detail-row">
                <span>Total earned</span>
                <strong>{formatCurrency(totalEarnings)}</strong>
              </div>
              <div className="detail-row">
                <span>Total paid</span>
                <strong>{formatCurrency(totalPaid)}</strong>
              </div>
              <div className="detail-row">
                <span>You owe now</span>
                <strong>{formatCurrency(youOwe)}</strong>
              </div>
              <Link href="/salary" className="btn btn-outline">
                <Wallet size={17} />
                Review Payments
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function MetricCard({ title, value, note, icon: Icon, tone = 'default' }: {
  title: string;
  value: number | string;
  note: string;
  icon: ElementType;
  tone?: 'default' | 'success' | 'info' | 'danger' | 'warning';
}) {
  const iconClass = tone === 'danger' ? 'soft-icon danger' : tone === 'info' ? 'soft-icon info' : tone === 'success' ? 'soft-icon' : tone === 'warning' ? 'soft-icon warning' : 'soft-icon primary';

  return (
    <div className={`card metric-card card-interactive metric-card-${tone}`}>
      <div>
        <p className="metric-label">{title}</p>
        <p className="metric-value">{value}</p>
        <p className="metric-note">{note}</p>
      </div>
      <div className={iconClass}>
        <Icon size={21} />
      </div>
    </div>
  );
}

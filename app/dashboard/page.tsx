'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { AlertTriangle, CalendarCheck, CheckCircle2, ChevronDown, HandCoins, Receipt, RefreshCw, UserPlus, Users, Wallet } from 'lucide-react';
import { calculateAttendanceRecordsEarnings, getAttendanceHours } from '@/lib/salary';
import { formatCurrency } from '@/lib/currency';
import { getSriLankaDate } from '@/lib/dateUtils';

const SITES_SHOWN = 4;

/** "Wednesday, 16 December" for a YYYY-MM-DD date, without timezone drift. */
function formatDayHeading(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatHours(hours: number): string {
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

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
  const activeSites = activeSiteRecords.length;
  const activeEmployees = activeEmployeeRecords.length;
  const hasActiveWorkers = activeEmployees > 0;
  const unmarkedWorkers = employeeDayStats.filter((item) => !item.marked).map((item) => item.employee);
  const unmarkedDetail = `${unmarkedWorkers.slice(0, 2).map((employee) => employee.name).join(', ')}${
    unmarkedWorkers.length > 2 ? ` +${unmarkedWorkers.length - 2} more` : ''}`;
  const sitesWithWorkersToday = activeSiteRecords.filter((site) => todaysAttendance.some((record) => record.site === site.id)).length;
  const sitePulseRows = activeSiteRecords.slice(0, SITES_SHOWN).map((site) => {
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
      detail: unmarkedDetail,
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

  const hiddenSites = Math.max(0, activeSites - SITES_SHOWN);
  // When loading failed, any figure built from the data could be wrong, so none are shown.
  const showOwedFigure = hasActiveWorkers || youOwe > 0;
  const showFigures = dataConfirmed && (hasActiveWorkers || showOwedFigure || paidAhead > 0);
  const showTotals = dataConfirmed && (totalEarnings > 0 || totalPaid > 0);

  return (
    <div className="shell dashboard-page">
      <header className="dashboard-header">
        <h1 className="dashboard-day">{formatDayHeading(today)}</h1>
        <p className="dashboard-freshness" aria-live="polite">
          {dataConfirmed
            ? `${isOffline ? 'Offline, showing figures loaded at' : 'Figures loaded at'} ${loadedAtLabel}`
            : dataLoadedAt
              ? `Last full load at ${loadedAtLabel}. The latest refresh failed.`
              : dataLoadFailed
                ? "Figures couldn't load"
                : 'Figures not loaded from the server yet'}
        </p>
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

      <nav className="dashboard-quick-actions" aria-label="Quick actions">
        {quickActions.map(({ href, label, icon: Icon, primary }) => (
          <Link key={label} href={href} className={`dashboard-quick-action ${primary ? 'primary' : ''}`}>
            <Icon size={22} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      <div className="dashboard-layout">
        <div className="dashboard-main">
          {!dataConfirmed ? (
            <section className="dashboard-priority-panel" aria-labelledby="dashboard-attendance-heading">
              <div className="dashboard-priority-copy">
                <h2 id="dashboard-attendance-heading" className="dashboard-section-label">Attendance today</h2>
                <p className="dashboard-priority-value">Not loaded</p>
                <p>Today&apos;s attendance couldn&apos;t be checked. Retry above, or open Attendance to mark it as usual.</p>
              </div>
              <Link href="/attendance" className="btn btn-primary dashboard-priority-action">
                <CalendarCheck size={17} aria-hidden="true" />
                Open attendance
              </Link>
            </section>
          ) : hasActiveWorkers ? (
            <section className="dashboard-priority-panel" aria-labelledby="dashboard-attendance-heading">
              <div className="dashboard-priority-copy">
                <h2 id="dashboard-attendance-heading" className="dashboard-section-label">Attendance today</h2>
                <p className="dashboard-priority-value">{attendanceCompletion}% marked</p>
                <p>
                  {notMarkedToday === 0
                    ? `All ${plural(activeEmployees, 'active worker')} marked, ${formatHours(totalHoursToday)} logged`
                    : `${markedToday} of ${plural(activeEmployees, 'active worker')} marked`}
                </p>
              </div>
              {notMarkedToday > 0 && (
                <Link href="/attendance" className="btn btn-primary dashboard-priority-action">
                  <CalendarCheck size={17} aria-hidden="true" />
                  Mark {notMarkedToday} remaining
                </Link>
              )}
              <div className="dashboard-progress-track" aria-hidden="true">
                <div className="dashboard-progress-fill" style={{ width: `${attendanceCompletion}%` }} />
              </div>
            </section>
          ) : (
            <section className="dashboard-priority-panel" aria-labelledby="dashboard-attendance-heading">
              <div className="dashboard-priority-copy">
                <p className="dashboard-section-label">{employees.length > 0 ? 'No active workers' : 'Get started'}</p>
                <h2 id="dashboard-attendance-heading">{employees.length > 0 ? 'Reactivate or add a worker' : 'Add your first worker'}</h2>
                <p>
                  {employees.length > 0
                    ? 'All your workers are marked inactive. Attendance, hours and pay show here once a worker is active.'
                    : 'Attendance, hours and pay show here once you add your crew.'}
                </p>
              </div>
              <Link href="/employees" className="btn btn-primary dashboard-priority-action">
                <Users size={17} aria-hidden="true" />
                {employees.length > 0 ? 'Go to workers' : 'Add worker'}
              </Link>
            </section>
          )}

          <section className="panel dashboard-attention" aria-labelledby="dashboard-attention-heading">
            <h2 id="dashboard-attention-heading" className="dashboard-panel-title">Needs attention</h2>

            {!dataConfirmed && (
              <div className="dashboard-attention-row warning">
                <div>
                  <strong>Can&apos;t confirm yet</strong>
                  <span>Figures haven&apos;t fully loaded, so follow-ups can&apos;t be checked</span>
                </div>
              </div>
            )}
            {needsAttention.length === 0 && dataConfirmed && !hasActiveWorkers && (
              <div className="dashboard-attention-row info">
                <div>
                  <strong>Nothing to follow up yet</strong>
                  <span>Add an active worker to start tracking attendance and pay</span>
                </div>
              </div>
            )}
            {needsAttention.length === 0 && dataConfirmed && hasActiveWorkers && (
              <div className="dashboard-attention-row success">
                <div>
                  <strong>All clear</strong>
                  <span>Attendance marked, no balances owed, stock above reorder levels</span>
                </div>
                <CheckCircle2 size={22} aria-hidden="true" />
              </div>
            )}
            {dataConfirmed && needsAttention.length > 0 && (
              // role="list" keeps list semantics in Safari, which drops them when list-style is none.
              <ul className="dashboard-attention-items" role="list">
                {needsAttention.map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className={`dashboard-attention-row ${item.tone}`}>
                      <div>
                        <strong>{item.label}</strong>
                        <span>{item.detail}</span>
                      </div>
                      <strong className="dashboard-attention-value">{item.value}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {showTotals && (
            <dl className="dashboard-totals">
              <div>
                <dt>Total earned</dt>
                <dd>{formatCurrency(totalEarnings)}</dd>
              </div>
              <div>
                <dt>Total paid</dt>
                <dd>{formatCurrency(totalPaid)}</dd>
              </div>
            </dl>
            )}
            <Link href="/salary" className="btn btn-outline dashboard-attention-link">
              <Wallet size={17} aria-hidden="true" />
              Review payments
            </Link>
          </section>
        </div>

        <div className="dashboard-side">
          {showFigures && (
          <section aria-labelledby="dashboard-figures-heading">
            <h2 id="dashboard-figures-heading" className="sr-only">Today&apos;s figures</h2>
            <div className="dashboard-figures">
              {hasActiveWorkers && (
                <FigureCard
                  href="/attendance"
                  label="Full days today"
                  value={presentToday}
                  note={`${halfDayToday} partial, ${absentToday} absent`}
                  info="A full day is 10.5 hours or more, including the 30-minute break. Partial means some hours were logged, but fewer than 10.5."
                />
              )}
              {hasActiveWorkers && (
                <FigureCard
                  href="/attendance"
                  label="Hours logged today"
                  value={formatHours(totalHoursToday)}
                  note={`Across ${plural(sitesWithWorkersToday, 'site')}`}
                />
              )}
              {showOwedFigure && (
              <FigureCard
                href="/salary"
                label="You owe"
                value={formatCurrency(youOwe)}
                note={`${plural(workersOwed.length, 'worker')} with a balance`}
                tone={youOwe > 0 ? 'danger' : 'default'}
                wide
              />
              )}
              {paidAhead > 0 && (
                <FigureCard
                  href="/salary"
                  label="Paid ahead"
                  value={formatCurrency(paidAhead)}
                  note={`${plural(workersPaidAhead.length, 'worker')} with advances`}
                  wide
                  info="You've paid these workers more than they've earned so far, usually as an advance. The extra is used up as they work more days."
                />
              )}
            </div>
          </section>
          )}

          <SitesToday
            known={dataConfirmed}
            activeSites={activeSites}
            sitesWithWorkersToday={sitesWithWorkersToday}
            rows={sitePulseRows}
            hiddenSites={hiddenSites}
          />
        </div>
      </div>
    </div>
  );
}

/** True at the two-column desktop width (matches the 900px breakpoint in globals.css). */
function useIsWide(): boolean {
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)');
    const update = () => setIsWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return isWide;
}

type SiteRow = { site: { id: string; name: string; location: string }; workers: number; hours: number };

/** Today's activity per active site. Collapsed on phones so the follow-ups stay near the top. */
function SitesToday({ known, activeSites, sitesWithWorkersToday, rows, hiddenSites }: {
  known: boolean;
  activeSites: number;
  sitesWithWorkersToday: number;
  rows: SiteRow[];
  hiddenSites: number;
}) {
  const [open, setOpen] = useState(false);
  const isWide = useIsWide();
  const bodyId = useId();
  const summary = !known
    ? "Today's activity not loaded"
    : activeSites === 0
      ? 'No active sites'
      : `${sitesWithWorkersToday} of ${plural(activeSites, 'active site')} with workers`;
  const expanded = isWide || open;

  return (
    <section className="panel dashboard-sites" aria-labelledby={`${bodyId}-heading`}>
      <h2 id={`${bodyId}-heading`} className="dashboard-sites-heading">
        {isWide ? (
          <span className="dashboard-sites-toggle">
            <span className="dashboard-panel-title">Sites today</span>{' '}
            <span className="dashboard-sites-summary">{summary}</span>
          </span>
        ) : (
          <button
            type="button"
            className="dashboard-sites-toggle"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="dashboard-panel-title">Sites today</span>{' '}
            <span className="dashboard-sites-summary">{summary}</span>
            <ChevronDown size={18} className={`dashboard-sites-chevron ${open ? 'open' : ''}`} aria-hidden="true" />
          </button>
        )}
      </h2>

      <div id={bodyId} className={`dashboard-sites-body ${expanded ? '' : 'is-collapsed'}`}>
        {!known ? (
          <div className="dashboard-empty-note">
            Sites and today&apos;s workers couldn&apos;t be loaded. <Link href="/sites">Open Sites</Link> to see them.
          </div>
        ) : rows.length === 0 ? (
          <div className="dashboard-empty-note">
            <Link href="/sites">Add an active site</Link> to see who is working where.
          </div>
        ) : (
          <ul className="dashboard-site-list" role="list">
            {rows.map(({ site, workers, hours }) => (
              <li key={site.id}>
                <Link href={`/sites#site-${site.id}`} className="dashboard-site-row">
                  <div>
                    <strong>{site.name}</strong>
                    <span>{site.location}</span>
                  </div>
                  <div className="dashboard-site-stats">
                    <strong>{plural(workers, 'worker')}</strong>
                    <span>{formatHours(hours)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {known && hiddenSites > 0 && (
          <Link href="/sites" className="dashboard-more-link">
            View all {activeSites} active sites
          </Link>
        )}
      </div>
    </section>
  );
}

/** A figure that opens the page behind it, with an optional plain-language explanation. */
function FigureCard({ href, label, value, note, info, tone = 'default', wide = false }: {
  href: string;
  label: string;
  value: number | string;
  note: string;
  info?: string;
  tone?: 'default' | 'danger';
  /** Money: takes a full row on narrow phones so large amounts don't break mid-number. */
  wide?: boolean;
}) {
  return (
    <div className={`dashboard-figure ${tone === 'danger' ? 'is-danger' : ''} ${wide ? 'is-wide' : ''}`}>
      <Link href={href} className="dashboard-figure-link">
        <span className="dashboard-figure-label">{label}</span>
        <span className="dashboard-figure-value">{value}</span>
        <span className="dashboard-figure-note">{note}</span>
      </Link>
      {info && <InfoTip label={label} text={info} />}
    </div>
  );
}

/** A small "?" button that shows one line of explanation. Closes on Escape or an outside click. */
function InfoTip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const tipId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span className="dashboard-info" ref={ref}>
      <button
        type="button"
        className="dashboard-info-button"
        aria-label={`What does "${label}" mean?`}
        aria-expanded={open}
        aria-controls={tipId}
        onClick={() => setOpen((value) => !value)}
      >
        ?
      </button>
      <span id={tipId} role="note" className="dashboard-info-text" hidden={!open}>
        {text}
      </span>
    </span>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, FormEvent, KeyboardEvent, ReactNode } from 'react';
import Link from 'next/link';
import { useApp } from '@/lib/store';
import type { SaveResult } from '@/lib/store';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Search, Trash2, X } from 'lucide-react';
import { Attendance, AttendanceStatus, Employee, Site } from '@/lib/types';
import { formatDisplayDate, getSriLankaDate, shiftDate } from '@/lib/dateUtils';
import { confirmDialog, toast } from '@/lib/feedback';
import { getApplicableDailyRate, getAttendanceHours } from '@/lib/salary';
import { formatCurrency } from '@/lib/currency';

type AttendanceView = 'card' | 'quick';
type QuickFilter = AttendanceStatus | 'not-marked' | 'all';
type EmployeeQuickStatus = QuickFilter;

const calculateHours = (start: string, end: string): number => {
    if (!start || !end) return 0;
    const startDate = new Date(`1970-01-01T${start}`);
    const endDate = new Date(`1970-01-01T${end}`);
    const diff = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);
    return diff > 0 ? parseFloat(diff.toFixed(2)) : 0;
};

const statusFromHours = (hours: number): AttendanceStatus => {
    if (hours >= 10.5) return 'present';
    if (hours > 0) return 'half-day';
    return 'absent';
};

const FULL_DAY_HOURS = 10.5;
const HALF_DAY_HOURS = 5;
const STANDARD_HOURS: Record<AttendanceStatus, number> = { present: FULL_DAY_HOURS, 'half-day': HALF_DAY_HOURS, absent: 0 };

const toMinutes = (time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
};
const toTime = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const sumHours = (records: Attendance[]) => records.reduce((sum, record) => sum + getAttendanceHours(record), 0);

/** The one place that decides how a worker's day is shown and counted, so the totals always add up. */
const getDayStatus = (records: Attendance[]): AttendanceStatus | 'not-marked' => {
    if (records.length === 0) return 'not-marked';
    if (records.every(record => record.status === 'absent')) return 'absent';
    const hours = sumHours(records);
    if (hours >= FULL_DAY_HOURS) return 'present';
    if (hours > 0) return 'half-day';
    return 'not-marked';
};

const getRoleOptions = (employee: Employee) => [
    employee.role,
    ...(employee.additionalRoles || []).map(role => role.role),
];

const STATUS_LABELS: Record<AttendanceStatus, string> = { present: 'Present', 'half-day': 'Half Day', absent: 'Absent' };
const STATUS_ORDER: AttendanceStatus[] = ['present', 'half-day', 'absent'];
const STATUS_KEYS: Record<string, AttendanceStatus> = { p: 'present', h: 'half-day', a: 'absent' };
const ACTIVE_CLASS: Record<AttendanceStatus, string> = { present: 'is-present', 'half-day': 'is-half', absent: 'is-absent' };
const NO_SITE = 'none';

/** Less than a full day, but not the standard 5-hour half day. */
const isShortDay = (records: Attendance[]) =>
    getDayStatus(records) === 'half-day' && sumHours(records) !== HALF_DAY_HOURS;

export default function AttendancePage() {
    const { employees, attendance, payments, saveAttendanceDays, markAttendance, addAttendanceSegment, updateAttendanceSegment, deleteAttendanceSegment, addPayment, deletePayment, sites } = useApp();
    const [today, setToday] = useState(getSriLankaDate());
    const [selectedDate, setSelectedDate] = useState(today);
    const [siteFilter, setSiteFilter] = useState('all');
    const [activeRowId, setActiveRowId] = useState<string | null>(null);
    const dateInputRef = useRef<HTMLInputElement>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [attendanceView, setAttendanceView] = useState<AttendanceView>('quick');
    const [quickFilter, setQuickFilter] = useState<QuickFilter>('not-marked');
    const [employeeSites, setEmployeeSites] = useState<Record<string, string>>({});
    const [employeeRoles, setEmployeeRoles] = useState<Record<string, string>>({});
    // Workers marked under the current filter stay in the list, so the next row never jumps under the mouse.
    const [keptIds, setKeptIds] = useState<ReadonlySet<string>>(new Set());
    const latestChange = useRef(0);
    const [advanceAmounts, setAdvanceAmounts] = useState<Record<string, string>>({});

    // A page left open overnight must not keep marking yesterday.
    useEffect(() => {
        const checkDate = () => {
            const now = getSriLankaDate();
            if (now === today) return;
            setToday(now);
            if (selectedDate === today) {
                setSelectedDate(now);
                setKeptIds(new Set());
                toast.info(`It is a new day: now showing ${formatDisplayDate(now)}`, { key: 'new-day' });
            }
        };
        const timer = window.setInterval(checkDate, 30_000);
        document.addEventListener('visibilitychange', checkDate);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', checkDate);
        };
    }, [today, selectedDate]);

    const activeEmployees = employees.filter(emp => emp.active).sort((a, b) => a.name.localeCompare(b.name));
    const activeSites = sites.filter(site => (site.status || 'active') === 'active');
    const siteNames = new Map(sites.map(site => [site.id, site.name]));

    // One pass over the whole history, so long histories stay fast.
    const dayRecords = new Map<string, Attendance[]>();
    const lastWorked = new Map<string, Attendance>();
    const activeSiteIds = new Set(activeSites.map(site => site.id));
    for (const record of attendance) {
        if (record.date === selectedDate) {
            const list = dayRecords.get(record.employeeId);
            if (list) list.push(record);
            else dayRecords.set(record.employeeId, [record]);
        }
        // Most recent active site each worker was at, on or before the selected date.
        if (record.status === 'absent' || !record.site || !activeSiteIds.has(record.site) || record.date.slice(0, 10) > selectedDate) continue;
        const latest = lastWorked.get(record.employeeId);
        const order = latest
            ? record.date.slice(0, 10).localeCompare(latest.date.slice(0, 10)) || (record.createdAt || record.id).localeCompare(latest.createdAt || latest.id)
            : 1;
        if (order > 0) lastWorked.set(record.employeeId, record);
    }
    for (const list of dayRecords.values()) {
        list.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '') || (a.createdAt || a.id).localeCompare(b.createdAt || b.id));
    }

    const isLatestDay = selectedDate >= today;

    const handleSelectedDateChange = (date: string) => {
        if (!date) return;
        if (date > today) {
            toast.error("You can't mark a future date", { key: 'future-date', description: `The latest day you can mark is today, ${formatDisplayDate(today)}.` });
            return;
        }
        setSelectedDate(date);
        setKeptIds(new Set());
    };

    const handleDateChange = (days: number) => handleSelectedDateChange(shiftDate(selectedDate, days));

    const keepVisible = (employeeId: string) => setKeptIds(prev => new Set(prev).add(employeeId));

    const changeQuickFilter = (filter: QuickFilter) => {
        setQuickFilter(filter);
        setKeptIds(new Set());
    };

    const getPendingKey = (employeeId: string) => `${selectedDate}:${employeeId}`;

    const getRecords = (employeeId: string) => dayRecords.get(employeeId) ?? [];

    const getWorkRecords = (employeeId: string) => getRecords(employeeId).filter(record => record.status !== 'absent');

    const getEmployeeQuickStatus = (employeeId: string): EmployeeQuickStatus => getDayStatus(getRecords(employeeId));

    const getSelectedSite = (employeeId: string): string => {
        // Once a worker is marked, show exactly what is saved.
        const [saved] = getWorkRecords(employeeId);
        if (saved) return saved.site || '';

        const pending = employeeSites[getPendingKey(employeeId)];
        if (pending !== undefined) return pending;

        const lastWorkedSite = lastWorked.get(employeeId)?.site;
        if (lastWorkedSite) return lastWorkedSite;

        // With several sites, never guess: leave it for the user to choose.
        return activeSites.length === 1 ? activeSites[0].id : '';
    };

    const needsSiteChoice = (employeeId: string) =>
        activeSites.length > 1 && getRecords(employeeId).length === 0 && !getSelectedSite(employeeId)
        && employeeSites[getPendingKey(employeeId)] === undefined;

    const getSiteOptions = (currentSiteId?: string) => {
        const currentSite = currentSiteId ? sites.find(site => site.id === currentSiteId) : undefined;

        if (currentSite && !activeSites.some(site => site.id === currentSite.id)) {
            return [...activeSites, currentSite];
        }

        return activeSites;
    };

    const getSelectedRole = (employee: Employee): string => {
        const [saved] = getWorkRecords(employee.id);
        if (saved) return saved.role || employee.role;

        return employeeRoles[getPendingKey(employee.id)] ?? employee.role;
    };

    /** Waits for a change to be saved, then says what happened and offers Undo. */
    const saveWithUndo = async (changed: Employee[], message: string, save: () => Promise<SaveResult>) => {
        const date = selectedDate;
        const before = changed.map(employee => ({ employeeId: employee.id, date, records: getRecords(employee.id) }));
        const change = ++latestChange.current;

        const result = await save();
        if (result === 'failed' || change !== latestChange.current) return;

        toast.success(message, {
            key: 'attendance-change',
            description: formatDisplayDate(date),
            duration: 10000,
            action: {
                label: 'Undo',
                onClick: async () => {
                    latestChange.current += 1;
                    const undone = await saveAttendanceDays(before);
                    if (undone !== 'failed') toast.info('Change undone', { key: 'attendance-change', description: message });
                },
            },
        });
    };

    const buildDayRecord = (employee: Employee, status: AttendanceStatus) => {
        const times = status === 'present' ? ['08:00', '18:30'] : status === 'half-day' ? ['08:00', '13:00'] : ['', ''];

        return {
            employeeId: employee.id,
            date: selectedDate,
            status,
            role: status === 'absent' ? undefined : getSelectedRole(employee),
            site: status === 'absent' ? undefined : getSelectedSite(employee.id) || undefined,
            startTime: times[0],
            endTime: times[1],
            workingHours: STANDARD_HOURS[status],
        };
    };

    const setStatus = async (employee: Employee, status: AttendanceStatus) => {
        const records = getRecords(employee.id);
        // Already exactly this: the second half of a double click changes nothing.
        if (records.length === 1 && getDayStatus(records) === status && sumHours(records) === STANDARD_HOURS[status]) return;

        if (records.length > 1) {
            const confirmed = await confirmDialog({
                title: `Replace ${employee.name}'s ${records.length} shifts?`,
                message: `${records.length} shifts are saved on ${formatDisplayDate(selectedDate)} (${sumHours(records).toFixed(1)} hours). They will be replaced by one ${STATUS_LABELS[status]} entry.`,
                confirmLabel: `Mark ${STATUS_LABELS[status]}`,
                focusCancel: true,
            });
            if (!confirmed) return;
        }

        keepVisible(employee.id);
        const record = buildDayRecord(employee, status);
        const noSite = status !== 'absent' && !record.site && activeSites.length > 0 ? ', no site' : '';
        saveWithUndo([employee], `${employee.name}: ${STATUS_LABELS[status]}${noSite}`, () => markAttendance([record]));
    };

    const changeRole = (employee: Employee, role: string) => {
        const [saved] = getWorkRecords(employee.id);
        if (saved) updateSegmentRole(employee, saved, role);
        else setEmployeeRoles(prev => ({ ...prev, [getPendingKey(employee.id)]: role }));
    };

    const changeSite = (employee: Employee, site: string) => {
        keepVisible(employee.id);
        const [saved] = getWorkRecords(employee.id);
        if (saved) updateSegmentSite(employee, saved, site);
        else setEmployeeSites(prev => ({ ...prev, [getPendingKey(employee.id)]: site }));
    };

    const addSegment = (employee: Employee) => {
        // Start when the last shift ends, so the same hours are never counted twice.
        const lastEnd = Math.max(0, ...getWorkRecords(employee.id).map(record => {
            if (record.endTime) return toMinutes(record.endTime);
            return toMinutes('08:00') + getAttendanceHours(record) * 60;
        }));
        const start = lastEnd || toMinutes('08:00');
        const end = Math.min(start + HALF_DAY_HOURS * 60, toMinutes('23:59'));
        if (end - start < 30) {
            toast.error('No time left in this day for another shift', { description: `${employee.name} already works until ${toTime(Math.min(start, end))}. Change those times first.` });
            return;
        }

        const workingHours = calculateHours(toTime(start), toTime(end));
        saveWithUndo([employee], `${employee.name}: shift added, ${toTime(start)}–${toTime(end)}`, () => addAttendanceSegment({
            employeeId: employee.id,
            date: selectedDate,
            status: statusFromHours(workingHours),
            role: getSelectedRole(employee),
            site: getSelectedSite(employee.id) || undefined,
            startTime: toTime(start),
            endTime: toTime(end),
            workingHours
        }));
    };

    /** Saves new shift times, or returns what is wrong with them. */
    const updateSegmentTimes = (employee: Employee, record: Attendance, startTime: string, endTime: string): string | null => {
        if (!startTime || !endTime) return 'Enter both a start and an end time.';
        const workingHours = calculateHours(startTime, endTime);
        if (workingHours <= 0) return 'End time must be later than start time.';

        const overlapping = getWorkRecords(employee.id).find(other =>
            other.id !== record.id && other.startTime && other.endTime &&
            toMinutes(startTime) < toMinutes(other.endTime) && toMinutes(endTime) > toMinutes(other.startTime)
        );
        if (overlapping) return `Overlaps another shift (${overlapping.startTime}–${overlapping.endTime}).`;

        saveWithUndo([employee], `${employee.name}: ${startTime}–${endTime}, ${workingHours.toFixed(1)}h`, () =>
            updateAttendanceSegment(record.id, { startTime, endTime, workingHours, status: statusFromHours(workingHours) })
        );
        return null;
    };

    const updateSegmentRole = (employee: Employee, record: Attendance, role: string) => {
        saveWithUndo([employee], `${employee.name}: role changed to ${role}`, () => updateAttendanceSegment(record.id, { role }));
    };

    const updateSegmentSite = (employee: Employee, record: Attendance, site: string) => {
        keepVisible(employee.id);
        const siteName = sites.find(item => item.id === site)?.name || 'No Site';
        saveWithUndo([employee], `${employee.name}: site changed to ${siteName}`, () => updateAttendanceSegment(record.id, { site: site || undefined }));
    };

    const deleteSegment = (employee: Employee, record: Attendance) => {
        const times = record.startTime && record.endTime ? ` ${record.startTime}–${record.endTime}` : '';
        saveWithUndo([employee], `${employee.name}: shift${times} deleted`, () => deleteAttendanceSegment(record.id));
    };

    const recordAdvancePayment = async (event: FormEvent, employee: Employee) => {
        event.preventDefault();

        const amount = Number(advanceAmounts[getPendingKey(employee.id)]);
        if (!amount || amount <= 0) return;

        setAdvanceAmounts(prev => ({ ...prev, [getPendingKey(employee.id)]: '' }));

        const saved = await addPayment({
            employeeId: employee.id,
            amount,
            date: selectedDate,
            type: 'advance',
            notes: 'Advance Payment'
        });
        if (saved) toast.success(`Advance of ${formatCurrency(amount)} recorded`, { description: employee.name });
    };

    const deleteAdvancePayments = async (employee: Employee, paymentIds: string[]) => {
        if (paymentIds.length === 0) return;

        const confirmed = await confirmDialog({
            title: paymentIds.length > 1
                ? `Delete ${paymentIds.length} advance payments?`
                : 'Delete advance payment?',
            message: `For ${employee.name} on ${formatDisplayDate(selectedDate)}.\nThis cannot be undone.`,
            confirmLabel: 'Delete',
            tone: 'danger',
        });
        if (!confirmed) return;

        const results = await Promise.all(paymentIds.map(paymentId => deletePayment(paymentId)));
        if (results.every(Boolean)) toast.success(paymentIds.length > 1 ? 'Advance payments deleted' : 'Advance payment deleted');
    };

    // Search and site narrow the list first; the status buttons then count and filter what is left.
    const query = searchQuery.trim().toLowerCase();
    const isScoped = query !== '' || siteFilter !== 'all';
    const scopedEmployees = activeEmployees.filter(employee => {
        if (keptIds.has(employee.id)) return true;
        const work = getWorkRecords(employee.id);
        const siteIds = work.length > 0 ? work.map(record => record.site || '') : [getSelectedSite(employee.id)];
        if (siteFilter !== 'all' && !siteIds.includes(siteFilter === NO_SITE ? '' : siteFilter)) return false;
        return query === '' || [employee.name, ...getRoleOptions(employee), ...siteIds.map(id => siteNames.get(id) || '')]
            .some(text => text.toLowerCase().includes(query));
    });
    const visibleEmployees = scopedEmployees.filter(employee =>
        quickFilter === 'all' || keptIds.has(employee.id) || getEmployeeQuickStatus(employee.id) === quickFilter
    );
    const remaining = scopedEmployees.filter(employee => getEmployeeQuickStatus(employee.id) === 'not-marked');
    const notMarkedCount = activeEmployees.filter(employee => getEmployeeQuickStatus(employee.id) === 'not-marked').length;
    const markedCount = activeEmployees.length - notMarkedCount;
    const completionPercent = activeEmployees.length ? Math.round((markedCount / activeEmployees.length) * 100) : 0;
    const totalHours = activeEmployees.reduce((sum, employee) => sum + sumHours(getRecords(employee.id)), 0);

    const markRemainingPresent = async () => {
        if (remaining.length === 0) return;

        const withoutSite = remaining.filter(employee => needsSiteChoice(employee.id)).length;
        const people = remaining.length === 1 ? '1 worker' : `${remaining.length} workers`;
        const confirmed = await confirmDialog({
            title: `Mark ${people} present?`,
            message: [
                `This sets a full day (08:00–18:30) on ${formatDisplayDate(selectedDate)} for everyone not marked yet${isScoped ? ' in your current search or site' : ''}.`,
                markedCount > 0 ? `The ${markedCount} already marked will not change.` : '',
                withoutSite > 0 ? `${withoutSite} of them ${withoutSite === 1 ? 'has' : 'have'} no site chosen yet.` : '',
            ].filter(Boolean).join('\n'),
            confirmLabel: 'Mark Present',
            focusCancel: true,
        });
        if (!confirmed) return;

        await saveWithUndo(remaining, `${people} marked present`, () =>
            markAttendance(remaining.map(employee => buildDayRecord(employee, 'present')))
        );
    };

    const quickFilterOptions: { value: QuickFilter; label: string }[] = [
        { value: 'not-marked', label: 'Not Marked' },
        { value: 'present', label: 'Present' },
        { value: 'half-day', label: 'Half / Short' },
        { value: 'absent', label: 'Absent' },
        { value: 'all', label: 'All' },
    ];
    const filterLabel = quickFilterOptions.find(option => option.value === quickFilter)!.label;

    const changeSearch = (value: string) => {
        setSearchQuery(value);
        setKeptIds(new Set());
    };

    const changeSiteFilter = (value: string) => {
        setSiteFilter(value);
        setKeptIds(new Set());
    };

    const changeView = (view: AttendanceView) => {
        setAttendanceView(view);
        // Quick Mark is for who is left; Detailed View is for editing everyone.
        changeQuickFilter(view === 'quick' ? 'not-marked' : 'all');
    };

    const openDatePicker = () => {
        try {
            dateInputRef.current?.showPicker();
        } catch {
            dateInputRef.current?.focus();
        }
    };

    // The whole list is one Tab stop: arrows move between workers, P / H / A mark and go to the next one.
    const tabRowId = visibleEmployees.some(employee => employee.id === activeRowId) ? activeRowId : visibleEmployees[0]?.id;

    const handleGridKeys = (event: KeyboardEvent<HTMLTableSectionElement>) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-status]');
        if (!button || event.ctrlKey || event.metaKey || event.altKey) return;

        const rows = Array.from(event.currentTarget.rows);
        const rowIndex = rows.findIndex(row => row.contains(button));
        const status = button.dataset.status as AttendanceStatus;
        const focusButton = (index: number, target: AttendanceStatus) =>
            rows[index]?.querySelector<HTMLButtonElement>(`button[data-status="${target}"]`)?.focus();

        const mark = STATUS_KEYS[event.key.toLowerCase()];
        if (mark) {
            event.preventDefault();
            if (event.repeat) return;
            const employee = visibleEmployees[rowIndex];
            const needsConfirm = getRecords(employee.id).length > 1;
            setStatus(employee, mark);
            if (!needsConfirm) focusButton(Math.min(rowIndex + 1, rows.length - 1), status);
            return;
        }

        const step = STATUS_ORDER.indexOf(status);
        const moves: Record<string, () => void> = {
            ArrowDown: () => focusButton(rowIndex + 1, status),
            ArrowUp: () => focusButton(rowIndex - 1, status),
            ArrowRight: () => focusButton(rowIndex, STATUS_ORDER[Math.min(step + 1, 2)]),
            ArrowLeft: () => focusButton(rowIndex, STATUS_ORDER[Math.max(step - 1, 0)]),
            Home: () => focusButton(0, status),
            End: () => focusButton(rows.length - 1, status),
        };
        if (!moves[event.key]) return;
        event.preventDefault();
        moves[event.key]();
    };

    const renderEmptyState = () => {
        if (activeEmployees.length === 0) {
            return (
                <div className="att-empty">
                    <h3>No active workers</h3>
                    <p>Add your workers first, then mark their attendance here.</p>
                    <Link href="/employees" className="btn btn-outline">Go to Employees</Link>
                </div>
            );
        }
        if (scopedEmployees.length === 0) {
            return (
                <div className="att-empty">
                    <h3>No worker matches{query ? ` “${searchQuery.trim()}”` : ' this site'}</h3>
                    <p>Search looks at names, roles and sites of active workers.</p>
                    <button type="button" className="btn btn-outline" onClick={() => { changeSearch(''); changeSiteFilter('all'); }}>
                        Clear search and site
                    </button>
                </div>
            );
        }
        const count = scopedEmployees.length === 1 ? '1 worker is' : `${scopedEmployees.length} workers are`;
        return (
            <div className="att-empty">
                <h3>{quickFilter !== 'not-marked' ? `Nobody under “${filterLabel}”` : isScoped ? 'Already marked' : 'Everyone is marked'}</h3>
                <p>{isScoped ? `${count} in your search or site, but hidden by the “${filterLabel}” filter.` : `${count} in the full list.`}</p>
                <button type="button" className="btn btn-outline" onClick={() => changeQuickFilter('all')}>Show all</button>
            </div>
        );
    };

    return (
        <div className="shell attendance-page">
            <header className="att-header">
                <div>
                    <h1 className="page-title">Attendance</h1>
                    <p className="page-subtitle">Mark who worked, one day at a time.</p>
                </div>
                <div className="att-header-tools">
                    {!isLatestDay && (
                        <button type="button" className="btn btn-outline" onClick={() => handleSelectedDateChange(today)}>Go to today</button>
                    )}
                    <div className="att-date">
                        <button onClick={() => handleDateChange(-1)} className="icon-button" type="button" aria-label="Previous day">
                            <ChevronLeft size={20} />
                        </button>
                        <div className="att-date-field">
                            <CalendarDays size={17} aria-hidden="true" />
                            <span aria-hidden="true">{isLatestDay ? 'Today, ' : ''}{formatDisplayDate(selectedDate)}</span>
                            <input
                                ref={dateInputRef}
                                type="date"
                                value={selectedDate}
                                max={today}
                                onChange={(e) => handleSelectedDateChange(e.target.value)}
                                onClick={openDatePicker}
                                aria-label="Attendance date"
                            />
                        </div>
                        <button onClick={() => handleDateChange(1)} className="icon-button" type="button" aria-label="Next day" disabled={isLatestDay}>
                            <ChevronRight size={20} />
                        </button>
                    </div>
                    <div className="att-toggle" role="group" aria-label="View">
                        {([['quick', 'Quick Mark'], ['card', 'Detailed View']] as const).map(([view, label]) => (
                            <button key={view} type="button" aria-pressed={attendanceView === view} onClick={() => changeView(view)}>{label}</button>
                        ))}
                    </div>
                </div>
            </header>

            <section className="workbench-panel att-panel" aria-label={attendanceView === 'quick' ? 'Quick Mark' : 'Detailed View'}>
                <div className="att-summary">
                    <p><strong>{markedCount} of {activeEmployees.length}</strong> marked</p>
                    <div className="progress-track" role="progressbar" aria-label="Workers marked" aria-valuenow={completionPercent} aria-valuemin={0} aria-valuemax={100}>
                        <div className="progress-fill" style={{ width: `${completionPercent}%` }} />
                    </div>
                    <p><strong>{totalHours.toFixed(1)}</strong> hours worked</p>
                    <button type="button" className="btn btn-outline att-mark-remaining" onClick={markRemainingPresent} disabled={remaining.length === 0}>
                        <Check size={16} aria-hidden="true" />
                        {remaining.length > 0 ? `Mark Remaining ${remaining.length} Present` : notMarkedCount === 0 ? 'Everyone Is Marked' : 'None Left Here'}
                    </button>
                </div>

                <div className="att-filters">
                    <div className="att-toggle" role="group" aria-label="Filter by status">
                        {quickFilterOptions.map(option => (
                            <button key={option.value} type="button" aria-pressed={quickFilter === option.value} onClick={() => changeQuickFilter(option.value)}>
                                {option.label}{' '}
                                <span>{option.value === 'all' ? scopedEmployees.length : scopedEmployees.filter(employee => getEmployeeQuickStatus(employee.id) === option.value).length}</span>
                            </button>
                        ))}
                    </div>
                    <select className="input att-control att-site-filter" value={siteFilter} onChange={(e) => changeSiteFilter(e.target.value)} aria-label="Filter by site">
                        <option value="all">All sites</option>
                        {activeSites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
                        <option value={NO_SITE}>No site</option>
                    </select>
                    <div className="att-search">
                        <Search size={17} aria-hidden="true" />
                        <input
                            type="text"
                            placeholder="Search name, role or site"
                            aria-label="Search workers by name, role or site"
                            value={searchQuery}
                            onChange={(e) => changeSearch(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Escape') changeSearch(''); }}
                        />
                        {searchQuery && (
                            <button type="button" onClick={() => changeSearch('')} aria-label="Clear search"><X size={16} /></button>
                        )}
                    </div>
                </div>

                {visibleEmployees.length === 0 ? renderEmptyState() : attendanceView === 'quick' ? (
                    <>
                        <table className="att-table">
                            <thead>
                                <tr>
                                    <th scope="col">Worker</th>
                                    <th scope="col">Role</th>
                                    <th scope="col">Site</th>
                                    <th scope="col">Hours</th>
                                    <th scope="col">Status</th>
                                </tr>
                            </thead>
                            <tbody onKeyDown={handleGridKeys}>
                                {visibleEmployees.map(emp => {
                                    const records = getRecords(emp.id);
                                    const dayStatus = getDayStatus(records);
                                    const shiftCount = getWorkRecords(emp.id).length;
                                    const isDone = quickFilter !== 'all' && dayStatus !== quickFilter;
                                    const tabIndex = emp.id === tabRowId ? 0 : -1;
                                    const disabled = dayStatus === 'absent';

                                    return (
                                        <tr key={emp.id} className={isDone ? 'is-done' : ''} onFocus={() => setActiveRowId(emp.id)}>
                                            <th scope="row">
                                                <span className="att-worker">
                                                    <span className="att-avatar" aria-hidden="true">{isDone ? <Check size={15} /> : emp.name.charAt(0).toUpperCase()}</span>
                                                    {emp.name}
                                                </span>
                                            </th>
                                            {shiftCount > 1 ? (
                                                <td colSpan={2}>
                                                    <button type="button" tabIndex={tabIndex} className="btn btn-outline att-split" onClick={() => { changeView('card'); changeSearch(emp.name); }}>
                                                        {shiftCount} shifts: edit in Detailed View
                                                    </button>
                                                </td>
                                            ) : (
                                                <>
                                                    <td><RoleSelect employee={emp} value={getSelectedRole(emp)} label={`${emp.name} role`} onChange={role => changeRole(emp, role)} disabled={disabled} tabIndex={tabIndex} /></td>
                                                    <td>
                                                        <SiteSelect
                                                            options={getSiteOptions(getSelectedSite(emp.id))}
                                                            value={disabled ? '' : getSelectedSite(emp.id)}
                                                            label={`${emp.name} site`}
                                                            onChange={site => changeSite(emp, site)}
                                                            disabled={disabled}
                                                            tabIndex={tabIndex}
                                                            needsChoice={needsSiteChoice(emp.id)}
                                                        />
                                                    </td>
                                                </>
                                            )}
                                            <td className="att-hours"><DayHours records={records} /></td>
                                            <td><StatusButtons name={emp.name} records={records} tabIndex={tabIndex} onMark={status => setStatus(emp, status)} /></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        <p className="att-keys">
                            Keyboard: click or Tab to a status button, then <kbd>P</kbd> Present, <kbd>H</kbd> Half Day or <kbd>A</kbd> Absent marks the worker and moves to the next. <kbd>↑</kbd> <kbd>↓</kbd> move without marking.
                        </p>
                    </>
                ) : (
                    <div>
                        <div className="att-day att-day-head" aria-hidden="true">
                            <span>Worker</span>
                            <span>Shifts</span>
                            <span>Advance on this day</span>
                        </div>
                        {visibleEmployees.map(emp => {
                            const records = getRecords(emp.id);
                            const shifts = getWorkRecords(emp.id);
                            const role = getSelectedRole(emp);
                            const roles = [...new Set(shifts.length > 0 ? shifts.map(shift => shift.role || emp.role) : [role])];
                            const advances = payments.filter(payment =>
                                payment.employeeId === emp.id && payment.date === selectedDate && payment.type === 'advance'
                            );
                            const advanceTotal = advances.reduce((sum, payment) => sum + payment.amount, 0);

                            return (
                                <section key={emp.id} className="att-day" aria-label={emp.name}>
                                    <div className="att-day-worker">
                                        <div className="att-day-name">
                                            <h3>{emp.name}</h3>
                                            <span className="att-hours"><DayHours records={records} /></span>
                                        </div>
                                        {roles.map(item => (
                                            <p key={item} className="att-muted">{item}, {formatCurrency(getApplicableDailyRate(emp, item, selectedDate))} a day</p>
                                        ))}
                                        <StatusButtons name={emp.name} records={records} onMark={status => setStatus(emp, status)} />
                                    </div>

                                    <div className="att-day-shifts">
                                        {records.length === 0 && (
                                            <div className="att-shift att-shift-new">
                                                <RoleSelect employee={emp} value={role} label={`${emp.name} role`} onChange={value => changeRole(emp, value)} />
                                                <SiteSelect options={getSiteOptions(getSelectedSite(emp.id))} value={getSelectedSite(emp.id)} label={`${emp.name} site`} onChange={value => changeSite(emp, value)} needsChoice={needsSiteChoice(emp.id)} />
                                            </div>
                                        )}
                                        {shifts.map((shift, index) => {
                                            const label = shifts.length > 1 ? `${emp.name} shift ${index + 1}` : `${emp.name} shift`;
                                            return (
                                                <ShiftTimes
                                                    key={`${shift.id}-${shift.startTime}-${shift.endTime}`}
                                                    record={shift}
                                                    label={label}
                                                    onSave={(start, end) => updateSegmentTimes(emp, shift, start, end)}
                                                    before={
                                                        <>
                                                            <RoleSelect employee={emp} value={shift.role || emp.role} label={`${label} role`} onChange={value => updateSegmentRole(emp, shift, value)} />
                                                            <SiteSelect options={getSiteOptions(shift.site)} value={shift.site || ''} label={`${label} site`} onChange={value => updateSegmentSite(emp, shift, value)} />
                                                        </>
                                                    }
                                                    after={
                                                        <>
                                                            <span className="att-shift-hours">{getAttendanceHours(shift).toFixed(1)} h</span>
                                                            <button type="button" className="icon-button att-delete" aria-label={`Delete ${label}`} title="Delete shift" onClick={() => deleteSegment(emp, shift)}>
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </>
                                                    }
                                                />
                                            );
                                        })}
                                        <button type="button" className="att-add-shift" onClick={() => addSegment(emp)} aria-label={`Add ${shifts.length > 0 ? 'another' : 'a'} shift for ${emp.name}`}>
                                            <Plus size={15} aria-hidden="true" />
                                            {shifts.length > 0 ? 'Add another shift' : 'Add a shift with set times'}
                                        </button>
                                    </div>

                                    <div>
                                        <form className="att-advance" onSubmit={(event) => recordAdvancePayment(event, emp)}>
                                            <input
                                                type="number"
                                                onWheel={(event) => event.currentTarget.blur()} // the wheel would change the amount
                                                className="input att-control"
                                                placeholder="Rs."
                                                aria-label={`Advance amount for ${emp.name}, in rupees`}
                                                value={advanceAmounts[getPendingKey(emp.id)] || ''}
                                                onChange={(e) => setAdvanceAmounts(prev => ({ ...prev, [getPendingKey(emp.id)]: e.target.value }))}
                                                min="1"
                                                step="1"
                                            />
                                            <button type="submit" className="btn btn-outline" aria-label={`Record advance for ${emp.name}`}>Record</button>
                                        </form>
                                        {advanceTotal > 0 && (
                                            <p className="att-advance-paid">
                                                {formatCurrency(advanceTotal)} paid
                                                <button type="button" className="icon-button att-delete" aria-label={`Delete advance for ${emp.name}`} title="Delete advance" onClick={() => deleteAdvancePayments(emp, advances.map(payment => payment.id))}>
                                                    <Trash2 size={15} />
                                                </button>
                                            </p>
                                        )}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}

function RoleSelect({ employee, value, label, onChange, disabled, tabIndex }: {
    employee: Employee;
    value: string;
    label: string;
    onChange: (role: string) => void;
    disabled?: boolean;
    tabIndex?: number;
}) {
    return (
        <select className="input att-control" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} title={value} disabled={disabled} tabIndex={tabIndex}>
            {getRoleOptions(employee).map(role => <option key={role} value={role}>{role}</option>)}
        </select>
    );
}

function SiteSelect({ options, value, label, onChange, disabled, tabIndex, needsChoice }: {
    options: Site[];
    value: string;
    label: string;
    onChange: (site: string) => void;
    disabled?: boolean;
    tabIndex?: number;
    /** Nothing is known about where this worker was, so ask instead of showing "No Site". */
    needsChoice?: boolean;
}) {
    return (
        <select
            className={`input att-control ${needsChoice ? 'needs-choice' : ''}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={label}
            title={options.find(site => site.id === value)?.name}
            disabled={disabled}
            tabIndex={tabIndex}
        >
            <option value="">{needsChoice ? 'Choose site' : 'No Site'}</option>
            {options.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
        </select>
    );
}

function StatusButtons({ name, records, tabIndex, onMark }: {
    name: string;
    records: Attendance[];
    tabIndex?: number;
    onMark: (status: AttendanceStatus) => void;
}) {
    // A 10-hour day is not a "Half Day", so no button is lit for short days.
    const dayStatus = isShortDay(records) ? null : getDayStatus(records);
    return (
        <div className="att-status" role="group" aria-label={`${name} attendance`}>
            {STATUS_ORDER.map(status => (
                <button
                    key={status}
                    type="button"
                    data-status={status}
                    tabIndex={tabIndex}
                    className={dayStatus === status ? ACTIVE_CLASS[status] : ''}
                    onClick={() => onMark(status)}
                    aria-pressed={dayStatus === status}
                    aria-label={`${name}: ${STATUS_LABELS[status]}`}
                >
                    {STATUS_LABELS[status]}
                </button>
            ))}
        </div>
    );
}

function DayHours({ records }: { records: Attendance[] }) {
    if (getDayStatus(records) === 'not-marked') return <span className="att-muted">Not marked</span>;
    return (
        <>
            <strong>{sumHours(records).toFixed(1)} h</strong>
            {isShortDay(records) && <span className="att-short">Short Day</span>}
        </>
    );
}

/** One shift. Times save once, when you leave the pair or press Enter, not on every keystroke. */
function ShiftTimes({ record, label, onSave, before, after }: {
    record: Attendance;
    label: string;
    onSave: (startTime: string, endTime: string) => string | null;
    before: ReactNode;
    after: ReactNode;
}) {
    const [startTime, setStartTime] = useState(record.startTime || '');
    const [endTime, setEndTime] = useState(record.endTime || '');
    const [error, setError] = useState<string | null>(null);
    const errorId = `shift-error-${record.id}`;

    const commit = () => {
        if (startTime === (record.startTime || '') && endTime === (record.endTime || '')) {
            setError(null);
            return;
        }
        setError(onSave(startTime, endTime));
    };

    const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
        const next = event.relatedTarget;
        if (next instanceof HTMLInputElement && event.currentTarget.contains(next)) return;
        commit();
    };

    const field = (name: string, value: string, setValue: (value: string) => void) => (
        <input
            type="time"
            className="input att-control"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
            aria-label={`${label} ${name} time`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
        />
    );

    return (
        <div>
            <div className="att-shift">
                {before}
                <div className="att-times" onBlur={handleBlur}>
                    {field('start', startTime, setStartTime)}
                    <span aria-hidden="true">to</span>
                    {field('end', endTime, setEndTime)}
                </div>
                {after}
            </div>
            {error && <p className="att-error" id={errorId} role="alert">{error} Not saved.</p>}
        </div>
    );
}

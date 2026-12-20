'use client';

import { useRef, useState } from 'react';
import type { ElementType, FocusEvent, FormEvent, ReactNode } from 'react';
import { useApp } from '@/lib/store';
import type { SaveResult } from '@/lib/store';
import { BadgeDollarSign, CalendarDays, ChevronLeft, ChevronRight, Check, Clock, Plus, Search, Timer, Trash2, UserCheck, X } from 'lucide-react';
import { Attendance, AttendanceStatus, Employee } from '@/lib/types';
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

const getStatusMeta = (records: Attendance[], totalHours: number) => {
    if (records.length === 0) {
        return {
            label: 'Not Marked',
            className: 'attendance-status-badge',
            cardClassName: 'attendance-card-not-marked'
        };
    }
    if (records.every(record => record.status === 'absent')) {
        return {
            label: 'Absent',
            className: 'attendance-status-badge attendance-status-absent',
            cardClassName: 'attendance-card-absent'
        };
    }
    if (totalHours >= 10.5) {
        return {
            label: 'Present',
            className: 'attendance-status-badge attendance-status-present',
            cardClassName: 'attendance-card-present'
        };
    }
    if (totalHours > 0) {
        return {
            label: totalHours === HALF_DAY_HOURS ? 'Half Day' : 'Short Day',
            className: 'attendance-status-badge attendance-status-half-day',
            cardClassName: 'attendance-card-half-day'
        };
    }

    return {
        label: 'Not Marked',
        className: 'attendance-status-badge',
        cardClassName: 'attendance-card-not-marked'
    };
};

export default function AttendancePage() {
    const { employees, attendance, payments, saveAttendanceDays, markAttendance, addAttendanceSegment, updateAttendanceSegment, deleteAttendanceSegment, addPayment, deletePayment, sites } = useApp();
    const [selectedDate, setSelectedDate] = useState(getSriLankaDate());
    const [searchQuery, setSearchQuery] = useState('');
    const [attendanceView, setAttendanceView] = useState<AttendanceView>('quick');
    const [quickFilter, setQuickFilter] = useState<QuickFilter>('not-marked');
    const [employeeSites, setEmployeeSites] = useState<Record<string, string>>({});
    const [employeeRoles, setEmployeeRoles] = useState<Record<string, string>>({});
    // Workers marked under the current filter stay in the list, so the next row never jumps under the mouse.
    const [keptIds, setKeptIds] = useState<ReadonlySet<string>>(new Set());
    const latestChange = useRef(0);
    const [advanceAmounts, setAdvanceAmounts] = useState<Record<string, string>>({});

    const activeEmployees = employees.filter(emp => emp.active);
    const filteredEmployees = activeEmployees.filter(emp =>
        emp.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
    const todaysRecords = attendance.filter(a => a.date === selectedDate);
    const activeEmployeeIds = new Set(activeEmployees.map(employee => employee.id));
    const activeTodaysRecords = todaysRecords.filter(record => activeEmployeeIds.has(record.employeeId));
    const activeSites = sites.filter(site => (site.status || 'active') === 'active');
    const dayStatuses = activeEmployees.map(employee =>
        getDayStatus(activeTodaysRecords.filter(record => record.employeeId === employee.id))
    );
    const presentCount = dayStatuses.filter(status => status === 'present').length;
    const halfDayCount = dayStatuses.filter(status => status === 'half-day').length;
    const absentCount = dayStatuses.filter(status => status === 'absent').length;
    const notMarkedCount = dayStatuses.filter(status => status === 'not-marked').length;
    const markedCount = activeEmployees.length - notMarkedCount;
    const totalHours = activeTodaysRecords.reduce((sum, record) => sum + getAttendanceHours(record), 0);
    const completionPercent = activeEmployees.length ? Math.round((markedCount / activeEmployees.length) * 100) : 0;
    const today = getSriLankaDate();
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

    const changeQuickFilter = (filter: QuickFilter) => {
        setQuickFilter(filter);
        setKeptIds(new Set());
    };

    const getPendingKey = (employeeId: string) => `${selectedDate}:${employeeId}`;

    const getRecords = (employeeId: string) => {
        return attendance
            .filter(a => a.employeeId === employeeId && a.date === selectedDate)
            .sort((a, b) => (a.createdAt || a.id).localeCompare(b.createdAt || b.id));
    };

    const getWorkRecords = (employeeId: string) => getRecords(employeeId).filter(record => record.status !== 'absent');

    const getEmployeeQuickStatus = (employeeId: string): EmployeeQuickStatus => getDayStatus(getRecords(employeeId));

    const getSelectedSite = (employeeId: string): string => {
        // Once a worker is marked, show exactly what is saved.
        const [saved] = getWorkRecords(employeeId);
        if (saved) return saved.site || '';

        const pending = employeeSites[getPendingKey(employeeId)];
        if (pending !== undefined) return pending;

        const lastWorkedSite = getLastWorkedSite(employeeId);
        if (lastWorkedSite) return lastWorkedSite;

        return activeSites.length > 0 ? activeSites[0].id : '';
    };

    // Most recent active site the employee worked at on or before the selected date.
    const getLastWorkedSite = (employeeId: string): string | undefined => {
        let latest: Attendance | undefined;

        for (const record of attendance) {
            if (record.employeeId !== employeeId || !record.site || record.status === 'absent') continue;
            const recordDate = record.date.slice(0, 10);
            if (recordDate > selectedDate) continue;
            if (!activeSites.some(site => site.id === record.site)) continue;

            const latestDate = latest?.date.slice(0, 10);
            if (
                !latest ||
                recordDate > latestDate! ||
                (recordDate === latestDate && (record.createdAt || record.id).localeCompare(latest.createdAt || latest.id) > 0)
            ) {
                latest = record;
            }
        }

        return latest?.site;
    };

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

    const setStatus = (employee: Employee, status: AttendanceStatus) => {
        const records = getRecords(employee.id);
        // Already exactly this: the second half of a double click changes nothing.
        if (records.length === 1 && getDayStatus(records) === status && sumHours(records) === STANDARD_HOURS[status]) return;

        setKeptIds(prev => new Set(prev).add(employee.id));
        const label = status === 'present' ? 'Present' : status === 'half-day' ? 'Half Day' : 'Absent';
        saveWithUndo([employee], `${employee.name}: ${label}`, () => markAttendance([buildDayRecord(employee, status)]));
    };

    const changeRole = (employee: Employee, role: string) => {
        const [saved] = getWorkRecords(employee.id);
        if (saved) updateSegmentRole(employee, saved, role);
        else setEmployeeRoles(prev => ({ ...prev, [getPendingKey(employee.id)]: role }));
    };

    const changeSite = (employee: Employee, site: string) => {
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

    const markRemainingPresent = async () => {
        const remaining = activeEmployees.filter(employee => getEmployeeQuickStatus(employee.id) === 'not-marked');
        if (remaining.length === 0) return;

        const people = remaining.length === 1 ? '1 worker' : `${remaining.length} workers`;
        const confirmed = await confirmDialog({
            title: `Mark ${people} present?`,
            message: `This sets a full day (08:00–18:30) on ${formatDisplayDate(selectedDate)} for everyone not marked yet.`
                + (markedCount > 0 ? `\nThe ${markedCount} already marked will not change.` : ''),
            confirmLabel: 'Mark Present',
            focusCancel: true,
        });
        if (!confirmed) return;

        await saveWithUndo(remaining, `${people} marked present`, () =>
            markAttendance(remaining.map(employee => buildDayRecord(employee, 'present')))
        );
    };

    const quickFilteredEmployees = filteredEmployees.filter(employee => {
        if (quickFilter === 'all' || keptIds.has(employee.id)) return true;

        return getEmployeeQuickStatus(employee.id) === quickFilter;
    });

    const quickFilterOptions: { value: QuickFilter; label: string }[] = [
        { value: 'not-marked', label: 'Not Marked' },
        { value: 'present', label: 'Present' },
        { value: 'half-day', label: 'Half / Short' },
        { value: 'absent', label: 'Absent' },
        { value: 'all', label: 'All' },
    ];

    return (
        <div className="shell attendance-page">
            <div className="page-header attendance-header flex-col md:flex-row gap-4 items-start md:items-end">
                <div>
                    <div className="page-kicker">Daily log</div>
                    <h1 className="page-title">Attendance</h1>
                    <p className="page-subtitle">Quickly mark today&apos;s crew, then open detailed entry only when shifts need edits.</p>
                </div>

                <div className="toolbar attendance-header-toolbar">
                    <div className="date-control attendance-date-control">
                        <button onClick={() => handleDateChange(-1)} className="icon-button" type="button" aria-label="Previous day">
                            <ChevronLeft size={20} />
                        </button>
                        <input
                            type="date"
                            value={selectedDate}
                            max={today}
                            aria-label="Attendance date"
                            onChange={(e) => handleSelectedDateChange(e.target.value)}
                            className="input"
                        />
                        <button onClick={() => handleDateChange(1)} className="icon-button" type="button" aria-label="Next day" disabled={isLatestDay}>
                            <ChevronRight size={20} />
                        </button>
                    </div>

                    <div className="search-box attendance-search-box">
                        <Search className="text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder="Search employee..."
                            className="input"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>

                    <div className="site-filter-tabs attendance-view-tabs" role="tablist" aria-label="Attendance view">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={attendanceView === 'card'}
                            className={`site-filter-tab ${attendanceView === 'card' ? 'active' : ''}`}
                            onClick={() => setAttendanceView('card')}
                        >
                            Detailed View
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={attendanceView === 'quick'}
                            className={`site-filter-tab ${attendanceView === 'quick' ? 'active' : ''}`}
                            onClick={() => setAttendanceView('quick')}
                        >
                            Quick Mark
                        </button>
                    </div>
                </div>
            </div>

            <div className="attendance-summary">
                <div className="attendance-focus">
                    <div className="flex justify-between items-start gap-4 mb-4">
                        <div>
                            <div className="page-kicker">Completion</div>
                            <h2 className="text-xl font-bold">{completionPercent}% marked</h2>
                            <p className="page-subtitle">
                                <strong>{markedCount} of {activeEmployees.length}</strong> employees marked
                            </p>
                        </div>
                        <div className="soft-icon">
                            <CalendarDays size={20} />
                        </div>
                    </div>
                    <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${completionPercent}%` }} />
                    </div>
                </div>
                <AttendanceStat label="Present" value={presentCount} icon={UserCheck} tone="success" />
                <AttendanceStat label="Not Marked" value={notMarkedCount} icon={Search} tone="warning" />
                <AttendanceStat label="Half / Short" value={halfDayCount} icon={Clock} tone="warning" />
                <AttendanceStat label="Absent" value={absentCount} icon={X} tone="danger" />
                <AttendanceStat label="Hours" value={totalHours.toFixed(1)} icon={Timer} tone="info" />
            </div>

            {attendanceView === 'quick' && (
                <div className="workbench-panel attendance-quick-panel">
                    <div className="workbench-header">
                        <div>
                            <h2 className="workbench-title">Quick Mark</h2>
                            <p className="workbench-meta">{markedCount} of {activeEmployees.length} employees marked, {notMarkedCount} not marked</p>
                        </div>
                        <div className="toolbar attendance-quick-toolbar">
                            <div className="site-filter-tabs attendance-filter-tabs" role="tablist" aria-label="Filter attendance records">
                                {quickFilterOptions.map(option => (
                                    <button
                                        key={option.value}
                                        type="button"
                                        role="tab"
                                        aria-selected={quickFilter === option.value}
                                        className={`site-filter-tab ${quickFilter === option.value ? 'active' : ''}`}
                                        onClick={() => changeQuickFilter(option.value)}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary attendance-mark-all"
                                onClick={markRemainingPresent}
                                disabled={notMarkedCount === 0}
                            >
                                <Check size={16} />
                                {notMarkedCount === 0 ? 'Everyone Is Marked' : `Mark Remaining ${notMarkedCount} Present`}
                            </button>
                        </div>
                    </div>

                    <div className="workbench-body">
                        {quickFilteredEmployees.length === 0 ? (
                            <div className="empty-state">
                                <div>
                                    <Search size={44} className="mx-auto" />
                                    <h3>{searchQuery ? 'No matching active employees' : 'No employees in this filter'}</h3>
                                    <p>{searchQuery ? 'Try a different name.' : 'Switch filters or mark attendance.'}</p>
                                </div>
                            </div>
                        ) : (
                            <div className="table-container attendance-quick-table">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Employee</th>
                                            <th>Role</th>
                                            <th>Site</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {quickFilteredEmployees.map(emp => {
                                            const records = getRecords(emp.id);
                                            const totalEmployeeHours = records.reduce((sum, record) => sum + getAttendanceHours(record), 0);
                                            const selectedRole = getSelectedRole(emp);
                                            const selectedSite = getSelectedSite(emp.id);
                                            const roleOptions = getRoleOptions(emp);
                                            const quickStatus = getEmployeeQuickStatus(emp.id);
                                            const shiftCount = getWorkRecords(emp.id).length;
                                            const isShortDay = quickStatus === 'half-day' && totalEmployeeHours !== HALF_DAY_HOURS;
                                            const isDone = quickFilter !== 'all' && quickStatus !== quickFilter;

                                            return (
                                                <tr key={emp.id} className={`attendance-quick-row ${isDone ? 'is-done' : ''}`}>
                                                    <td data-label="Employee">
                                                        <div className="employee-cell">
                                                            <div className="avatar-sm">{isDone ? <Check size={16} aria-hidden="true" /> : emp.name.charAt(0).toUpperCase()}</div>
                                                            <div className="min-w-0">
                                                                <div className="font-bold text-[var(--color-text-main)]">{emp.name}</div>
                                                                <div className="subtle-line">
                                                                    {quickStatus === 'not-marked'
                                                                        ? 'Not marked'
                                                                        : `${isShortDay ? 'Short day, ' : ''}${totalEmployeeHours.toFixed(1)}h`}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    {shiftCount > 1 ? (
                                                        <td data-label="Role and site" colSpan={2}>
                                                            <button type="button" className="btn btn-outline attendance-split-link" onClick={() => setAttendanceView('card')}>
                                                                {shiftCount} shifts: edit in Detailed View
                                                            </button>
                                                        </td>
                                                    ) : (
                                                        <>
                                                            <td data-label="Role">
                                                                <select
                                                                    value={selectedRole}
                                                                    onChange={(e) => changeRole(emp, e.target.value)}
                                                                    disabled={quickStatus === 'absent'}
                                                                    className="input attendance-quick-select"
                                                                    aria-label={`${emp.name} role`}
                                                                >
                                                                    {roleOptions.map(role => (
                                                                        <option key={role} value={role}>{role}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td data-label="Site">
                                                                <select
                                                                    className="input attendance-quick-select"
                                                                    value={quickStatus === 'absent' ? '' : selectedSite}
                                                                    onChange={(e) => changeSite(emp, e.target.value)}
                                                                    disabled={quickStatus === 'absent'}
                                                                    aria-label={`${emp.name} site`}
                                                                >
                                                                    <option value="">No Site</option>
                                                                    {getSiteOptions(selectedSite).map(s => (
                                                                        <option key={s.id} value={s.id}>{s.name}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                        </>
                                                    )}
                                                    <td data-label="Status">
                                                        <div className="attendance-quick-status-actions">
                                                            <button
                                                                type="button"
                                                                onClick={() => setStatus(emp, 'present')}
                                                                aria-pressed={quickStatus === 'present'}
                                                                aria-label={`${emp.name}: Present`}
                                                                className={`btn btn-attendance attendance-quick-status-button ${quickStatus === 'present' ? 'active-present' : ''}`}
                                                            >
                                                                Present
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setStatus(emp, 'half-day')}
                                                                aria-pressed={(quickStatus === 'half-day' && !isShortDay)}
                                                                aria-label={`${emp.name}: Half Day`}
                                                                className={`btn btn-attendance attendance-quick-status-button ${(quickStatus === 'half-day' && !isShortDay) ? 'active-halfday' : ''}`}
                                                            >
                                                                Half Day
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setStatus(emp, 'absent')}
                                                                aria-pressed={quickStatus === 'absent'}
                                                                aria-label={`${emp.name}: Absent`}
                                                                className={`btn btn-attendance attendance-quick-status-button ${quickStatus === 'absent' ? 'active-absent' : ''}`}
                                                            >
                                                                Absent
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {attendanceView === 'card' && (
                <div className="attendance-grid">
                    {filteredEmployees.length === 0 ? (
                        <div className="empty-state col-span-full">
                            <div>
                                <Search size={44} className="mx-auto" />
                                <h3>{searchQuery ? 'No matching active employees' : 'No active employees'}</h3>
                                <p>{searchQuery ? 'Try a different name.' : 'Reactivate or add employees before marking attendance.'}</p>
                            </div>
                        </div>
                    ) : (
                        filteredEmployees.map(emp => {
                            const records = getRecords(emp.id);
                            const workRecords = records.filter(record => record.status !== 'absent' || record.startTime || record.endTime);
                            const totalEmployeeHours = records.reduce((sum, record) => sum + getAttendanceHours(record), 0);
                            const selectedRole = getSelectedRole(emp);
                            const selectedSite = getSelectedSite(emp.id);
                            const effectiveRate = getApplicableDailyRate(emp, selectedRole, selectedDate);
                            const roleOptions = getRoleOptions(emp);
                            const statusMeta = getStatusMeta(records, totalEmployeeHours);
                            const isAbsentOnly = records.length > 0 && records.every(record => record.status === 'absent');
                            const paidAdvancePayments = payments.filter(payment =>
                                payment.employeeId === emp.id && payment.date === selectedDate && payment.type === 'advance'
                            );
                            const paidAdvance = paidAdvancePayments.reduce((sum, payment) => sum + payment.amount, 0);

                            return (
                                <div key={emp.id} className={`card attendance-card card-interactive ${statusMeta.cardClassName}`}>
                                    <div className="attendance-card-header">
                                        <div className="min-w-0">
                                            <h3>{emp.name}</h3>
                                            <div className="attendance-card-meta">
                                                <span>{emp.role}</span>
                                                <span className="attendance-rate-muted">Rate {formatCurrency(effectiveRate)}</span>
                                            </div>
                                        </div>
                                        <div className="attendance-card-badges">
                                            <span className="badge">{totalEmployeeHours.toFixed(1)}h</span>
                                            <span className={statusMeta.className}>{statusMeta.label}</span>
                                        </div>
                                    </div>

                                    {/* Once marked, each shift below has its own role and site. */}
                                    {records.length === 0 && (
                                        <div className="attendance-card-controls">
                                            <label>
                                                <span>Role</span>
                                                <select
                                                    value={selectedRole}
                                                    onChange={(e) => changeRole(emp, e.target.value)}
                                                    className="input"
                                                >
                                                    {roleOptions.map(role => (
                                                        <option key={role} value={role}>{role}</option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label>
                                                <span>Site</span>
                                                <select
                                                    className="input"
                                                    value={selectedSite}
                                                    onChange={(e) => changeSite(emp, e.target.value)}
                                                >
                                                    <option value="">No Site</option>
                                                    {getSiteOptions(selectedSite).map(s => (
                                                        <option key={s.id} value={s.id}>{s.name}</option>
                                                    ))}
                                                </select>
                                            </label>
                                        </div>
                                    )}

                                    <div className="attendance-quick-actions">
                                        <button
                                            onClick={() => setStatus(emp, 'present')}
                                            className={`btn btn-attendance ${totalEmployeeHours >= 10.5 ? 'active-present' : ''}`}
                                            title="Present"
                                        >
                                            <Check size={14} />
                                            <span>Present</span>
                                        </button>

                                        <button
                                            onClick={() => setStatus(emp, 'half-day')}
                                            className={`btn btn-attendance ${!isAbsentOnly && totalEmployeeHours === HALF_DAY_HOURS ? 'active-halfday' : ''}`}
                                            title="Half Day"
                                        >
                                            <Clock size={14} />
                                            <span>Half Day</span>
                                        </button>

                                        <button
                                            onClick={() => setStatus(emp, 'absent')}
                                            className={`btn btn-attendance ${isAbsentOnly ? 'active-absent' : ''}`}
                                            title="Absent"
                                        >
                                            <X size={14} />
                                            <span>Absent</span>
                                        </button>
                                    </div>

                                    {workRecords.length > 0 && (
                                        <div className="attendance-segments-clean">
                                            <div className="attendance-segments-title">
                                                <span>Work Segments</span>
                                                <strong>{workRecords.length}</strong>
                                            </div>
                                            {workRecords.map(record => {
                                                const recordRole = record.role || emp.role;
                                                const recordRate = getApplicableDailyRate(emp, recordRole, record.date);
                                                return (
                                                    <div key={record.id} className="attendance-segment-clean">
                                                        <div className="attendance-segment-grid">
                                                            <select
                                                                className="input"
                                                                value={recordRole}
                                                                onChange={(e) => updateSegmentRole(emp, record, e.target.value)}
                                                                aria-label={`${emp.name} segment role`}
                                                            >
                                                                {roleOptions.map(role => (
                                                                    <option key={role} value={role}>{role}</option>
                                                                ))}
                                                            </select>
                                                            <select
                                                                className="input"
                                                                value={record.site || ''}
                                                                onChange={(e) => updateSegmentSite(emp, record, e.target.value)}
                                                                aria-label={`${emp.name} segment site`}
                                                            >
                                                                <option value="">No Site</option>
                                                                {getSiteOptions(record.site).map(s => (
                                                                    <option key={s.id} value={s.id}>{s.name}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <SegmentTimes
                                                            key={`${record.startTime}-${record.endTime}`}
                                                            record={record}
                                                            name={emp.name}
                                                            onSave={(start, end) => updateSegmentTimes(emp, record, start, end)}
                                                        >
                                                            <div className="attendance-segment-actions">
                                                                <span className="segment-hours">{getAttendanceHours(record).toFixed(1)}h</span>
                                                                <button
                                                                    className="icon-button attendance-delete-segment"
                                                                    type="button"
                                                                    title="Delete segment"
                                                                    aria-label={`Delete ${emp.name} segment`}
                                                                    onClick={() => deleteSegment(emp, record)}
                                                                >
                                                                    <Trash2 size={15} />
                                                                </button>
                                                            </div>
                                                        </SegmentTimes>
                                                        <div className="attendance-rate-muted">Segment rate {formatCurrency(recordRate)}</div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    <button
                                        className="btn btn-outline attendance-add-segment"
                                        type="button"
                                        onClick={() => addSegment(emp)}
                                    >
                                        <Plus size={16} />
                                        Add Segment
                                    </button>

                                    <form className="attendance-advance-form" onSubmit={(event) => recordAdvancePayment(event, emp)}>
                                        <div className="attendance-advance-entry">
                                            <label>
                                                <span>Advance Amount</span>
                                                <input
                                                    type="number"
                                                    className="input"
                                                    placeholder="0.00"
                                                    value={advanceAmounts[getPendingKey(emp.id)] || ''}
                                                    onChange={(e) => setAdvanceAmounts(prev => ({ ...prev, [getPendingKey(emp.id)]: e.target.value }))}
                                                    min="1"
                                                    step="1"
                                                />
                                            </label>
                                            <button className="btn btn-outline attendance-advance-button" type="submit">
                                                <BadgeDollarSign size={16} />
                                                Paid
                                            </button>
                                        </div>
                                        {paidAdvance > 0 && (
                                            <div className="attendance-advance-paid">
                                                <div className="attendance-advance-paid-copy">
                                                    <span>Advance Paid</span>
                                                    <strong>{formatCurrency(paidAdvance)}</strong>
                                                </div>
                                                <button
                                                    className="icon-button attendance-advance-delete"
                                                    type="button"
                                                    title="Delete advance payment"
                                                    onClick={() => deleteAdvancePayments(emp, paidAdvancePayments.map(payment => payment.id))}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        )}
                                    </form>
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div >
    );
}

/** Start and end time for one shift. Saves once, when you leave the pair or press Enter, not on every keystroke. */
function SegmentTimes({ record, name, onSave, children }: {
    record: Attendance;
    name: string;
    onSave: (startTime: string, endTime: string) => string | null;
    children: ReactNode;
}) {
    const [startTime, setStartTime] = useState(record.startTime || '');
    const [endTime, setEndTime] = useState(record.endTime || '');
    const [error, setError] = useState<string | null>(null);
    const errorId = `segment-error-${record.id}`;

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
        if (event.target instanceof HTMLInputElement) commit();
    };

    const field = (label: string, value: string, setValue: (value: string) => void) => (
        <label className="attendance-time-field">
            <span>{label}</span>
            <input
                type="time"
                className="input attendance-time-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
                aria-label={`${name} segment ${label.toLowerCase()} time`}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
            />
        </label>
    );

    return (
        <>
            <div className="attendance-segment-time-panel" onBlur={handleBlur}>
                {field('Start', startTime, setStartTime)}
                {field('End', endTime, setEndTime)}
                {children}
            </div>
            {error && <p className="attendance-time-error" id={errorId} role="alert">{error} Not saved.</p>}
        </>
    );
}

function AttendanceStat({ label, value, icon: Icon, tone }: {
    label: string | number;
    value: string | number;
    icon: ElementType;
    tone: 'success' | 'warning' | 'danger' | 'info';
}) {
    const className = tone === 'danger' ? 'soft-icon danger' : tone === 'info' ? 'soft-icon info' : tone === 'warning' ? 'soft-icon primary' : 'soft-icon';

    return (
        <div className="insight-card">
            <div>
                <span>{label}</span>
                <strong>{value}</strong>
            </div>
            <div className={className}>
                <Icon size={20} />
            </div>
        </div>
    );
}

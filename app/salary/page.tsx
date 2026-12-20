'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/lib/store';
import { usePlan } from '@/lib/usePlan';
import { PlanNotice } from '@/components/PlanNotice';
import { BalancesNotice } from '@/components/BalancesNotice';
import { UnsentPayments } from '@/components/UnsentPayments';
import { Modal } from '@/components/Modal';
import { PayModal } from '@/components/PayModal';
import { PayManyModal } from '@/components/PayManyModal';
import { DayPicker } from '@/components/DayPicker';
import { confirmDialog, toast } from '@/lib/feedback';
import { Download, Loader2, Paperclip, Pencil, Search, Trash2, X } from 'lucide-react';
import { formatDisplayDate, getCurrentMonthRange, getSriLankaDate } from '@/lib/dateUtils';
import { Employee } from '@/lib/types';
import { getBalanceTotals, getWorkerBalance } from '@/lib/balances';
import { calculateAttendanceSegmentCosts, getAttendanceHours } from '@/lib/salary';
import { downloadCSV } from '@/lib/exportUtils';
import { getAttachmentSignedUrl } from '@/lib/storage';
import { discardReceipt, RECEIPT_FILE_TYPES, uploadReceipt } from '@/lib/receipts';
import { formatCurrency } from '@/lib/currency';

const formatPaymentType = (type?: string) => {
    if (type === 'advance') return 'Advance';
    if (type === 'bonus') return 'Bonus';
    return 'Salary';
};

type PaymentFilter = 'all' | 'owed' | 'paid' | 'settled';

export default function SalaryPage() {
    const { employees, attendance, payments, user, addPayment, addPayments, updatePayment, deletePayment, sites, balancesStatus, waitingPaymentIds } = useApp();
    // Without every pay record, the amounts owed would be wrong, so none are shown and Pay is off.
    const balancesKnown = balancesStatus === 'ready' || balancesStatus === 'stale';
    const showAmount = (amount: number) => balancesKnown ? formatCurrency(amount) : '—';
    const { guardFeature } = usePlan();
    const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
    const [viewDetailsEmployee, setViewDetailsEmployee] = useState<string | null>(null);
    const [today, setToday] = useState(getSriLankaDate());
    const [selectedDate, setSelectedDate] = useState(today);
    const [isPaymentLogOpen, setIsPaymentLogOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [filter, setFilter] = useState<PaymentFilter>('all');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    // The workers in the open "Pay several" window, fixed when it opens.
    const [payingIds, setPayingIds] = useState<string[] | null>(null);

    // Edit Payment State
    const [editingPayment, setEditingPayment] = useState<{ id: string, amount: string, date: string, notes: string, receiptPath?: string } | null>(null);
    const [initialEditReceiptPath, setInitialEditReceiptPath] = useState<string | undefined>(undefined);
    const [isUploadingEditReceipt, setIsUploadingEditReceipt] = useState(false);
    const editReceiptInputRef = useRef<HTMLInputElement>(null);
    // Changes each time the edit window opens or closes, so a slow upload can't land in another payment.
    const editSessionRef = useRef(0);

    // A page left open overnight moves on to the new day.
    useEffect(() => {
        const checkDate = () => {
            const now = getSriLankaDate();
            if (now === today) return;
            setToday(now);
            if (selectedDate === today) setSelectedDate(now);
        };
        const timer = window.setInterval(checkDate, 30000);
        document.addEventListener('visibilitychange', checkDate);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', checkDate);
        };
    }, [today, selectedDate]);

    /** A receipt uploaded in this edit but not saved yet. The saved receipt is never deleted here. */
    const getUnsavedReceipt = () => editingPayment?.receiptPath !== initialEditReceiptPath ? editingPayment?.receiptPath : undefined;

    const handleEditReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !user) return;

        const session = editSessionRef.current;
        setIsUploadingEditReceipt(true);
        const path = await uploadReceipt(file, user.id);
        if (editSessionRef.current !== session) {
            discardReceipt(path ?? undefined);
            return;
        }
        setIsUploadingEditReceipt(false);
        if (!path) return;
        discardReceipt(getUnsavedReceipt());
        setEditingPayment(prev => prev ? { ...prev, receiptPath: path } : prev);
    };

    const endEditing = () => {
        editSessionRef.current += 1;
        setIsUploadingEditReceipt(false);
        setEditingPayment(null);
        setInitialEditReceiptPath(undefined);
    };

    const handleCloseEditPaymentModal = () => {
        discardReceipt(getUnsavedReceipt());
        endEditing();
    };

    const handleOpenReceipt = async (path: string) => {
        // Deliberately no noopener/noreferrer here: those make window.open() return null,
        // and we need the reference below to navigate the tab once the signed URL resolves.
        const newTab = window.open('', '_blank');
        const url = await getAttachmentSignedUrl('payment-receipts', path);
        if (url && newTab) {
            newTab.opener = null;
            newTab.location.href = url;
        } else {
            newTab?.close();
            toast.error('Could not open receipt', { description: 'Please check your connection and try again.' });
        }
    };

    const handleDateChange = (date: string) => {
        if (!date) return;
        if (date > today) {
            toast.error("You can't pick a future date", { key: 'future-date', description: `The latest day is today, ${formatDisplayDate(today)}.` });
            return;
        }
        setSelectedDate(date);
    };

    const todaysPayments = payments.filter(p => p.date === selectedDate);
    const totalPaidToday = todaysPayments.reduce((sum, p) => sum + p.amount, 0);

    // Calculation Logic
    const getFinancials = (employee: Employee) => {
        const worker = getWorkerBalance(employee, attendance, payments);
        const empAttendance = attendance.filter(a => a.employeeId === employee.id);

        return {
            ...worker,
            totalEarned: worker.earned,
            totalPaid: worker.paid,
            totalHours: empAttendance.reduce((sum, record) => sum + getAttendanceHours(record), 0),
            daysPresent: new Set(empAttendance.filter(a => getAttendanceHours(a) > 0).map(a => a.date)).size,
        };
    };

    const handlePay = async (employee: Employee, { amount, date, receiptPath }: { amount: number; date: string; receiptPath?: string }) => {
        if (!balancesKnown) return;

        const saved = await addPayment({
            employeeId: employee.id,
            amount,
            date,
            type: 'salary',
            notes: 'Manual Payment',
            receiptPath
        });
        if (saved) toast.success(`Payment of ${formatCurrency(amount)} recorded`, { description: `${employee.name}, ${formatDisplayDate(date)}` });
    };

    const handlePayMany = async (list: { employeeId: string; amount: number }[], date: string) => {
        if (!balancesKnown) return;

        setSelectedIds(new Set());
        const results = await addPayments(list.map(item => ({ ...item, date, type: 'salary' as const, notes: 'Manual Payment' })));

        const saved = list.filter((_, index) => results[index] === 'saved');
        if (saved.length > 0) {
            toast.success(`${saved.length === 1 ? '1 payment' : `${saved.length} payments`} recorded`, {
                description: `${formatCurrency(saved.reduce((sum, item) => sum + item.amount, 0))} in total, ${formatDisplayDate(date)}`,
            });
        }
        // Tick the ones that failed again, so they can be tried without looking for them.
        const failedIds = list.filter((_, index) => results[index] === 'failed').map(item => item.employeeId);
        if (failedIds.length > 0) setSelectedIds(prev => new Set([...prev, ...failedIds]));
    };

    const handleDeletePayment = async (payment: { id: string; amount: number; date: string }) => {
        const confirmed = await confirmDialog({
            title: `Delete payment of ${formatCurrency(payment.amount)}?`,
            message: `Paid on ${formatDisplayDate(payment.date)}.\nThe employee's balance will go up by this amount. This cannot be undone.`,
            confirmLabel: 'Delete Payment',
            tone: 'danger',
        });
        if (!confirmed) return;

        if (await deletePayment(payment.id)) toast.success('Payment deleted');
    };

    const currentMonthRange = getCurrentMonthRange();
    const activeEmployee = selectedEmployee ? employees.find(e => e.id === selectedEmployee) : null;
    const detailsEmployee = viewDetailsEmployee ? employees.find(e => e.id === viewDetailsEmployee) : null;
    const employeeFinancials = employees.map(employee => ({
        employee,
        financials: getFinancials(employee),
    }));
    type FinancialRow = (typeof employeeFinancials)[number];
    const isOwed = ({ financials }: FinancialRow) => financials.state === 'owed';

    const query = searchTerm.trim().toLowerCase();
    const searchedFinancials = employeeFinancials
        .filter(({ employee }) => [employee.name, employee.role, employee.nic].some(text => text?.toLowerCase().includes(query)))
        .sort((a, b) => balancesKnown
            ? b.financials.balance - a.financials.balance
            : a.employee.name.localeCompare(b.employee.name));
    const paidOnDateIds = new Set(todaysPayments.map(payment => payment.employeeId));
    const isPastDay = selectedDate !== today;
    const filterOptions: { value: PaymentFilter; label: string; matches: (row: FinancialRow) => boolean }[] = [
        { value: 'all', label: 'All', matches: () => true },
        { value: 'owed', label: 'Balance Due', matches: isOwed },
        { value: 'paid', label: isPastDay ? 'Paid That Day' : 'Paid Today', matches: ({ employee }) => paidOnDateIds.has(employee.id) },
        { value: 'settled', label: 'Settled', matches: row => !isOwed(row) },
    ];
    // Without balances the filters can't be trusted, so everyone is listed.
    const activeFilter = filterOptions.find(option => option.value === (balancesKnown ? filter : 'all'))!;
    const filteredFinancials = searchedFinancials.filter(activeFilter.matches);

    // Only workers with a balance can be ticked. Ticks stay when the search or filter changes.
    const selectedRows = balancesKnown ? employeeFinancials.filter(row => selectedIds.has(row.employee.id) && isOwed(row)) : [];
    const selectableRows = balancesKnown ? filteredFinancials.filter(isOwed) : [];
    const visibleSelectedCount = selectableRows.filter(({ employee }) => selectedIds.has(employee.id)).length;
    const hiddenSelectedCount = selectedRows.length - visibleSelectedCount;
    const payingWorkers = payingIds
        ? employeeFinancials
            .filter(({ employee }) => payingIds.includes(employee.id))
            .sort((a, b) => payingIds.indexOf(a.employee.id) - payingIds.indexOf(b.employee.id))
            .map(({ employee, financials }) => ({ id: employee.id, name: employee.name, balance: financials.balance }))
        : [];

    const toggleSelected = (ids: string[], isSelected: boolean) => setSelectedIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => isSelected ? next.add(id) : next.delete(id));
        return next;
    });

    const openPayMany = () => setPayingIds(
        [...selectedRows].sort((a, b) => b.financials.balance - a.financials.balance).map(({ employee }) => employee.id)
    );

    const totalEarnedAll = employeeFinancials.reduce((sum, item) => sum + item.financials.totalEarned, 0);
    const totalPaidAll = employeeFinancials.reduce((sum, item) => sum + item.financials.totalPaid, 0);
    const { workersOwed, workersPaidAhead, youOwe, paidAhead } = getBalanceTotals(employeeFinancials.map(item => item.financials));

    const handleExportLedgerCSV = () => {
        if (!guardFeature('exports')) return;
        const rows: (string | number)[][] = filteredFinancials.map(({ employee, financials }) => [
            employee.name,
            employee.role,
            financials.totalHours.toFixed(1),
            financials.totalEarned.toFixed(2),
            financials.totalPaid.toFixed(2),
            financials.balance.toFixed(2),
        ]);

        downloadCSV(
            `payroll-ledger_${getSriLankaDate()}.csv`,
            ['Employee', 'Role', 'Total Hours', 'Earned', 'Paid', 'Balance Due'],
            rows
        );
    };

    const handleExportPaymentLogCSV = () => {
        if (!guardFeature('exports')) return;
        const rows: (string | number)[][] = todaysPayments.map(p => {
            const emp = employees.find(e => e.id === p.employeeId);
            return [emp?.name || 'Unknown', formatPaymentType(p.type), p.notes || '', p.amount];
        });

        downloadCSV(
            `payment-log_${selectedDate}.csv`,
            ['Employee', 'Type', 'Notes', 'Amount'],
            rows
        );
    };

    const renderEmptyState = () => {
        if (employees.length === 0) {
            return (
                <div className="att-empty">
                    <h3>{balancesKnown ? 'No workers yet' : "Workers haven't loaded"}</h3>
                    <p>{balancesKnown ? 'Add your workers first, then pay them here.' : 'They will show here once they load.'}</p>
                    {balancesKnown && <Link href="/employees" className="btn btn-outline">Go to Employees</Link>}
                </div>
            );
        }
        if (searchedFinancials.length === 0) {
            return (
                <div className="att-empty">
                    <h3>No worker matches “{searchTerm.trim()}”</h3>
                    <p>Search looks at names, roles and NIC numbers.</p>
                    <button type="button" className="btn btn-outline" onClick={() => setSearchTerm('')}>Clear search</button>
                </div>
            );
        }
        return (
            <div className="att-empty">
                <h3>Nobody under “{activeFilter.label}”</h3>
                <p>{query ? 'Workers match your search, but this filter hides them.' : 'Show all workers to see the full list.'}</p>
                <button type="button" className="btn btn-outline" onClick={() => setFilter('all')}>Show all</button>
            </div>
        );
    };

    return (
        <div className="shell payments-page">
            <PlanNotice feature="wages" />
            <header className="att-header">
                <div>
                    <h1 className="page-title">Payments</h1>
                    <p className="page-subtitle">See who has a balance due, and pay one or many.</p>
                </div>
                <div className="att-header-tools">
                    <DayPicker value={selectedDate} today={today} onChange={handleDateChange} label="Payment date" />
                    <button type="button" className="btn btn-outline" onClick={() => setIsPaymentLogOpen(true)} disabled={!balancesKnown}>
                        Payment Log{balancesKnown && ` (${todaysPayments.length})`}
                    </button>
                    <button type="button" className="btn btn-outline" onClick={handleExportLedgerCSV} disabled={filteredFinancials.length === 0 || !balancesKnown}>
                        <Download size={16} aria-hidden="true" />
                        Export CSV
                    </button>
                </div>
            </header>

            <BalancesNotice />
            <UnsentPayments />

            <section className="workbench-panel att-panel" aria-label="Workers and balances">
                <div className="att-summary pay-summary">
                    <p className={youOwe > 0 && balancesKnown ? 'pay-summary-due' : ''}>Balance Due <strong>{showAmount(youOwe)}</strong></p>
                    <p>Workers with a balance <strong>{balancesKnown ? workersOwed.length : '—'}</strong></p>
                    {balancesKnown && workersPaidAhead.length > 0 && (
                        <p>Paid Ahead <strong>{formatCurrency(paidAhead)}</strong></p>
                    )}
                    <p>Total Earned <strong>{showAmount(totalEarnedAll)}</strong></p>
                    <p>Paid All Time <strong>{showAmount(totalPaidAll)}</strong></p>
                </div>

                <div className="att-filters">
                    <div className="att-toggle" role="group" aria-label="Filter workers">
                        {filterOptions.map(option => (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={activeFilter.value === option.value}
                                onClick={() => setFilter(option.value)}
                                disabled={!balancesKnown && option.value !== 'all'}
                            >
                                {option.label}{' '}
                                {(balancesKnown || option.value === 'all') && <span>{searchedFinancials.filter(option.matches).length}</span>}
                            </button>
                        ))}
                    </div>
                    <div className="att-search">
                        <Search size={17} aria-hidden="true" />
                        <input
                            type="text"
                            placeholder="Search name, role or NIC"
                            aria-label="Search workers by name, role or NIC"
                            value={searchTerm}
                            onChange={event => setSearchTerm(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Escape') setSearchTerm(''); }}
                        />
                        {searchTerm && (
                            <button type="button" onClick={() => setSearchTerm('')} aria-label="Clear search"><X size={16} /></button>
                        )}
                    </div>
                </div>

                {filteredFinancials.length === 0 ? renderEmptyState() : (
                    <table className="pay-table pay-list">
                        <thead>
                            <tr>
                                <th scope="col" className="pay-tick">
                                    <input
                                        type="checkbox"
                                        aria-label="Select everyone shown with a balance due"
                                        title="Select everyone shown with a balance due"
                                        ref={element => {
                                            if (element) element.indeterminate = visibleSelectedCount > 0 && visibleSelectedCount < selectableRows.length;
                                        }}
                                        checked={selectableRows.length > 0 && visibleSelectedCount === selectableRows.length}
                                        disabled={selectableRows.length === 0}
                                        onChange={event => toggleSelected(selectableRows.map(({ employee }) => employee.id), event.target.checked)}
                                    />
                                </th>
                                <th scope="col">Worker</th>
                                <th scope="col" className="pay-number pay-wide">Rate</th>
                                <th scope="col" className="pay-number pay-wide">Hours</th>
                                <th scope="col" className="pay-number">Earned</th>
                                <th scope="col" className="pay-number">Paid</th>
                                <th scope="col" className="pay-number">Balance</th>
                                <th scope="col">Status</th>
                                <th scope="col"><span className="sr-only">Actions</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredFinancials.map(({ employee: emp, financials }) => {
                                const { totalEarned, totalPaid, balance, totalHours, state } = financials;
                                const owed = balancesKnown && state === 'owed';
                                const isSelected = owed && selectedIds.has(emp.id);
                                const isPaidOnDate = balancesKnown && paidOnDateIds.has(emp.id);
                                return (
                                    <tr key={emp.id} className={isSelected ? 'is-selected' : ''}>
                                        <td className="pay-tick">
                                            <input
                                                type="checkbox"
                                                aria-label={`Select ${emp.name}`}
                                                checked={isSelected}
                                                disabled={!owed}
                                                onChange={event => toggleSelected([emp.id], event.target.checked)}
                                            />
                                        </td>
                                        <th scope="row">
                                            <span className="pay-worker">{emp.name}</span> <span className="pay-role">{emp.role}</span>
                                        </th>
                                        <td className="pay-number pay-wide">{formatCurrency(emp.dailyRate)}</td>
                                        <td className="pay-number pay-wide">{balancesKnown ? totalHours.toFixed(1) : '—'}</td>
                                        <td className="pay-number">{showAmount(totalEarned)}</td>
                                        <td className="pay-number">{showAmount(totalPaid)}</td>
                                        <td className={`pay-number pay-balance ${owed ? 'is-owed' : ''}`}>{showAmount(state === 'settled' ? 0 : balance)}</td>
                                        <td className="pay-status">
                                            {!balancesKnown ? 'Not loaded'
                                                : isPaidOnDate ? <strong>{isPastDay ? `Paid ${formatDisplayDate(selectedDate)}` : 'Paid today'}</strong>
                                                    : owed ? 'Payment recommended' : 'No outstanding balance'}
                                            {payments.some(p => p.employeeId === emp.id && waitingPaymentIds.includes(p.id)) && (
                                                <span className="payment-waiting-badge">Payment waiting to send</span>
                                            )}
                                        </td>
                                        <td>
                                            <div className="pay-row-actions">
                                                <button
                                                    type="button"
                                                    onClick={() => setViewDetailsEmployee(emp.id)}
                                                    className="btn btn-outline"
                                                    disabled={!balancesKnown}
                                                    aria-label={`Details for ${emp.name}`}
                                                >
                                                    Details
                                                </button>
                                                <Link
                                                    href={`/salary/payslip/${emp.id}?start=${currentMonthRange.start}&end=${currentMonthRange.end}`}
                                                    className="btn btn-outline"
                                                    aria-label={`Payslip for ${emp.name}`}
                                                >
                                                    Payslip
                                                </Link>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedEmployee(emp.id)}
                                                    className={`btn ${owed && selectedRows.length === 0 ? 'btn-primary' : 'btn-outline'}`}
                                                    disabled={!balancesKnown}
                                                    aria-label={`Pay ${emp.name}`}
                                                >
                                                    Pay
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </section>

            {selectedRows.length > 0 && (
                <div className="pay-select-bar" role="region" aria-label="Selected workers">
                    <span aria-live="polite">
                        {selectedRows.length === 1 ? '1 worker' : `${selectedRows.length} workers`} selected
                        {hiddenSelectedCount > 0 && ` (${hiddenSelectedCount} not shown here)`}
                    </span>
                    <strong>{formatCurrency(selectedRows.reduce((sum, { financials }) => sum + financials.balance, 0))}</strong>
                    <button type="button" className="pay-select-clear" onClick={() => setSelectedIds(new Set())}>Clear</button>
                    <button type="button" className="btn btn-primary" onClick={openPayMany}>Pay Selected</button>
                </div>
            )}

            {payingWorkers.length > 0 && (
                <PayManyModal
                    workers={payingWorkers}
                    initialDate={selectedDate}
                    onPay={handlePayMany}
                    onClose={() => setPayingIds(null)}
                />
            )}

            {isPaymentLogOpen && (
                <Modal onClose={() => setIsPaymentLogOpen(false)} className="payment-log-modal">
                    <div className="modal-header">
                        <div>
                            <h2 className="modal-title">Payment Log</h2>
                            <p className="modal-subtitle">{isPastDay ? '' : 'Today, '}{formatDisplayDate(selectedDate)}. Total paid: {showAmount(totalPaidToday)}</p>
                        </div>
                        <div className="flex items-center gap-3">
                            {todaysPayments.length > 0 && (
                                <button type="button" className="btn btn-outline btn-sm" onClick={handleExportPaymentLogCSV}>
                                    <Download size={16} aria-hidden="true" />
                                    Export CSV
                                </button>
                            )}
                            <button onClick={() => setIsPaymentLogOpen(false)} className="icon-button" type="button" aria-label="Close">
                                <X size={20} />
                            </button>
                        </div>
                    </div>
                    {todaysPayments.length === 0 ? (
                        <p className="modal-subtitle">No payments recorded for this date.</p>
                    ) : (
                        <table className="pay-table">
                            <thead>
                                <tr>
                                    <th scope="col">Worker</th>
                                    <th scope="col">Type</th>
                                    <th scope="col">Notes</th>
                                    <th scope="col" className="pay-number">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {todaysPayments.map(p => (
                                    <tr key={p.id}>
                                        <th scope="row"><span className="pay-worker">{employees.find(e => e.id === p.employeeId)?.name || 'Unknown'}</span></th>
                                        <td>
                                            <span className={`payment-type-badge payment-type-${p.type || 'salary'}`}>{formatPaymentType(p.type)}</span>
                                            {waitingPaymentIds.includes(p.id) && <span className="payment-waiting-badge">Waiting to send</span>}
                                        </td>
                                        <td className="pay-log-notes">
                                            {p.notes}
                                            {p.receiptPath && (
                                                <button
                                                    type="button"
                                                    className="receipt-attachment-link ml-2"
                                                    onClick={() => handleOpenReceipt(p.receiptPath!)}
                                                    title="View receipt"
                                                >
                                                    <Paperclip size={12} />
                                                    Receipt
                                                </button>
                                            )}
                                        </td>
                                        <td className="pay-number"><strong>{formatCurrency(p.amount)}</strong></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </Modal>
            )}

            {/* Details Modal */}
            {
                detailsEmployee && (
                    <Modal onClose={() => setViewDetailsEmployee(null)} className="salary-details-modal">
                        <div className="modal-header">
                            <div>
                                <h2 className="modal-title">{detailsEmployee.name}</h2>
                                <p className="modal-subtitle">Attendance and payment history</p>
                            </div>
                            <button onClick={() => setViewDetailsEmployee(null)} className="icon-button" type="button" aria-label="Close">
                                <X size={24} />
                            </button>
                        </div>

                        <dl className="pay-details-summary">
                            {[
                                ['Rate', formatCurrency(detailsEmployee.dailyRate)],
                                ['Hours', getFinancials(detailsEmployee).totalHours.toFixed(1)],
                                ['Earned', showAmount(getFinancials(detailsEmployee).totalEarned)],
                                ['Paid', showAmount(getFinancials(detailsEmployee).totalPaid)],
                                ['Balance', showAmount(getFinancials(detailsEmployee).balance)],
                            ].map(([label, value]) => (
                                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                            ))}
                        </dl>

                        <div className="mb-8">
                            <h3 className="label mb-3">Attendance History</h3>
                            <div className="table-container">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Role</th>
                                            <th>Site</th>
                                            <th>Time / Status</th>
                                            <th className="text-right">Earned</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {calculateAttendanceSegmentCosts(detailsEmployee, attendance.filter(a => a.employeeId === detailsEmployee.id))
                                            .sort((a, b) => new Date(b.record.date).getTime() - new Date(a.record.date).getTime())
                                            .map(({ record, cost }) => {
                                                let displayTime = '';

                                                const recordRole = record.role || detailsEmployee.role;

                                                if (record.workingHours !== undefined) {
                                                    displayTime = `${record.workingHours} Hrs`;
                                                    if (record.startTime && record.endTime) {
                                                        displayTime += ` (${record.startTime} - ${record.endTime})`;
                                                    }
                                                } else {
                                                    if (record.status === 'present') displayTime = 'Full Day (10.5h)';
                                                    if (record.status === 'half-day') displayTime = 'Half Day (5h)';
                                                }

                                                return (
                                                    <tr key={record.id}>
                                                        <td className="font-mono text-sm">{record.date.split('T')[0]}</td>
                                                        <td className="text-sm text-[var(--color-primary)] font-medium">
                                                            {recordRole}
                                                        </td>
                                                        <td className="text-sm">
                                                            {record.site ? (sites.find(s => s.id === record.site)?.name || 'Unknown Site') : '-'}
                                                        </td>
                                                        <td className="text-sm font-medium">
                                                            {displayTime || record.status}
                                                        </td>
                                                        <td className="text-right font-mono">{formatCurrency(cost)}</td>
                                                    </tr>
                                                )
                                            })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <h3 className="label mb-3">Payment History</h3>
                            <div className="table-container">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Type</th>
                                            <th>Notes</th>
                                            <th className="text-right">Amount</th>
                                            <th className="text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {payments
                                            .filter(p => p.employeeId === detailsEmployee.id)
                                            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                            .map(payment => (
                                                <tr key={payment.id} className="group hover:bg-gray-50">
                                                    <td className="font-mono text-sm">{payment.date.split('T')[0]}</td>
                                                    <td>
                                                        <span className={`payment-type-badge payment-type-${payment.type || 'salary'}`}>{formatPaymentType(payment.type)}</span>
                                                        {waitingPaymentIds.includes(payment.id) && <span className="payment-waiting-badge">Waiting to send</span>}
                                                    </td>
                                                    <td className="text-sm text-[var(--color-text-muted)]">
                                                        {payment.notes || '-'}
                                                        {payment.receiptPath && (
                                                            <button
                                                                type="button"
                                                                className="receipt-attachment-link ml-2"
                                                                onClick={() => handleOpenReceipt(payment.receiptPath!)}
                                                                title="View receipt"
                                                            >
                                                                <Paperclip size={12} />
                                                                Receipt
                                                            </button>
                                                        )}
                                                    </td>
                                                    <td className="text-right font-mono font-bold text-[var(--color-success)]">{formatCurrency(payment.amount)}</td>
                                                    <td className="text-right flex justify-end gap-2">
                                                        <button
                                                            onClick={() => {
                                                                setEditingPayment({
                                                                    id: payment.id,
                                                                    amount: payment.amount.toString(),
                                                                    date: payment.date.split('T')[0],
                                                                    notes: payment.notes || '',
                                                                    receiptPath: payment.receiptPath
                                                                });
                                                                setInitialEditReceiptPath(payment.receiptPath);
                                                            }}
                                                            className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                                                            title="Edit payment"
                                                            aria-label="Edit payment"
                                                        >
                                                            <Pencil size={14} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeletePayment(payment)}
                                                            className="p-1 text-red-600 hover:bg-red-50 rounded"
                                                            title="Delete payment"
                                                            aria-label="Delete payment"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </Modal>
                )
            }

            {activeEmployee && user && (
                <PayModal
                    key={activeEmployee.id}
                    employeeName={activeEmployee.name}
                    balance={getFinancials(activeEmployee).balance}
                    initialDate={selectedDate}
                    userId={user.id}
                    onPay={payment => handlePay(activeEmployee, payment)}
                    onClose={() => setSelectedEmployee(null)}
                />
            )}

            {/* Edit Payment Modal */}
            {editingPayment && (
                <Modal onClose={handleCloseEditPaymentModal} className="max-w-sm">
                    <div className="modal-header">
                        <div>
                            <h3 className="modal-title">Edit Payment</h3>
                            <p className="modal-subtitle">Update amount, date, or notes.</p>
                        </div>
                        <button onClick={handleCloseEditPaymentModal} className="icon-button" type="button" aria-label="Close">
                            <X size={20} />
                        </button>
                    </div>

                    <form onSubmit={async (e) => {
                        e.preventDefault();
                        if (editingPayment && !isUploadingEditReceipt) {
                            const result = await updatePayment(editingPayment.id, {
                                amount: Number(editingPayment.amount),
                                date: editingPayment.date,
                                notes: editingPayment.notes,
                                receiptPath: editingPayment.receiptPath
                            });
                            // Keep what was typed when the change was refused. The store removes a replaced
                            // receipt, but only after the change has reached the server.
                            if (result === 'failed') return;
                            if (result === 'saved') toast.success('Payment updated');
                            endEditing();
                        }
                    }}>
                        <div className="mb-3">
                            <label className="label">Date</label>
                            <input
                                type="date"
                                className="input w-full"
                                value={editingPayment.date}
                                onChange={e => setEditingPayment({ ...editingPayment, date: e.target.value })}
                                required
                            />
                        </div>
                        <div className="mb-3">
                            <label className="label">Amount</label>
                            <input
                                type="number"
                                className="input w-full"
                                value={editingPayment.amount}
                                onWheel={e => e.currentTarget.blur()} // the wheel would change the amount
                                onChange={e => setEditingPayment({ ...editingPayment, amount: e.target.value })}
                                required
                                min="0"
                            />
                        </div>
                        <div className="mb-3">
                            <label className="label">Notes</label>
                            <input
                                type="text"
                                className="input w-full"
                                value={editingPayment.notes}
                                onChange={e => setEditingPayment({ ...editingPayment, notes: e.target.value })}
                            />
                        </div>

                        <div className="mb-4">
                            <label className="label">Receipt</label>
                            <div className="receipt-upload-row">
                                {editingPayment.receiptPath && (
                                    <button
                                        type="button"
                                        className="receipt-attachment-link"
                                        onClick={() => handleOpenReceipt(editingPayment.receiptPath!)}
                                    >
                                        <Paperclip size={14} />
                                        View current
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={() => editReceiptInputRef.current?.click()}
                                    disabled={isUploadingEditReceipt}
                                >
                                    {isUploadingEditReceipt ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
                                    {editingPayment.receiptPath ? 'Replace' : 'Attach'}
                                </button>
                                {editingPayment.receiptPath && !isUploadingEditReceipt && (
                                    <button
                                        type="button"
                                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                                        onClick={() => setEditingPayment({ ...editingPayment, receiptPath: undefined })}
                                        title="Remove receipt"
                                        aria-label="Remove receipt"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>
                            <input
                                ref={editReceiptInputRef}
                                type="file"
                                accept={RECEIPT_FILE_TYPES}
                                className="hidden"
                                onChange={handleEditReceiptChange}
                            />
                        </div>

                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={handleCloseEditPaymentModal}
                                className="btn btn-outline"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={isUploadingEditReceipt}
                            >
                                Save Changes
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

        </div >
    );
}

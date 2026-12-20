import { Attendance, Employee, Payment } from './types';
import { calculateAttendanceRecordsEarnings } from './salary';

/** Differences under half a rupee are rounding, not money owed. */
const SETTLED_WITHIN = 0.5;

export type BalanceState = 'owed' | 'ahead' | 'settled';

export interface WorkerBalance {
    employee: Employee;
    earned: number;
    paid: number;
    /** earned - paid over all records: above zero is money owed, below zero is paid ahead. */
    balance: number;
    state: BalanceState;
}

export function getBalanceState(balance: number): BalanceState {
    if (balance > SETTLED_WITHIN) return 'owed';
    if (balance < -SETTLED_WITHIN) return 'ahead';
    return 'settled';
}

/** The one place that works out what a worker is owed. The Dashboard, Payments and payslips all use it. */
export function getWorkerBalance(employee: Employee, attendance: Attendance[], payments: Payment[]): WorkerBalance {
    const earned = calculateAttendanceRecordsEarnings(
        employee,
        attendance.filter(record => record.employeeId === employee.id)
    );
    const paid = payments
        .filter(payment => payment.employeeId === employee.id)
        .reduce((sum, payment) => sum + payment.amount, 0);
    const balance = earned - paid;

    return { employee, earned, paid, balance, state: getBalanceState(balance) };
}

/** Money owed and money paid ahead stay separate: one worker's advance does not settle another's wages. */
export function getBalanceTotals<T extends WorkerBalance>(balances: T[]) {
    const owed = balances.filter(item => item.state === 'owed').sort((a, b) => b.balance - a.balance);
    const ahead = balances.filter(item => item.state === 'ahead').sort((a, b) => a.balance - b.balance);

    return {
        workersOwed: owed,
        workersPaidAhead: ahead,
        youOwe: owed.reduce((sum, item) => sum + item.balance, 0),
        paidAhead: ahead.reduce((sum, item) => sum - item.balance, 0),
    };
}

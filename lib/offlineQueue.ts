import { newId } from './attendanceIds';
import { Attendance, Payment } from './types';

const STORAGE_KEY = 'fieldmetrik.offlineQueue.v1';

// Plain `Omit<Union, K>` collapses a discriminated union down to its shared keys instead of
// distributing over each member, so queue-entry input/output types are defined separately here.
//
// 'saveAttendanceDay' holds everything recorded for one worker on one day and replaces that day
// when it syncs. The older attendance ops below it are no longer created, but a browser may still
// hold some from an earlier version, so they are still synced.
export type QueueOpInput =
    | { type: 'saveAttendanceDay'; employeeId: string; date: string; records: Attendance[] }
    | { type: 'markAttendance'; tempId: string; payload: Omit<Attendance, 'id'> }
    | { type: 'addAttendanceSegment'; tempId: string; payload: Omit<Attendance, 'id'> }
    | { type: 'updateAttendanceSegment'; targetId: string; payload: Partial<Attendance> }
    | { type: 'deleteAttendanceSegment'; targetId: string }
    | PaymentOpInput;

/** `null` clears the receipt; undefined would be lost when the queue is stored as text. */
export type PaymentChanges = Partial<Omit<Payment, 'id' | 'receiptPath'>> & { receiptPath?: string | null };

// The payment's id is made in this browser before the first try, so sending it twice cannot record it twice.
// `refused` holds the reason when the server said no. The payment is then kept for the user to decide.
export type PaymentOpInput =
    | { type: 'addPayment'; payment: Payment; refused?: string }
    | { type: 'updatePayment'; targetId: string; changes: PaymentChanges; oldReceiptPath?: string }
    | { type: 'deletePayment'; targetId: string; oldReceiptPath?: string };

// `userId` keeps one account's changes from being sent by another account on the same computer.
type QueueEntry<T> = T extends QueueOpInput ? T & { id: string; timestamp: number; userId?: string } : never;
export type QueueOp = QueueEntry<QueueOpInput>;
export type PaymentOp = QueueEntry<PaymentOpInput>;

function generateId(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'op-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Payments queued by an earlier version have no id of their own yet: give each one a fixed id. */
function upgradePaymentOps(queue: QueueOp[]): QueueOp[] {
    let changed = false;
    const upgraded = queue.map((op): QueueOp => {
        if (op.type !== 'addPayment' || op.payment) return op;
        changed = true;
        const old = op as unknown as { payload: Omit<Payment, 'id'>; id: string; timestamp: number };
        return {
            type: 'addPayment',
            id: old.id,
            timestamp: old.timestamp,
            payment: { ...old.payload, id: UUID.test(old.id) ? old.id : newId() },
        };
    });
    if (changed) saveQueue(upgraded);
    return upgraded;
}

export function getPaymentId(op: PaymentOpInput): string {
    return op.type === 'addPayment' ? op.payment.id : op.targetId;
}

export function isPaymentOp(op: QueueOp): op is PaymentOp {
    return op.type === 'addPayment' || op.type === 'updatePayment' || op.type === 'deletePayment';
}

export function loadQueue(): QueueOp[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? upgradePaymentOps(parsed) : [];
    } catch {
        return [];
    }
}

export function saveQueue(queue: QueueOp[]): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

export function dequeue(id: string): QueueOp[] {
    const queue = loadQueue().filter(op => op.id !== id);
    saveQueue(queue);
    return queue;
}

function withoutAttendanceDay(queue: QueueOp[], employeeId: string, date: string): QueueOp[] {
    return queue.filter(op => {
        if (op.type === 'saveAttendanceDay') return !(op.employeeId === employeeId && op.date === date);
        if (op.type === 'markAttendance' || op.type === 'addAttendanceSegment') {
            return !(op.payload.employeeId === employeeId && op.payload.date === date);
        }
        return true;
    });
}

/** Forget queued changes for a worker's day, once a newer version of that day has been saved. */
export function dequeueAttendanceDay(employeeId: string, date: string): QueueOp[] {
    const queue = withoutAttendanceDay(loadQueue(), employeeId, date);
    saveQueue(queue);
    return queue;
}

export function enqueue(op: QueueOpInput, userId?: string): QueueOp {
    let queue = loadQueue();

    // The newest version of a day wins, and goes last so nothing older can sync after it.
    if (op.type === 'saveAttendanceDay') queue = withoutAttendanceDay(queue, op.employeeId, op.date);
    // Nothing queued earlier for a deleted payment matters any more.
    if (op.type === 'deletePayment') queue = queue.filter(queued => !isPaymentOp(queued) || getPaymentId(queued) !== op.targetId);

    const entry = { ...op, id: generateId(), timestamp: Date.now(), userId } as QueueOp;
    saveQueue([...queue, entry]);
    return entry;
}

/**
 * Keep a refused payment, with the reason, until the user tries again or removes it.
 * Edits queued after it are folded in, so trying again sends the latest amounts.
 */
export function markPaymentRefused(opId: string, reason: string): void {
    const queue = loadQueue();
    const op = queue.find(queued => queued.id === opId);
    if (op?.type !== 'addPayment') return;

    const payment = applyPaymentOps([op.payment], queue.filter(queued => queued.type === 'updatePayment'))[0];
    saveQueue(queue
        .filter(queued => !(queued.type === 'updatePayment' && queued.targetId === payment.id))
        .map(queued => queued.id === opId ? { ...op, payment, refused: reason } : queued));
}

export function clearPaymentRefusal(opId: string): void {
    saveQueue(loadQueue().map(queued =>
        queued.id === opId && queued.type === 'addPayment' ? { ...queued, refused: undefined } : queued));
}

export function clearUserQueue(userId: string): void {
    saveQueue(loadQueue().filter(op => op.userId !== undefined && op.userId !== userId));
}

/** Show payments as they will be once everything queued has been sent. */
export function applyPaymentOps(payments: Payment[], queue: QueueOp[]): Payment[] {
    return queue.reduce((list, op) => {
        if (op.type === 'addPayment' && !op.refused && !list.some(payment => payment.id === op.payment.id)) return [op.payment, ...list];
        if (op.type === 'updatePayment') {
            return list.map(payment => payment.id === op.targetId
                ? { ...payment, ...op.changes, receiptPath: 'receiptPath' in op.changes ? op.changes.receiptPath || undefined : payment.receiptPath }
                : payment);
        }
        if (op.type === 'deletePayment') return list.filter(payment => payment.id !== op.targetId);
        return list;
    }, payments);
}

export function isNetworkFailure(status: number | null | undefined): boolean {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
    return status === 0;
}

/** Failures worth trying again later: no connection, an expired sign-in, or a busy or broken server. */
export function isTemporaryFailure(status: number | null | undefined): boolean {
    return isNetworkFailure(status) || status === 401 || status === 408 || status === 429 || (status ?? 0) >= 500;
}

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
    | { type: 'addPayment'; tempId: string; payload: Omit<Payment, 'id'> }
    | { type: 'deletePayment'; targetId: string };

export type QueueOp =
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'saveAttendanceDay' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'markAttendance' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'addAttendanceSegment' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'updateAttendanceSegment' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'deleteAttendanceSegment' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'addPayment' }>
    | ({ id: string; timestamp: number }) & Extract<QueueOpInput, { type: 'deletePayment' }>;

function generateId(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'op-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function loadQueue(): QueueOp[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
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

export function enqueue(op: QueueOpInput): QueueOp[] {
    const queue = loadQueue();

    if (op.type === 'saveAttendanceDay') {
        // The newest version of a day wins, and goes last so nothing older can sync after it.
        const entry: QueueOp = { ...op, id: generateId(), timestamp: Date.now() };
        const next = [...withoutAttendanceDay(queue, op.employeeId, op.date), entry];
        saveQueue(next);
        return next;
    }

    if (op.type === 'deletePayment') {
        const pendingInsertIndex = queue.findIndex(existing =>
            existing.type === 'addPayment' && existing.tempId === op.targetId
        );
        if (pendingInsertIndex !== -1) {
            queue.splice(pendingInsertIndex, 1);
            saveQueue(queue);
            return queue;
        }
    }

    const entry: QueueOp = { ...op, id: generateId(), timestamp: Date.now() } as QueueOp;
    queue.push(entry);
    saveQueue(queue);
    return queue;
}

export function isNetworkFailure(status: number | null | undefined): boolean {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
    return status === 0;
}

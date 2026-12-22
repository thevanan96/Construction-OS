'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Employee, Attendance, AttendanceStatus, Expense, Payment, Site, Material, MaterialTransaction, User } from './types';
import { useRouter } from 'next/navigation';
import { supabase } from './supabase';
import type { Session } from '@supabase/supabase-js';
import {
    applyPaymentOps, clearPaymentRefusal, clearUserQueue, dequeue, dequeueAttendanceDay, enqueue, getPaymentId, isNetworkFailure,
    isPaymentOp, isTemporaryFailure, loadQueue, markPaymentRefused, type PaymentOp, type PaymentOpInput, type QueueOp,
} from './offlineQueue';
import { attendanceDayId, newId } from './attendanceIds';
import { removeAttachment } from './storage';
import { toast } from './feedback';
import { formatCurrency } from './currency';
import { formatDisplayDate } from './dateUtils';
import { describeWriteError, planLimitFromError, reportWriteError, showLimitReached } from './limits';
import { DEFAULT_ENTITLEMENTS, EARLY_ACCESS_ENTITLEMENTS, type Entitlements } from './plans';

type StoredRole = {
    role: string;
    dailyRate: number;
    rateHistory?: { rate: number; effectiveDate: string }[];
};

/** Everything recorded for one worker on one day. An empty list means "not marked". */
export type AttendanceDay = { employeeId: string; date: string; records: Attendance[] };
/** 'offline' means kept in this browser until the connection is back. */
export type SaveResult = 'saved' | 'offline' | 'failed';

/** Give an id made with `newId()` to be able to undo the payment later. */
export type NewPayment = Omit<Payment, 'id'> & { id?: string };

/** A payment the server refused. It is not counted in any balance. */
export type RefusedPayment = { id: string; payment: Payment; reason: string };

export type BalancesStatus = 'loading' | 'ready' | 'stale' | 'failed';

/** 'failed' means never loaded; 'stale' means a later refresh failed and the last loaded records are shown. */
export type LoadStatus = BalancesStatus;

/** `reason` is what to tell the user, or null when the plan-limit dialog has already told them. */
export type SiteSaveResult = { saved: true } | { saved: false; reason: string | null };

interface AppContextType {
    employees: Employee[];
    attendance: Attendance[];
    payments: Payment[];
    expenses: Expense[];
    materials: Material[];
    materialTransactions: MaterialTransaction[];
    sites: Site[];
    user: User | null;
    isLoading: boolean;
    isOffline: boolean;
    pendingSyncCount: number;
    /** Payments kept in this browser that have not reached the server yet. They are included in `payments`. */
    waitingPaymentIds: string[];
    /** Payments the server refused. They are not in `payments`. */
    refusedPayments: RefusedPayment[];
    retryRefusedPayment: (id: string) => Promise<SaveResult>;
    removeRefusedPayment: (id: string) => void;
    /** When business data last loaded in full from the server; null until the first full load. */
    dataLoadedAt: Date | null;
    /** True when the most recent data load failed for at least one table. */
    dataLoadFailed: boolean;
    /**
     * Whether amounts owed can be trusted. They need workers, attendance and payments together:
     * 'failed' means they never loaded; 'stale' means a later refresh failed and the last loaded records are shown.
     */
    balancesStatus: BalancesStatus;
    /** When workers, attendance and payments last all loaded; null until they have. */
    balancesLoadedAt: Date | null;
    sitesStatus: LoadStatus;
    attendanceStatus: LoadStatus;
    /** Whether cost totals can be trusted. They need workers, sites, attendance and expenses together. */
    costsStatus: LoadStatus;
    /** Re-fetch all business data; resolves true when every table loaded. */
    reloadData: () => Promise<boolean>;
    /** The company's plan as the database enforces it. */
    entitlements: Entitlements;
    refreshEntitlements: () => Promise<Entitlements>;
    addEmployee: (employee: Omit<Employee, 'id'>) => Promise<boolean>;
    updateEmployee: (id: string, data: Partial<Employee>) => Promise<boolean>;
    deleteEmployee: (id: string) => Promise<boolean>;
    /** Replace whole worker-days. All days in one call must share the same date. */
    saveAttendanceDays: (days: AttendanceDay[]) => Promise<SaveResult>;
    /** Replace each worker's day with this one record. All records must share the same date. */
    markAttendance: (records: Omit<Attendance, 'id'>[]) => Promise<SaveResult>;
    addAttendanceSegment: (record: Omit<Attendance, 'id'>) => Promise<SaveResult>;
    updateAttendanceSegment: (id: string, data: Partial<Attendance>) => Promise<SaveResult>;
    deleteAttendanceSegment: (id: string) => Promise<SaveResult>;
    addPayment: (payment: NewPayment) => Promise<boolean>;
    /** Save several payments together, with one message for any that fail. Results are in the same order. */
    addPayments: (payments: NewPayment[]) => Promise<SaveResult[]>;
    updatePayment: (id: string, data: Partial<Payment>) => Promise<SaveResult>;
    deletePayment: (id: string) => Promise<boolean>;
    /** Make the id with `newId()` and keep it when trying again, so the site is only ever added once. */
    addSite: (site: Site) => Promise<SiteSaveResult>;
    updateSite: (id: string, data: Partial<Site>) => Promise<SiteSaveResult>;
    removeSite: (id: string) => Promise<boolean>;
    addExpense: (expense: Omit<Expense, 'id'>) => Promise<boolean>;
    updateExpense: (id: string, data: Partial<Expense>) => Promise<boolean>;
    deleteExpense: (id: string) => Promise<boolean>;
    addMaterial: (material: Omit<Material, 'id'>) => Promise<boolean>;
    updateMaterial: (id: string, data: Partial<Material>) => Promise<boolean>;
    deleteMaterial: (id: string) => Promise<boolean>;
    addMaterialTransaction: (transaction: Omit<MaterialTransaction, 'id'>) => Promise<boolean>;
    deleteMaterialTransaction: (id: string) => Promise<boolean>;
    updateProfile: (data: Pick<User, 'name' | 'companyName'>) => Promise<void>;
    deleteAllData: () => Promise<void>;
    logout: () => void;
}

type EmployeeRow = {
    id: string;
    name: string;
    role: string;
    daily_rate: number;
    rate_history?: { rate: number; effectiveDate: string }[] | null;
    additional_roles?: StoredRole[] | null;
    joined_date: string;
    status?: string;
    phone?: string;
    nic?: string;
    photo_path?: string | null;
};

function mapEmployeeRow(e: EmployeeRow): Employee {
    return {
        id: e.id,
        name: e.name,
        role: e.role,
        dailyRate: e.daily_rate,
        rateHistory: e.rate_history || [],
        additionalRoles: ((e.additional_roles || []) as StoredRole[]).map((r) => ({
            ...r,
            rateHistory: r.rateHistory || []
        })),
        joinedDate: e.joined_date,
        active: e.status === 'active',
        phone: e.phone,
        nic: e.nic,
        photoPath: e.photo_path || undefined
    };
}

type SiteRow = {
    id: string;
    name: string;
    location: string;
    status?: 'active' | 'completed' | 'on-hold';
    budget?: number | null;
};

function mapSiteRow(s: SiteRow): Site {
    return {
        id: s.id,
        name: s.name,
        location: s.location,
        status: s.status || 'active',
        budget: s.budget ?? undefined
    };
}

type AttendanceRow = {
    id: string;
    employee_id: string;
    date: string;
    created_at?: string;
    status: AttendanceStatus;
    role?: string;
    site_id?: string;
    start_time?: string;
    end_time?: string;
    working_hours?: number;
};

function mapAttendanceRow(a: AttendanceRow): Attendance {
    return {
        id: a.id,
        employeeId: a.employee_id,
        date: a.date,
        createdAt: a.created_at,
        status: a.status,
        role: a.role,
        site: a.site_id,
        startTime: a.start_time,
        endTime: a.end_time,
        workingHours: a.working_hours
    };
}

type PaymentRow = {
    id: string;
    employee_id: string;
    amount: number;
    date: string;
    type?: 'salary' | 'advance' | 'bonus';
    notes?: string;
    receipt_path?: string | null;
};

function mapPaymentRow(p: PaymentRow): Payment {
    return {
        id: p.id,
        employeeId: p.employee_id,
        amount: p.amount,
        date: p.date,
        type: p.type || 'salary',
        notes: p.notes || '',
        receiptPath: p.receipt_path || undefined
    };
}

type ExpenseRow = {
    id: string;
    site_id: string;
    category: string;
    description: string;
    amount: number;
    date: string;
    vendor?: string | null;
    notes?: string | null;
    receipt_path?: string | null;
};

function mapExpenseRow(e: ExpenseRow): Expense {
    return {
        id: e.id,
        siteId: e.site_id,
        category: e.category,
        description: e.description,
        amount: e.amount,
        date: e.date,
        vendor: e.vendor || undefined,
        notes: e.notes || undefined,
        receiptPath: e.receipt_path || undefined
    };
}

type MaterialRow = {
    id: string;
    site_id: string;
    name: string;
    unit: string;
    reorder_point: number;
    notes?: string | null;
};

function mapMaterialRow(m: MaterialRow): Material {
    return {
        id: m.id,
        siteId: m.site_id,
        name: m.name,
        unit: m.unit,
        reorderPoint: m.reorder_point,
        notes: m.notes || undefined
    };
}

type MaterialTransactionRow = {
    id: string;
    material_id: string;
    type: 'received' | 'used' | 'adjustment';
    quantity: number;
    date: string;
    notes?: string | null;
};

function mapMaterialTransactionRow(t: MaterialTransactionRow): MaterialTransaction {
    return {
        id: t.id,
        materialId: t.material_id,
        type: t.type,
        quantity: t.quantity,
        date: t.date,
        notes: t.notes || undefined
    };
}

function buildAttendanceUpdates(data: Partial<Attendance>): Record<string, unknown> {
    const updates: Record<string, unknown> = {};
    if (data.status) updates.status = data.status;
    if (data.role !== undefined) updates.role = data.role;
    if (data.site !== undefined) updates.site_id = data.site || null;
    if (data.startTime !== undefined) updates.start_time = data.startTime || null;
    if (data.endTime !== undefined) updates.end_time = data.endTime || null;
    if (data.workingHours !== undefined) updates.working_hours = data.workingHours;
    return updates;
}

const LOAD_PAGE_SIZE = 1000;

/**
 * Load every row of a table. The server sends a limited number of rows per request (1,000 by default)
 * without saying that any are missing, so keep asking for the rows after the last one received.
 */
async function fetchAllRows(table: string, newestFirstBy: 'created_at' | 'date') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[] = [];

    while (true) {
        let query = supabase.from(table).select('*', { count: 'exact' }).order('id').limit(LOAD_PAGE_SIZE);
        if (rows.length > 0) query = query.gt('id', rows[rows.length - 1].id);

        const { data, error, count } = await query;
        if (error) return { data: null, error };

        rows.push(...data);
        // `count` is how many rows were left, including this page.
        if (data.length === 0 || (count !== null && data.length >= count)) break;
    }

    const newestFirst = (a?: string | null, b?: string | null) => (b || '').localeCompare(a || '');
    rows.sort((a, b) => newestFirst(a[newestFirstBy], b[newestFirstBy]) || newestFirst(a.created_at, b.created_at));
    return { data: rows, error: null };
}

const SITE_SAVE_TIMEOUT = 20000;
const SIGNED_OUT_REASON = 'You appear to be logged out. Refresh the page and sign in again.';

function siteSaveFailed(error: Parameters<typeof planLimitFromError>[0]): SiteSaveResult {
    const limit = planLimitFromError(error);
    if (limit) {
        showLimitReached(limit);
        return { saved: false, reason: null };
    }
    return { saved: false, reason: describeWriteError(error) };
}

const getLoadStatus = (table: { loaded: boolean; failed: boolean }): LoadStatus =>
    table.loaded ? (table.failed ? 'stale' : 'ready') : (table.failed ? 'failed' : 'loading');
const NOT_LOADED = { loaded: false, failed: false };

const paymentKey = (id: string) => `payment:${id}`;
const attendanceDayKey = (day: { employeeId: string; date: string }) => `${day.employeeId}|${day.date.slice(0, 10)}`;

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [attendance, setAttendanceState] = useState<Attendance[]>([]);
    // Always the newest attendance, so quick changes in a row build on each other.
    const attendanceRef = useRef<Attendance[]>([]);
    // Saves for the same worker and day run one after another, and only the newest one is written.
    const dayChains = useRef(new Map<string, Promise<unknown>>());
    const dayVersions = useRef(new Map<string, number>());
    const daySettledAt = useRef(new Map<string, number>());
    const changeCounter = useRef(0);
    const isSyncing = useRef(false);
    const syncAgain = useRef(false);
    const [payments, setPaymentsState] = useState<Payment[]>([]);
    const paymentsRef = useRef<Payment[]>([]);
    // Known as soon as the session is, so loading can find this account's queued changes.
    const userIdRef = useRef<string | null>(null);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [materials, setMaterials] = useState<Material[]>([]);
    const [materialTransactions, setMaterialTransactions] = useState<MaterialTransaction[]>([]);
    const [sites, setSites] = useState<Site[]>([]);
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
    const [queuedOps, setQueuedOps] = useState<QueueOp[]>([]);
    const [entitlements, setEntitlements] = useState<Entitlements>(EARLY_ACCESS_ENTITLEMENTS);
    const [dataLoadedAt, setDataLoadedAt] = useState<Date | null>(null);
    const [dataLoadFailed, setDataLoadFailed] = useState(false);
    const [balancesLoadedAt, setBalancesLoadedAt] = useState<Date | null>(null);
    const [balancesLoadFailed, setBalancesLoadFailed] = useState(false);
    const [sitesLoad, setSitesLoad] = useState(NOT_LOADED);
    const [attendanceLoad, setAttendanceLoad] = useState(NOT_LOADED);
    const [costsLoad, setCostsLoad] = useState(NOT_LOADED);
    const balancesStatus: BalancesStatus = balancesLoadedAt
        ? (balancesLoadFailed ? 'stale' : 'ready')
        : (balancesLoadFailed ? 'failed' : 'loading');

    function setAttendance(next: Attendance[] | ((prev: Attendance[]) => Attendance[])) {
        attendanceRef.current = typeof next === 'function' ? next(attendanceRef.current) : next;
        setAttendanceState(attendanceRef.current);
    }

    function setPayments(next: Payment[] | ((prev: Payment[]) => Payment[])) {
        paymentsRef.current = typeof next === 'function' ? next(paymentsRef.current) : next;
        setPaymentsState(paymentsRef.current);
    }

    /** Changes queued in this browser by the signed-in account. */
    function loadUserQueue(): QueueOp[] {
        const userId = userIdRef.current;
        return userId ? loadQueue().filter(op => op.userId === undefined || op.userId === userId) : [];
    }

    function refreshQueue() {
        setQueuedOps(loadUserQueue());
    }

    const refusedPayments: RefusedPayment[] = queuedOps.flatMap(op =>
        op.type === 'addPayment' && op.refused ? [{ id: op.id, payment: op.payment, reason: op.refused }] : []);
    const waitingPaymentIds = [...new Set(queuedOps.flatMap(op =>
        (op.type === 'addPayment' && !op.refused) || op.type === 'updatePayment' ? [getPaymentId(op)] : []))];
    const pendingSyncCount = queuedOps.length - refusedPayments.length;

    /** Use freshly loaded payments, but keep ones that changed here since the load began or are still waiting to send. */
    function applyLoadedPayments(loaded: Payment[], loadStartedAt: number) {
        const isKept = (payment: Payment) => dayChains.current.has(paymentKey(payment.id))
            || (daySettledAt.current.get(paymentKey(payment.id)) ?? 0) > loadStartedAt;
        const current = [...paymentsRef.current.filter(isKept), ...loaded.filter(payment => !isKept(payment))];
        setPayments(applyPaymentOps(current, loadUserQueue()));
    }

    function replaceLocalDays(days: AttendanceDay[]) {
        const keys = new Set(days.map(attendanceDayKey));
        setAttendance(prev => [...prev.filter(record => !keys.has(attendanceDayKey(record))), ...days.flatMap(day => day.records)]);
    }

    /** Use freshly loaded attendance, but keep days that changed on screen since the load began. */
    function applyLoadedAttendance(loaded: Attendance[], loadStartedAt: number) {
        const local = attendanceRef.current;
        const keepKeys = new Set<string>();
        for (const key of dayChains.current.keys()) keepKeys.add(key);
        for (const [key, settledAt] of daySettledAt.current) if (settledAt > loadStartedAt) keepKeys.add(key);

        setAttendance([
            ...loaded.filter(record => !keepKeys.has(attendanceDayKey(record))),
            ...local.filter(record => keepKeys.has(attendanceDayKey(record))),
        ]);

        // Days saved offline are not on the server yet.
        const queuedDays = loadUserQueue().filter(op => op.type === 'saveAttendanceDay' && !keepKeys.has(attendanceDayKey(op))) as AttendanceDay[];
        if (queuedDays.length > 0) replaceLocalDays(queuedDays);
    }

    async function refreshEntitlements(): Promise<Entitlements> {
        const { data, error } = await supabase.rpc('my_entitlements');
        if (error || !data) {
            if (error) console.warn('Could not load plan:', error.message);
            // No plan from the database: keep everything unlocked rather than guess "Free".
            setEntitlements(EARLY_ACCESS_ENTITLEMENTS);
            return EARLY_ACCESS_ENTITLEMENTS;
        }
        const next = { ...DEFAULT_ENTITLEMENTS, ...(data as Partial<Entitlements>) };
        setEntitlements(next);
        return next;
    }

    async function fetchData(): Promise<boolean> {
        const loadStartedAt = changeCounter.current;
        // Parallel Fetch for Performance
        let results;
        try {
            results = await Promise.all([
                fetchAllRows('employees', 'created_at'),
                fetchAllRows('sites', 'created_at'),
                fetchAllRows('attendance', 'date'),
                fetchAllRows('payments', 'date'),
                fetchAllRows('expenses', 'date'),
                fetchAllRows('materials', 'created_at'),
                fetchAllRows('material_transactions', 'date')
            ]);
        } catch (err) {
            console.error('Error loading data:', err);
            setDataLoadFailed(true);
            setBalancesLoadFailed(true);
            setSitesLoad(prev => ({ ...prev, failed: true }));
            setAttendanceLoad(prev => ({ ...prev, failed: true }));
            setCostsLoad(prev => ({ ...prev, failed: true }));
            return false;
        }

        const [
            { data: empData },
            { data: siteData },
            { data: attData },
            { data: payData },
            { data: expData },
            { data: matData },
            { data: matTxnData }
        ] = results;

        if (empData) {
            setEmployees(empData.map(mapEmployeeRow));
        }

        if (siteData) {
            setSites(siteData.map(mapSiteRow));
        }

        if (attData) {
            applyLoadedAttendance(attData.map(mapAttendanceRow), loadStartedAt);
        }

        if (payData) {
            applyLoadedPayments(payData.map(mapPaymentRow), loadStartedAt);
        }

        if (expData) {
            setExpenses(expData.map(mapExpenseRow));
        }

        if (matData) {
            setMaterials(matData.map(mapMaterialRow));
        }

        if (matTxnData) {
            setMaterialTransactions(matTxnData.map(mapMaterialTransactionRow));
        }

        setSitesLoad(prev => ({ loaded: prev.loaded || Boolean(siteData), failed: !siteData }));
        setAttendanceLoad(prev => ({ loaded: prev.loaded || Boolean(attData), failed: !attData }));

        const costsLoaded = Boolean(empData && siteData && attData && expData);
        setCostsLoad(prev => ({ loaded: prev.loaded || costsLoaded, failed: !costsLoaded }));

        const balancesLoaded = Boolean(empData && attData && payData);
        setBalancesLoadFailed(!balancesLoaded);
        if (balancesLoaded) setBalancesLoadedAt(new Date());

        const failed = results.filter((result) => result.error);
        if (failed.length > 0) {
            failed.forEach((result) => console.error('Error loading data:', result.error));
            setDataLoadFailed(true);
            return false;
        }
        setDataLoadFailed(false);
        setDataLoadedAt(new Date());
        return true;
    }

    const reloadData = () => fetchData();

    // Initial Data Fetch & Auth Subscription
    useEffect(() => {
        const handleAuthChange = async (session: Session | null) => {
            userIdRef.current = session?.user?.id ?? null;
            refreshQueue();
            if (session?.user) {
                // Optimistically set user to unblock UI immediately
                const optimisticUser: User = {
                    id: session.user.id,
                    email: session.user.email!,
                    name: session.user.user_metadata?.full_name || 'User',
                    companyName: session.user.user_metadata?.company_name || 'My Company',
                };
                setUser(optimisticUser);

                // Parallel: Fetch Profile and Business Data
                const [profileRes] = await Promise.all([
                    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
                    fetchData(),
                    refreshEntitlements()
                ]);

                // Update with real profile data if different
                const profile = profileRes.data;
                if (profile) {
                    setUser(prev => ({
                        ...prev!,
                        name: profile.full_name || prev!.name,
                        companyName: profile.company_name || prev!.companyName
                    }));
                }
            } else {
                setUser(null);
                setEmployees([]);
                setAttendance([]);
                setPayments([]);
                setExpenses([]);
                setMaterials([]);
                setMaterialTransactions([]);
                setSites([]);
                setEntitlements(EARLY_ACCESS_ENTITLEMENTS);
                setDataLoadedAt(null);
                setDataLoadFailed(false);
                setBalancesLoadedAt(null);
                setBalancesLoadFailed(false);
                setSitesLoad(NOT_LOADED);
                setAttendanceLoad(NOT_LOADED);
                setCostsLoad(NOT_LOADED);
            }
            setIsLoading(false);
        };

        // 1. Listen for changes
        const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
            handleAuthChange(session);
        });

        // 2. Explicit check on mount (fixes timeout issues if listener is slow)
        supabase.auth.getSession().then(({ data: { session }, error }) => {
            if (error) {
                console.warn("Session check failed, clearing auth:", error.message);
                supabase.auth.signOut();
                setIsLoading(false);
                return;
            }
            if (session) handleAuthChange(session);
            else setIsLoading(false); // Stop loading if no session found
        });

        // Safety Timeout: Force stop loading if Supabase hangs
        const safetyTimer = setTimeout(() => {
            setIsLoading(prev => {
                if (prev) {
                    console.warn('Supabase auth took too long. Forcing app load.');
                    return false;
                }
                return prev;
            });
        }, 5000);

        return () => {
            authListener.subscription.unsubscribe();
            clearTimeout(safetyTimer);
        };
    }, []);

    const addEmployee = async (data: Omit<Employee, 'id'>): Promise<boolean> => {
        if (!user) {
            console.error('Add Employee failed: No user logged in');
            toast.error('You appear to be logged out', { description: 'Please refresh the page and sign in again.' });
            return false;
        }

        const previousEmployees = [...employees];

        // Optimistic Update
        const tempId = 'temp-' + Date.now();
        setEmployees(prev => [{
            id: tempId,
            name: data.name,
            role: data.role,
            dailyRate: data.dailyRate,
            joinedDate: data.joinedDate || new Date().toISOString(),
            active: data.active ?? true,
            phone: data.phone,
            nic: data.nic,
            photoPath: data.photoPath
        }, ...prev]);

        const { data: inserted, error } = await supabase.from('employees').insert({
            user_id: user.id,
            name: data.name,
            role: data.role,
            daily_rate: data.dailyRate,
            rate_history: data.rateHistory || [],
            additional_roles: data.additionalRoles || [],
            joined_date: data.joinedDate || new Date().toISOString(),
            status: data.active ? 'active' : 'inactive',
            phone: data.phone,
            nic: data.nic,
            photo_path: data.photoPath || null
        }).select().single();

        if (error || !inserted) {
            console.error('Error adding employee:', error);
            reportWriteError("Couldn't add employee", error);
            setEmployees(previousEmployees); // Hard Rollback
            return false;
        } else {
            setEmployees(prev => prev.map(emp => emp.id === tempId ? mapEmployeeRow(inserted) : emp));
        }
        return true;
    };

    const updateEmployee = async (id: string, data: Partial<Employee>): Promise<boolean> => {
        if (!user) return false;

        const previousEmployees = [...employees];

        // Optimistic Update
        setEmployees(prev => prev.map(emp =>
            emp.id === id ? { ...emp, ...data } : emp
        ));

        const updates: Record<string, unknown> = {};
        if (data.name) updates.name = data.name;
        if (data.role) updates.role = data.role;
        if (data.dailyRate) updates.daily_rate = data.dailyRate;
        if (data.rateHistory) updates.rate_history = data.rateHistory;
        if (data.additionalRoles) updates.additional_roles = data.additionalRoles;
        if (data.joinedDate) updates.joined_date = data.joinedDate;
        if (data.active !== undefined) updates.status = data.active ? 'active' : 'inactive';
        if (data.phone !== undefined) updates.phone = data.phone;
        if (data.nic !== undefined) updates.nic = data.nic;
        // 'in' (not !== undefined): callers signal "clear the photo" with an explicit
        // `photoPath: undefined` key, which must be distinguishable from "field not touched".
        if ('photoPath' in data) updates.photo_path = data.photoPath || null;

        const { error } = await supabase.from('employees').update(updates).eq('id', id);

        if (error) {
            console.error('Update Employee Error:', error);
            reportWriteError("Couldn't update employee", error);
            setEmployees(previousEmployees);
            return false;
        }
        return true;
    };

    const deleteEmployee = async (id: string): Promise<boolean> => {
        if (!user) return false;

        const previousEmployees = [...employees];
        const previousAttendance = [...attendance];
        const previousPayments = [...payments];

        // Capture attachments to clean up from storage once the delete actually succeeds.
        const photoPathToClean = employees.find(e => e.id === id)?.photoPath;
        const receiptPathsToClean = payments
            .filter(p => p.employeeId === id && p.receiptPath)
            .map(p => p.receiptPath!);

        // Optimistic Delete
        setEmployees(prev => prev.filter(e => e.id !== id));
        // Remove related local data
        setAttendance(prev => prev.filter(a => a.employeeId !== id));
        setPayments(prev => prev.filter(p => p.employeeId !== id));

        // 1. Delete Attendance
        const { error: attendanceError } = await supabase.from('attendance').delete().eq('employee_id', id);

        // 2. Delete Payments
        const { error: paymentsError } = await supabase.from('payments').delete().eq('employee_id', id);

        // 3. Delete Employee
        const { error: employeeError } = await supabase.from('employees').delete().eq('id', id);

        const error = attendanceError || paymentsError || employeeError;

        if (error) {
            console.error('Delete Employee Error:', error);
            reportWriteError("Couldn't delete employee", error);
            setEmployees(previousEmployees);
            setAttendance(previousAttendance);
            setPayments(previousPayments);
            return false;
        }

        if (photoPathToClean) {
            removeAttachment('employee-photos', photoPathToClean).catch(err => console.error('Error removing employee photo:', err));
        }
        receiptPathsToClean.forEach(path => {
            removeAttachment('payment-receipts', path).catch(err => console.error('Error removing payment receipt:', err));
        });
        return true;
    };




    const insertAttendanceSegment = async (record: Omit<Attendance, 'id'>) => {
        if (!user) return { data: null, error: null, status: 0 };

        const { data, error, status } = await supabase.from('attendance').insert({
            user_id: user.id,
            employee_id: record.employeeId,
            date: record.date,
            status: record.status,
            role: record.role,
            site_id: record.site || null,
            start_time: record.startTime || null,
            end_time: record.endTime || null,
            working_hours: record.workingHours
        }).select().single();

        return { data, error, status };
    };

    /** Send one queued payment change. Sending the same one again has no further effect. */
    const writePaymentOp = async (op: PaymentOp) => {
        if (op.type === 'addPayment') {
            const { payment } = op;
            return supabase.from('payments').upsert({
                id: payment.id,
                user_id: user!.id,
                employee_id: payment.employeeId,
                amount: payment.amount,
                date: payment.date,
                type: payment.type || 'salary',
                notes: payment.notes,
                receipt_path: payment.receiptPath || null
            }, { onConflict: 'id', ignoreDuplicates: true });
        }
        if (op.type === 'deletePayment') return supabase.from('payments').delete().eq('id', op.targetId);

        const { changes } = op;
        const updates: Record<string, unknown> = {};
        if (changes.amount !== undefined) updates.amount = changes.amount;
        if (changes.date) updates.date = changes.date;
        if (changes.type) updates.type = changes.type;
        if (changes.notes !== undefined) updates.notes = changes.notes;
        if ('receiptPath' in changes) updates.receipt_path = changes.receiptPath || null;
        return supabase.from('payments').update(updates).eq('id', op.targetId);
    };

    type WriteError = { message?: string; hint?: string | null; code?: string };
    type SendResult = { result: 'saved' | 'waiting' | 'refused' | 'dropped'; error?: WriteError; offline?: boolean };

    /** Try to send a queued payment change. It stays in the queue until the server has answered. */
    const sendPaymentOp = (op: PaymentOp, onRefused: (error: WriteError) => void): Promise<SendResult> =>
        runInOrder([paymentKey(getPaymentId(op))], async (): Promise<SendResult> => {
            const samePayment = loadUserQueue().filter(isPaymentOp).filter(queued => getPaymentId(queued) === getPaymentId(op));
            if (!samePayment.some(queued => queued.id === op.id)) return { result: 'dropped' }; // deleted or sent meanwhile
            if (samePayment[0].id !== op.id) return { result: 'waiting' }; // an earlier change must go first

            const { error, status } = await writePaymentOp(op);
            if (error && isTemporaryFailure(status)) return { result: 'waiting', offline: isNetworkFailure(status) };
            if (error) {
                console.error('Payment change refused:', error);
                onRefused(error);
                return { result: 'refused', error };
            }

            dequeue(op.id);
            if (op.type !== 'addPayment' && op.oldReceiptPath) {
                removeAttachment('payment-receipts', op.oldReceiptPath).catch(err => console.error('Error removing payment receipt:', err));
            }
            return { result: 'saved' };
        });

    /** Run `task` once every earlier save for the same worker-days has finished. */
    const runInOrder = <T,>(keys: string[], task: () => Promise<T>): Promise<T> => {
        const earlier = keys.map(key => dayChains.current.get(key)).filter(Boolean);
        const run = Promise.allSettled(earlier).then(task).finally(() => {
            for (const key of keys) {
                daySettledAt.current.set(key, ++changeCounter.current);
                if (dayChains.current.get(key) === run) dayChains.current.delete(key);
            }
        });
        keys.forEach(key => dayChains.current.set(key, run));
        return run;
    };

    /** Make the server hold exactly these records for these worker-days. Safe to repeat. */
    const writeAttendanceDays = async (days: AttendanceDay[]) => {
        const records = days.flatMap(day => day.records);

        // Save first and clean up second, so a failed save never loses what was there.
        if (records.length > 0) {
            const { error, status } = await supabase.from('attendance').upsert(records.map(record => ({
                id: record.id,
                user_id: user!.id,
                employee_id: record.employeeId,
                date: record.date,
                created_at: record.createdAt || new Date().toISOString(),
                status: record.status,
                role: record.role || null,
                site_id: record.site || null,
                start_time: record.startTime || null,
                end_time: record.endTime || null,
                working_hours: record.workingHours ?? null
            })), { onConflict: 'id' });
            if (error) return { error, status };
        }

        let cleanup = supabase.from('attendance').delete()
            .eq('date', days[0].date)
            .in('employee_id', days.map(day => day.employeeId));
        if (records.length > 0) cleanup = cleanup.not('id', 'in', `(${records.map(record => record.id).join(',')})`);
        const { error, status } = await cleanup;
        return { error, status };
    };

    /** After a refused save, show what the server really holds for these days. */
    const reloadAttendanceDays = async (days: AttendanceDay[], fallback: Attendance[]) => {
        const { data } = await supabase.from('attendance').select('*')
            .eq('date', days[0].date)
            .in('employee_id', days.map(day => day.employeeId));
        const keys = new Set(days.map(attendanceDayKey));
        const records = data ? (data as AttendanceRow[]).map(mapAttendanceRow) : fallback.filter(record => keys.has(attendanceDayKey(record)));
        replaceLocalDays(days.map(day => ({ ...day, records: records.filter(record => record.employeeId === day.employeeId) })));
    };

    const saveAttendanceBatch = (days: AttendanceDay[]): Promise<SaveResult> => {
        const version = ++changeCounter.current;
        const isNewest = (day: AttendanceDay) => dayVersions.current.get(attendanceDayKey(day)) === version;
        const before = attendanceRef.current;
        days.forEach(day => dayVersions.current.set(attendanceDayKey(day), version));
        replaceLocalDays(days);

        return runInOrder(days.map(attendanceDayKey), async (): Promise<SaveResult> => {
            const current = days.filter(isNewest);
            if (current.length === 0) return 'saved'; // a later change to the same day saves instead

            const { error, status } = await writeAttendanceDays(current);
            if (!error) {
                current.forEach(day => dequeueAttendanceDay(day.employeeId, day.date));
                refreshQueue();
                return 'saved';
            }

            const unsaved = current.filter(isNewest);
            if (unsaved.length === 0) return 'failed';
            if (isNetworkFailure(status)) {
                unsaved.forEach(day => enqueue({ type: 'saveAttendanceDay', ...day }, user!.id));
                refreshQueue();
                toast.savedOffline();
                return 'offline';
            }
            console.error('Error saving attendance:', error);
            reportWriteError("Couldn't save attendance", error);
            await reloadAttendanceDays(unsaved, before);
            return 'failed';
        });
    };

    const saveAttendanceDays = async (days: AttendanceDay[]): Promise<SaveResult> => {
        if (!user) {
            toast.error('You appear to be logged out', { description: 'Please refresh the page and sign in again.' });
            return 'failed';
        }
        if (days.length === 0) return 'saved';

        // Batches keep the request address short for companies with many workers.
        const batches: AttendanceDay[][] = [];
        for (let i = 0; i < days.length; i += 50) batches.push(days.slice(i, i + 50));
        const results = await Promise.all(batches.map(saveAttendanceBatch));
        return results.find(result => result === 'failed') ?? results.find(result => result === 'offline') ?? 'saved';
    };

    const getDayRecords = (day: { employeeId: string; date: string }) =>
        attendanceRef.current.filter(record => attendanceDayKey(record) === attendanceDayKey(day));

    const markAttendance = (records: Omit<Attendance, 'id'>[]) => saveAttendanceDays(records.map(record => ({
        employeeId: record.employeeId,
        date: record.date,
        records: [{ ...record, id: attendanceDayId(record.employeeId, record.date), createdAt: new Date().toISOString() }]
    })));

    const addAttendanceSegment = (record: Omit<Attendance, 'id'>) => saveAttendanceDays([{
        employeeId: record.employeeId,
        date: record.date,
        records: [
            ...getDayRecords(record).filter(existing => existing.status !== 'absent'),
            { ...record, id: newId(), createdAt: new Date().toISOString() }
        ]
    }]);

    const changeSegment = async (id: string, change: (records: Attendance[]) => Attendance[]): Promise<SaveResult> => {
        const target = attendanceRef.current.find(record => record.id === id);
        if (!target) return 'failed';
        return saveAttendanceDays([{ employeeId: target.employeeId, date: target.date, records: change(getDayRecords(target)) }]);
    };

    const updateAttendanceSegment = (id: string, data: Partial<Attendance>) =>
        changeSegment(id, records => records.map(record => record.id === id ? { ...record, ...data } : record));

    const deleteAttendanceSegment = (id: string) =>
        changeSegment(id, records => records.filter(record => record.id !== id));

    /** Put one payment back as it was, leaving every other payment alone. */
    const restorePayment = (id: string, before: Payment | undefined) => setPayments(prev => {
        if (!before) return prev.filter(payment => payment.id !== id);
        return prev.some(payment => payment.id === id)
            ? prev.map(payment => payment.id === id ? before : payment)
            : [before, ...prev];
    });

    type PaymentChangeResult = { result: SaveResult; error?: WriteError; isStorageFull?: boolean };

    /** Store the change in this browser first, then send it, so closing the page or losing the connection can't lose it. */
    const storeAndSendPayment = async (input: PaymentOpInput): Promise<PaymentChangeResult> => {
        if (!user) return { result: 'failed' };

        const id = getPaymentId(input);
        const before = paymentsRef.current.find(payment => payment.id === id);
        let op: PaymentOp;
        try {
            op = enqueue(input, user.id) as PaymentOp;
        } catch (err) {
            console.error('Error storing payment change:', err);
            return { result: 'failed', isStorageFull: true };
        }
        setPayments(prev => applyPaymentOps(prev, [op]));

        const { result, error } = await sendPaymentOp(op, () => {
            dequeue(op.id);
            restorePayment(id, before);
        });
        refreshQueue();

        if (result === 'saved') return { result: 'saved' };
        return result === 'waiting' ? { result: 'offline' } : { result: 'failed', error };
    };

    const reportPaymentFailure = (title: string, { error, isStorageFull }: PaymentChangeResult) => {
        if (isStorageFull) toast.error(title, { description: "This browser couldn't store it safely, so nothing was changed." });
        else if (error) reportWriteError(title, error);
    };

    const changePayment = async (input: PaymentOpInput, failedTitle: string): Promise<SaveResult> => {
        const change = await storeAndSendPayment(input);
        if (change.result === 'offline') toast.paymentWaiting();
        if (change.result === 'failed') reportPaymentFailure(failedTitle, change);
        return change.result;
    };

    const newPaymentOp = (data: NewPayment): PaymentOpInput => ({
        type: 'addPayment',
        payment: { ...data, id: data.id ?? newId(), type: data.type || 'salary', notes: data.notes || '' }
    });

    const addPayment = async (data: NewPayment): Promise<boolean> =>
        await changePayment(newPaymentOp(data), "Couldn't add payment") === 'saved';

    const addPayments = async (list: NewPayment[]): Promise<SaveResult[]> => {
        const changes = await Promise.all(list.map(data => storeAndSendPayment(newPaymentOp(data))));

        if (changes.some(change => change.result === 'offline')) toast.paymentWaiting();
        const failed = list.filter((_, index) => changes[index].result === 'failed');
        if (failed.length > 0) {
            const names = failed.map(data => employees.find(employee => employee.id === data.employeeId)?.name || 'Unknown');
            const shown = names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} others` : names.join(', ');
            reportPaymentFailure(`Not paid: ${shown}`, changes.find(change => change.result === 'failed')!);
        }
        return changes.map(change => change.result);
    };

    const updatePayment = (id: string, data: Partial<Payment>): Promise<SaveResult> => {
        const { receiptPath, ...changes } = data;
        // 'in' (not !== undefined): callers signal "clear the receipt" with an explicit
        // `receiptPath: undefined` key, which must be distinguishable from "field not touched".
        const changesReceipt = 'receiptPath' in data;
        const oldReceiptPath = paymentsRef.current.find(payment => payment.id === id)?.receiptPath;
        return changePayment({
            type: 'updatePayment',
            targetId: id,
            changes: changesReceipt ? { ...changes, receiptPath: receiptPath ?? null } : changes,
            oldReceiptPath: changesReceipt && oldReceiptPath !== receiptPath ? oldReceiptPath : undefined
        }, "Couldn't update payment");
    };

    const deletePayment = async (id: string): Promise<boolean> => await changePayment({
        type: 'deletePayment',
        targetId: id,
        oldReceiptPath: paymentsRef.current.find(payment => payment.id === id)?.receiptPath
    }, "Couldn't delete payment") === 'saved';

    /** Keep a refused payment aside with the reason, and stop counting it. */
    const setPaymentAside = (op: PaymentOp, error: WriteError) => {
        const isWorkerGone = error.code === '23503';
        markPaymentRefused(op.id, isWorkerGone
            ? 'This worker is no longer in your list.'
            : planLimitFromError(error)?.message || 'The server did not accept it.');
        restorePayment(getPaymentId(op), undefined);
    };

    const retryRefusedPayment = async (id: string): Promise<SaveResult> => {
        clearPaymentRefusal(id);
        const op = loadUserQueue().find(queued => queued.id === id);
        refreshQueue();
        if (op?.type !== 'addPayment') return 'failed';

        setPayments(prev => applyPaymentOps(prev, [op]));
        const { result, error } = await sendPaymentOp(op, refusal => setPaymentAside(op, refusal));
        refreshQueue();

        if (result === 'saved') return 'saved';
        if (result === 'waiting') {
            toast.paymentWaiting();
            return 'offline';
        }
        if (planLimitFromError(error)) reportWriteError('Payment not saved', error);
        else toast.error('Payment still not saved', { description: 'It stays on this page until you try again or remove it.' });
        return 'failed';
    };

    const removeRefusedPayment = (id: string) => {
        const receiptPath = refusedPayments.find(item => item.id === id)?.payment.receiptPath;
        dequeue(id);
        refreshQueue();
        if (receiptPath) removeAttachment('payment-receipts', receiptPath).catch(err => console.error('Error removing receipt:', err));
    };

    // Only one sync at a time: two at once would send the same queued payment or shift twice.
    const syncQueue = async () => {
        if (isSyncing.current) {
            syncAgain.current = true;
            return;
        }
        isSyncing.current = true;
        try {
            do {
                syncAgain.current = false;
                await syncQueueOnce();
            } while (syncAgain.current);
        } finally {
            isSyncing.current = false;
        }
    };

    const syncQueueOnce = async () => {
        if (!user) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;

        let rejectedByPlan = false;
        let needsReload = false;
        // Queued changes refused by the plan (not by the network) are dropped; tell the user why.
        const noteRejected = (error: { message?: string; hint?: string | null } | null) => {
            const limit = planLimitFromError(error);
            if (limit) showLimitReached(limit);
            return !!limit;
        };

        for (const op of loadUserQueue()) {
            if (op.type === 'saveAttendanceDay' || op.type === 'markAttendance') {
                const { employeeId, date } = op.type === 'markAttendance' ? op.payload : op;
                const records = op.type === 'markAttendance'
                    ? [{ ...op.payload, id: attendanceDayId(employeeId, date) }]
                    : op.records;

                const { error, status } = await runInOrder([attendanceDayKey({ employeeId, date })], async () => {
                    // A newer change to this day may have been saved while this one waited.
                    if (!loadQueue().some(queued => queued.id === op.id)) return { error: null, status: 200 };
                    return writeAttendanceDays([{ employeeId, date, records }]);
                });

                if (error) {
                    if (isNetworkFailure(status)) break;
                    if (noteRejected(error)) rejectedByPlan = true;
                    else reportWriteError("Couldn't save attendance recorded offline", error);
                    needsReload = true;
                }
                if (op.type === 'markAttendance') needsReload = true;
                dequeue(op.id);
                refreshQueue();
            } else if (op.type === 'addAttendanceSegment') {
                await supabase
                    .from('attendance')
                    .delete()
                    .eq('employee_id', op.payload.employeeId)
                    .eq('date', op.payload.date)
                    .eq('status', 'absent');

                const { data: inserted, error, status } = await insertAttendanceSegment(op.payload);

                if (error) {
                    if (isNetworkFailure(status)) break;
                    if (noteRejected(error)) rejectedByPlan = true;
                    dequeue(op.id);
                    refreshQueue();
                    continue;
                }

                if (inserted) needsReload = true;
                dequeue(op.id);
                refreshQueue();
            } else if (op.type === 'updateAttendanceSegment') {
                const { error, status } = await supabase.from('attendance').update(buildAttendanceUpdates(op.payload)).eq('id', op.targetId);

                if (error && isNetworkFailure(status)) break;
                if (noteRejected(error)) rejectedByPlan = true;

                dequeue(op.id);
                refreshQueue();
            } else if (op.type === 'deleteAttendanceSegment') {
                const { error, status } = await supabase.from('attendance').delete().eq('id', op.targetId);

                if (error && isNetworkFailure(status)) break;
                if (noteRejected(error)) rejectedByPlan = true;

                dequeue(op.id);
                refreshQueue();
            } else {
                if (op.type === 'addPayment' && op.refused) continue;

                const { result, error, offline } = await sendPaymentOp(op, refusal => {
                    if (op.type === 'addPayment') setPaymentAside(op, refusal);
                    else dequeue(op.id);
                });
                refreshQueue();
                if (offline) break;
                if (result !== 'refused') continue;

                const isLimit = noteRejected(error ?? null);
                if (op.type === 'addPayment') {
                    if (!isLimit) toast.error(`Payment of ${formatCurrency(op.payment.amount)} was not saved`, {
                        key: `refused-${op.id}`,
                        description: `For ${formatDisplayDate(op.payment.date)}. It isn't counted in the balance. Open Payments to try again.`,
                        duration: 20000,
                    });
                } else {
                    if (!isLimit) toast.error(`Couldn't ${op.type === 'updatePayment' ? 'update' : 'delete'} a payment you changed offline`, {
                        description: 'It is back to how it was.',
                        duration: 20000,
                    });
                    needsReload = true;
                }
            }
        }

        // Drop optimistic rows the server refused, and show rows synced from an older version.
        if (rejectedByPlan || needsReload) await fetchData();
    };

    // Offline queue: track connectivity and flush pending attendance/payment ops once back online.
    useEffect(() => {
        refreshQueue();
        window.addEventListener('storage', refreshQueue); // another tab sent or queued something

        const handleOnline = () => {
            setIsOffline(false);
            syncQueue();
        };
        const handleOffline = () => setIsOffline(true);

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        if (navigator.onLine) {
            syncQueue();
        }

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('storage', refreshQueue);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user]);

    // The browser only reports losing the network itself, not an unreachable server, so also retry on a timer.
    const hasWaitingChanges = pendingSyncCount > 0 && !isOffline;
    useEffect(() => {
        if (!user || !hasWaitingChanges) return;
        const timer = setInterval(syncQueue, 20000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, hasWaitingChanges]);

    /** Shown only once it is saved, so nobody can change or use a site the server doesn't have yet. */
    const addSite = async (site: Site): Promise<SiteSaveResult> => {
        if (!user) return { saved: false, reason: SIGNED_OUT_REASON };

        // The id comes from the caller, so pressing Save again after a lost reply updates the same site.
        const { data: inserted, error } = await supabase.from('sites').upsert({
            id: site.id,
            user_id: user.id,
            name: site.name,
            location: site.location,
            status: site.status || 'active',
            budget: site.budget ?? null
        }, { onConflict: 'id' }).abortSignal(AbortSignal.timeout(SITE_SAVE_TIMEOUT)).select().single();

        if (error || !inserted) {
            console.error('Error adding site:', error);
            return siteSaveFailed(error);
        }
        setSites(prev => [mapSiteRow(inserted), ...prev.filter(item => item.id !== site.id)]);
        return { saved: true };
    };

    /** Changes only this site on the screen, and only once saved, so a failed change can't undo another one. */
    const updateSite = async (id: string, data: Partial<Site>): Promise<SiteSaveResult> => {
        if (!user) return { saved: false, reason: SIGNED_OUT_REASON };

        const updates: Record<string, unknown> = {};
        if (data.name) updates.name = data.name;
        if (data.location) updates.location = data.location;
        if (data.status) updates.status = data.status;
        // 'in' (not !== undefined): callers signal "clear the budget" with an explicit
        // `budget: undefined` key, which must be distinguishable from "field not touched".
        if ('budget' in data) updates.budget = data.budget ?? null;

        const { error } = await supabase.from('sites').update(updates).eq('id', id)
            .abortSignal(AbortSignal.timeout(SITE_SAVE_TIMEOUT));

        if (error) {
            console.error('Update Site Error:', error);
            return siteSaveFailed(error);
        }
        setSites(prev => prev.map(site => site.id === id ? { ...site, ...data } : site));
        return { saved: true };
    };

    const removeSite = async (id: string): Promise<boolean> => {
        if (!user) return false;

        const previousSites = [...sites];
        setSites(prev => prev.filter(site => site.id !== id));

        const { error } = await supabase.from('sites').delete().eq('id', id);

        if (error) {
            console.error('Remove Site Error:', error);
            reportWriteError("Couldn't remove site", error);
            setSites(previousSites);
            return false;
        }
        return true;
    };

    const addExpense = async (data: Omit<Expense, 'id'>): Promise<boolean> => {
        if (!user) return false;

        const previousExpenses = [...expenses];
        const tempId = 'temp-' + Date.now();

        // Optimistic
        setExpenses(prev => [{
            id: tempId,
            siteId: data.siteId,
            category: data.category,
            description: data.description,
            amount: data.amount,
            date: data.date,
            vendor: data.vendor,
            notes: data.notes,
            receiptPath: data.receiptPath
        }, ...prev]);

        const { data: inserted, error } = await supabase.from('expenses').insert({
            user_id: user.id,
            site_id: data.siteId,
            category: data.category,
            description: data.description,
            amount: data.amount,
            date: data.date,
            vendor: data.vendor,
            notes: data.notes,
            receipt_path: data.receiptPath || null
        }).select().single();

        if (error || !inserted) {
            console.error('Error adding expense:', error);
            reportWriteError("Couldn't add expense", error);
            setExpenses(previousExpenses);
            return false;
        } else {
            setExpenses(prev => prev.map(e => e.id === tempId ? mapExpenseRow(inserted) : e));
        }
        return true;
    };

    const updateExpense = async (id: string, data: Partial<Expense>): Promise<boolean> => {
        if (!user) return false;

        const previousExpenses = [...expenses];

        // Optimistic Update
        setExpenses(prev => prev.map(e => e.id === id ? { ...e, ...data } : e));

        const updates: Record<string, unknown> = {};
        if (data.siteId) updates.site_id = data.siteId;
        if (data.category) updates.category = data.category;
        if (data.description) updates.description = data.description;
        if (data.amount !== undefined) updates.amount = data.amount;
        if (data.date) updates.date = data.date;
        if (data.vendor !== undefined) updates.vendor = data.vendor;
        if (data.notes !== undefined) updates.notes = data.notes;
        // 'in' (not !== undefined): callers signal "clear the receipt" with an explicit
        // `receiptPath: undefined` key, which must be distinguishable from "field not touched".
        if ('receiptPath' in data) updates.receipt_path = data.receiptPath || null;

        const { error } = await supabase.from('expenses').update(updates).eq('id', id);

        if (error) {
            console.error('Update Expense Error:', error);
            reportWriteError("Couldn't update expense", error);
            setExpenses(previousExpenses);
            return false;
        }
        return true;
    };

    const deleteExpense = async (id: string): Promise<boolean> => {
        if (!user) return false;

        const previousExpenses = [...expenses];
        const receiptPathToClean = expenses.find(e => e.id === id)?.receiptPath;
        setExpenses(prev => prev.filter(e => e.id !== id));

        const { error } = await supabase.from('expenses').delete().eq('id', id);

        if (error) {
            console.error('Delete Expense Error:', error);
            reportWriteError("Couldn't delete expense", error);
            setExpenses(previousExpenses);
            return false;
        }

        if (receiptPathToClean) {
            removeAttachment('expense-receipts', receiptPathToClean).catch(err => console.error('Error removing expense receipt:', err));
        }
        return true;
    };

    const addMaterial = async (data: Omit<Material, 'id'>): Promise<boolean> => {
        if (!user) return false;

        const previousMaterials = [...materials];
        const tempId = 'temp-' + Date.now();

        setMaterials(prev => [{
            id: tempId,
            siteId: data.siteId,
            name: data.name,
            unit: data.unit,
            reorderPoint: data.reorderPoint,
            notes: data.notes
        }, ...prev]);

        const { data: inserted, error } = await supabase.from('materials').insert({
            user_id: user.id,
            site_id: data.siteId,
            name: data.name,
            unit: data.unit,
            reorder_point: data.reorderPoint,
            notes: data.notes
        }).select().single();

        if (error || !inserted) {
            console.error('Error adding material:', error);
            reportWriteError("Couldn't add material", error);
            setMaterials(previousMaterials);
            return false;
        } else {
            setMaterials(prev => prev.map(m => m.id === tempId ? mapMaterialRow(inserted) : m));
        }
        return true;
    };

    const updateMaterial = async (id: string, data: Partial<Material>): Promise<boolean> => {
        if (!user) return false;

        const previousMaterials = [...materials];

        setMaterials(prev => prev.map(m => m.id === id ? { ...m, ...data } : m));

        const updates: Record<string, unknown> = {};
        if (data.siteId) updates.site_id = data.siteId;
        if (data.name) updates.name = data.name;
        if (data.unit) updates.unit = data.unit;
        if (data.reorderPoint !== undefined) updates.reorder_point = data.reorderPoint;
        if (data.notes !== undefined) updates.notes = data.notes;

        const { error } = await supabase.from('materials').update(updates).eq('id', id);

        if (error) {
            console.error('Update Material Error:', error);
            reportWriteError("Couldn't update material", error);
            setMaterials(previousMaterials);
            return false;
        }
        return true;
    };

    const deleteMaterial = async (id: string): Promise<boolean> => {
        if (!user) return false;

        const previousMaterials = [...materials];
        const previousTransactions = [...materialTransactions];

        setMaterials(prev => prev.filter(m => m.id !== id));
        setMaterialTransactions(prev => prev.filter(t => t.materialId !== id));

        const { error } = await supabase.from('materials').delete().eq('id', id);

        if (error) {
            console.error('Delete Material Error:', error);
            reportWriteError("Couldn't delete material", error);
            setMaterials(previousMaterials);
            setMaterialTransactions(previousTransactions);
            return false;
        }
        return true;
    };

    const addMaterialTransaction = async (data: Omit<MaterialTransaction, 'id'>): Promise<boolean> => {
        if (!user) return false;

        const previousTransactions = [...materialTransactions];
        const tempId = 'temp-' + Date.now();

        setMaterialTransactions(prev => [{
            id: tempId,
            materialId: data.materialId,
            type: data.type,
            quantity: data.quantity,
            date: data.date,
            notes: data.notes
        }, ...prev]);

        const { data: inserted, error } = await supabase.from('material_transactions').insert({
            user_id: user.id,
            material_id: data.materialId,
            type: data.type,
            quantity: data.quantity,
            date: data.date,
            notes: data.notes
        }).select().single();

        if (error || !inserted) {
            console.error('Error adding material transaction:', error);
            reportWriteError("Couldn't add material transaction", error);
            setMaterialTransactions(previousTransactions);
            return false;
        } else {
            setMaterialTransactions(prev => prev.map(t => t.id === tempId ? mapMaterialTransactionRow(inserted) : t));
        }
        return true;
    };

    const deleteMaterialTransaction = async (id: string): Promise<boolean> => {
        if (!user) return false;

        const previousTransactions = [...materialTransactions];
        setMaterialTransactions(prev => prev.filter(t => t.id !== id));

        const { error } = await supabase.from('material_transactions').delete().eq('id', id);

        if (error) {
            console.error('Delete Material Transaction Error:', error);
            reportWriteError("Couldn't delete material transaction", error);
            setMaterialTransactions(previousTransactions);
            return false;
        }
        return true;
    };

    const updateProfile = async (data: Pick<User, 'name' | 'companyName'>) => {
        if (!user) return;

        const trimmedName = data.name.trim();
        const trimmedCompanyName = data.companyName.trim();

        if (!trimmedName || !trimmedCompanyName) {
            throw new Error('Name and company name are required.');
        }

        const previousUser = user;
        const updatedUser = {
            ...user,
            name: trimmedName,
            companyName: trimmedCompanyName
        };

        setUser(updatedUser);

        const [{ error: profileError }, { error: metadataError }] = await Promise.all([
            supabase.from('profiles').upsert({
                id: user.id,
                email: user.email,
                full_name: trimmedName,
                company_name: trimmedCompanyName
            }),
            supabase.auth.updateUser({
                data: {
                    full_name: trimmedName,
                    company_name: trimmedCompanyName
                }
            })
        ]);

        const error = profileError || metadataError;

        if (error) {
            setUser(previousUser);
            throw new Error(error.message);
        }
    };

    const deleteAllData = async () => {
        if (!user) return;

        // Capture attachments to clean up from storage once the delete actually succeeds.
        const photoPathsToClean = employees.map(e => e.photoPath).filter((p): p is string => !!p);
        const paymentReceiptPathsToClean = payments.map(p => p.receiptPath).filter((p): p is string => !!p);
        const expenseReceiptPathsToClean = expenses.map(e => e.receiptPath).filter((p): p is string => !!p);

        // Delete child tables before parent tables, all scoped to this user.
        const tablesInOrder = ['material_transactions', 'attendance', 'payments', 'materials', 'expenses', 'employees', 'sites'];

        for (const table of tablesInOrder) {
            const { error } = await supabase.from(table).delete().eq('user_id', user.id);
            if (error) {
                throw new Error(`Failed to delete ${table}: ${error.message}`);
            }
        }

        clearUserQueue(user.id);
        refreshQueue();

        photoPathsToClean.forEach(path => {
            removeAttachment('employee-photos', path).catch(err => console.error('Error removing employee photo:', err));
        });
        paymentReceiptPathsToClean.forEach(path => {
            removeAttachment('payment-receipts', path).catch(err => console.error('Error removing payment receipt:', err));
        });
        expenseReceiptPathsToClean.forEach(path => {
            removeAttachment('expense-receipts', path).catch(err => console.error('Error removing expense receipt:', err));
        });

        setEmployees([]);
        setAttendance([]);
        setPayments([]);
        setExpenses([]);
        setMaterials([]);
        setMaterialTransactions([]);
        setSites([]);
    };

    const logout = async () => {
        // 1. Clear local state immediately
        userIdRef.current = null;
        refreshQueue();
        setUser(null);
        setEmployees([]);
        setAttendance([]);
        setPayments([]);
        setExpenses([]);
        setMaterials([]);
        setMaterialTransactions([]);
        setSites([]);
        setEntitlements(EARLY_ACCESS_ENTITLEMENTS);

        // 2. Clear Supabase session (fire and forget)
        supabase.auth.signOut().catch(err => console.error('SignOut Error:', err));

        // 3. Force redirect
        router.push('/login');
        router.refresh(); // Ensure server key clearing if using cookies
    };

    return (
        <AppContext.Provider value={{
            employees, attendance, payments, expenses, materials, materialTransactions, sites, user, isLoading, isOffline, pendingSyncCount,
            waitingPaymentIds, refusedPayments, retryRefusedPayment, removeRefusedPayment,
            dataLoadedAt, dataLoadFailed, balancesStatus, balancesLoadedAt, reloadData,
            sitesStatus: getLoadStatus(sitesLoad), attendanceStatus: getLoadStatus(attendanceLoad), costsStatus: getLoadStatus(costsLoad),
            entitlements, refreshEntitlements,
            addEmployee, updateEmployee, deleteEmployee, saveAttendanceDays, markAttendance, addAttendanceSegment, updateAttendanceSegment, deleteAttendanceSegment, addPayment, addPayments, updatePayment, deletePayment, addSite, updateSite, removeSite,
            addExpense, updateExpense, deleteExpense,
            addMaterial, updateMaterial, deleteMaterial, addMaterialTransaction, deleteMaterialTransaction,
            updateProfile,
            deleteAllData,
            logout
        }}>
            {children}
        </AppContext.Provider>
    );
}

export function useApp() {
    const context = useContext(AppContext);
    if (context === undefined) {
        throw new Error('useApp must be used within an AppProvider');
    }
    return context;
}

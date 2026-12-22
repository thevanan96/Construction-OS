'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApp } from '@/lib/store';
import { Plus, MapPin, Building, Edit, PauseCircle, CheckCircle2, RotateCcw, PlayCircle, CalendarCheck, Clock, Users, Wallet } from 'lucide-react';
import { Site } from '@/lib/types';
import { getAttendanceHours } from '@/lib/salary';
import { formatCurrency } from '@/lib/currency';
import { getSriLankaDate } from '@/lib/dateUtils';
import { confirmDialog, toast } from '@/lib/feedback';
import { usePlan } from '@/lib/usePlan';
import { LoadNotice } from '@/components/LoadNotice';
import { SiteModal } from '@/components/SiteModal';

type SiteStatus = NonNullable<Site['status']>;
type SiteFilter = SiteStatus | 'all';

const STATUS_META: Record<SiteStatus, { label: string; badgeClass: string; cardClass: string }> = {
    active: {
        label: 'Active Project',
        badgeClass: 'badge-active',
        cardClass: 'site-card-active'
    },
    'on-hold': {
        label: 'On Hold',
        badgeClass: 'badge-warning',
        cardClass: 'site-card-on-hold'
    },
    completed: {
        label: 'Completed',
        badgeClass: 'badge-inactive',
        cardClass: 'site-card-completed'
    }
};

const getSiteStatus = (site: Site): SiteStatus => site.status || 'active';

export default function SitesPage() {
    const { sites, attendance, updateSite, sitesStatus, attendanceStatus } = useApp();
    const { guardNewSite } = usePlan();
    const [isAdding, setIsAdding] = useState(false);
    const [editingSite, setEditingSite] = useState<Site | null>(null);
    const [selectedFilter, setSelectedFilter] = useState<SiteFilter>('active');
    // Sites whose new status is being saved.
    const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());

    const hasSites = sitesStatus === 'ready' || sitesStatus === 'stale';
    const hasAttendance = attendanceStatus === 'ready' || attendanceStatus === 'stale';
    const activeCount = sites.filter(site => getSiteStatus(site) === 'active').length;
    const onHoldCount = sites.filter(site => getSiteStatus(site) === 'on-hold').length;
    const completedCount = sites.filter(site => getSiteStatus(site) === 'completed').length;
    const today = getSriLankaDate();
    const todaysAttendance = attendance.filter(record => record.date === today);
    const todaySiteHours = todaysAttendance.reduce((sum, record) => sum + getAttendanceHours(record), 0);
    const visibleSites = selectedFilter === 'all'
        ? sites
        : sites.filter(site => getSiteStatus(site) === selectedFilter);

    const closeSiteModal = () => {
        setIsAdding(false);
        setEditingSite(null);
    };

    const handleEdit = (site: Site) => {
        setEditingSite(site);
        setIsAdding(true);
    };

    const updateSiteStatus = async (site: Site, status: SiteStatus) => {
        const dialog = status === 'completed'
            ? {
                title: `Mark ${site.name} as completed?`,
                message: 'It will be hidden from new attendance selections but kept for old records.',
                confirmLabel: 'Mark Completed',
            }
            : status === 'on-hold'
                ? {
                    title: `Put ${site.name} on hold?`,
                    message: 'It will be hidden from default active site selections.',
                    confirmLabel: 'Put On Hold',
                }
                : {
                    title: `Move ${site.name} back to active?`,
                    message: 'It will appear again in attendance site selections.',
                    confirmLabel: 'Make Active',
                };

        if (!(await confirmDialog(dialog))) return;

        setSavingIds(prev => new Set(prev).add(site.id));
        const result = await updateSite(site.id, { status });
        setSavingIds(prev => new Set([...prev].filter(id => id !== site.id)));

        if (result.saved) {
            const statusText = status === 'on-hold' ? 'on hold' : status;
            toast.success(`${site.name} is now ${statusText}`);
        } else if (result.reason) {
            toast.error(`${site.name} was not changed`, { description: result.reason });
        }
    };

    return (
        <div className="shell sites-page">
            <div className="page-header sites-header">
                <div>
                    <div className="page-kicker">Projects</div>
                    <h1 className="page-title">Sites</h1>
                    <p className="page-subtitle">Manage job sites, track today&apos;s staffing, and keep attendance locations clean.</p>
                </div>
                <button
                    onClick={() => {
                        if (!guardNewSite()) return;
                        setEditingSite(null);
                        setIsAdding(true);
                    }}
                    className="btn btn-primary"
                    disabled={!hasSites}
                >
                    <Plus size={18} />
                    Add Site
                </button>
            </div>

            <LoadNotice
                status={sitesStatus}
                loading="Loading your sites…"
                failed="Your sites couldn't load. They are still saved, so don't add them again. Check your internet connection, then press Retry."
                stale="Couldn't refresh. You're seeing the sites loaded earlier, plus your own changes since then."
            />
            {hasSites && sites.length > 0 && !(sitesStatus === 'stale' && attendanceStatus === 'stale') && (
                <LoadNotice
                    status={attendanceStatus}
                    loading="Loading today's attendance…"
                    failed="Attendance couldn't load, so today's workers and hours are not shown."
                    stale="Couldn't refresh attendance. Today's workers and hours may be out of date."
                />
            )}

            {hasSites && (<>
            <div className="site-summary">
                <SummaryChip label="Active" value={activeCount} tone="active" />
                <SummaryChip label="On Hold" value={onHoldCount} tone="hold" />
                <SummaryChip label="Completed" value={completedCount} tone="completed" />
                <SummaryChip label="Today Hours" value={hasAttendance ? Number(todaySiteHours.toFixed(1)) : '—'} tone="hours" />
                <SummaryChip label="Total" value={sites.length} tone="total" />
            </div>

            <div className="site-filter-tabs sites-filter-tabs" role="tablist" aria-label="Filter sites by status">
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'active'}
                    className={`site-filter-tab ${selectedFilter === 'active' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('active')}
                >
                    Active
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'on-hold'}
                    className={`site-filter-tab ${selectedFilter === 'on-hold' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('on-hold')}
                >
                    On Hold
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'completed'}
                    className={`site-filter-tab ${selectedFilter === 'completed' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('completed')}
                >
                    Completed
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'all'}
                    className={`site-filter-tab ${selectedFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('all')}
                >
                    All
                </button>
            </div>

            <div className="dashboard-grid sites-grid">
                {sites.length === 0 ? (
                    <div className="empty-state col-span-full">
                        <div>
                            <Building size={44} className="mx-auto" />
                            <h3>No sites yet</h3>
                            <p>Add a site before assigning daily attendance.</p>
                        </div>
                    </div>
                ) : visibleSites.length === 0 ? (
                    <div className="empty-state col-span-full">
                        <div>
                            <Building size={44} className="mx-auto" />
                            <h3>No {selectedFilter === 'all' ? '' : selectedFilter.replace('-', ' ')} sites</h3>
                            <p>Switch filters to review other project records.</p>
                        </div>
                    </div>
                ) : (
                    visibleSites.map(site => {
                        const status = getSiteStatus(site);
                        const meta = STATUS_META[status];
                        const isSaving = savingIds.has(site.id);
                        const siteRecords = todaysAttendance.filter(record => record.site === site.id);
                        const siteWorkers = new Set(siteRecords.map(record => record.employeeId)).size;
                        const siteHours = siteRecords.reduce((sum, record) => sum + getAttendanceHours(record), 0);

                        return (
                        <div key={site.id} id={`site-${site.id}`} className={`card card-interactive site-card ${meta.cardClass}`}>
                            <div className="site-card-top">
                                <div className="min-w-0">
                                    <div className={`soft-icon mb-3 ${status === 'active' ? 'primary' : status === 'completed' ? 'info' : 'warning'}`}>
                                        <Building size={20} />
                                    </div>
                                    <h3 className="font-bold text-lg text-[var(--color-dark)]">{site.name}</h3>
                                    <div className="flex items-center gap-1 text-sm text-[var(--color-text-muted)] mt-1">
                                        <MapPin size={14} />
                                        <span>{site.location}</span>
                                    </div>
                                    {Boolean(site.budget) && (
                                        <div className="flex items-center gap-1 text-sm text-[var(--color-text-muted)] mt-1">
                                            <Wallet size={14} />
                                            <span>Budget: {formatCurrency(site.budget!)}</span>
                                        </div>
                                    )}
                                </div>
                                <div className="site-card-edit">
                                    <button
                                        onClick={() => handleEdit(site)}
                                        className="btn btn-info btn-icon"
                                        disabled={isSaving}
                                        title="Edit"
                                        type="button"
                                    >
                                        <Edit size={16} />
                                    </button>
                                </div>
                            </div>

                            <div className="site-operational-grid">
                                <div className="site-operational-tile">
                                    <Users size={15} />
                                    <span>Workers</span>
                                    <strong>{hasAttendance ? siteWorkers : '—'}</strong>
                                </div>
                                <div className="site-operational-tile">
                                    <Clock size={15} />
                                    <span>Hours</span>
                                    <strong>{hasAttendance ? siteHours.toFixed(1) : '—'}</strong>
                                </div>
                            </div>

                            <div className="site-status-row">
                                <span className={`badge ${meta.badgeClass}`}>
                                    {isSaving ? 'Saving…' : meta.label}
                                </span>
                            </div>

                            <div className="site-card-actions">
                                {status === 'active' && (
                                    <Link href={`/attendance?site=${site.id}`} className="btn btn-primary btn-sm">
                                        <CalendarCheck size={15} />
                                        Mark Attendance
                                    </Link>
                                )}
                                {status === 'active' && (
                                    <>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            disabled={isSaving}
                                            onClick={() => updateSiteStatus(site, 'on-hold')}
                                        >
                                            <PauseCircle size={15} />
                                            Mark On Hold
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            disabled={isSaving}
                                            onClick={() => updateSiteStatus(site, 'completed')}
                                        >
                                            <CheckCircle2 size={15} />
                                            Mark Completed
                                        </button>
                                    </>
                                )}
                                {status === 'on-hold' && (
                                    <>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            disabled={isSaving}
                                            onClick={() => updateSiteStatus(site, 'active')}
                                        >
                                            <PlayCircle size={15} />
                                            Resume
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            disabled={isSaving}
                                            onClick={() => updateSiteStatus(site, 'completed')}
                                        >
                                            <CheckCircle2 size={15} />
                                            Mark Completed
                                        </button>
                                    </>
                                )}
                                {status === 'completed' && (
                                    <button
                                        type="button"
                                        className="btn btn-outline btn-sm"
                                        disabled={isSaving}
                                        onClick={() => updateSiteStatus(site, 'active')}
                                    >
                                        <RotateCcw size={15} />
                                        Reopen
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                    })
                )}
            </div>
            </>)}

            {isAdding && <SiteModal key={editingSite?.id ?? 'new'} site={editingSite ?? undefined} onClose={closeSiteModal} />}
        </div>
    );
}

function SummaryChip({ label, value, tone }: { label: string; value: number | string; tone: 'active' | 'hold' | 'completed' | 'hours' | 'total' }) {
    return (
        <div className={`site-summary-chip site-summary-${tone}`}>
            <span>{label}</span>
            <strong>{value}</strong>
        </div>
    );
}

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
import { Modal } from '@/components/Modal';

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
    const { sites, attendance, addSite, updateSite } = useApp();
    const { guardNewSite } = usePlan();
    const [isAdding, setIsAdding] = useState(false);
    const [editingSite, setEditingSite] = useState<Site | null>(null);
    const [selectedFilter, setSelectedFilter] = useState<SiteFilter>('active');
    const [formData, setFormData] = useState({
        name: '',
        location: '',
        budget: '',
    });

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
        setFormData({ name: '', location: '', budget: '' });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const budget = formData.budget.trim() ? Number(formData.budget) : undefined;
        const siteName = formData.name.trim();
        const editing = editingSite;
        closeSiteModal();

        if (editing) {
            const saved = await updateSite(editing.id, {
                name: formData.name,
                location: formData.location,
                budget
            });
            if (saved) toast.success('Site updated', { description: siteName });
        } else {
            const saved = await addSite({
                name: formData.name,
                location: formData.location,
                status: 'active',
                budget
            });
            if (saved) toast.success('Site added', { description: siteName });
        }
    };

    const handleEdit = (site: Site) => {
        setEditingSite(site);
        setFormData({
            name: site.name,
            location: site.location,
            budget: site.budget !== undefined ? site.budget.toString() : ''
        });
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

        const saved = await updateSite(site.id, { status });
        if (saved) {
            const statusText = status === 'on-hold' ? 'on hold' : status;
            toast.success(`${site.name} is now ${statusText}`);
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
                        setFormData({ name: '', location: '', budget: '' });
                        setIsAdding(true);
                    }}
                    className="btn btn-primary"
                >
                    <Plus size={18} />
                    Add Site
                </button>
            </div>

            <div className="site-summary">
                <SummaryChip label="Active" value={activeCount} tone="active" />
                <SummaryChip label="On Hold" value={onHoldCount} tone="hold" />
                <SummaryChip label="Completed" value={completedCount} tone="completed" />
                <SummaryChip label="Today Hours" value={Number(todaySiteHours.toFixed(1))} tone="hours" />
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

            {isAdding && (
                <Modal onClose={closeSiteModal} className="max-w-md">
                    <div className="modal-header">
                        <div>
                            <h2 className="modal-title">{editingSite ? 'Edit Site' : 'Add New Site'}</h2>
                            <p className="modal-subtitle">Site names appear in attendance and reports.</p>
                        </div>
                    </div>
                    <form onSubmit={handleSubmit}>
                        <div className="form-field">
                            <label className="label">Site Name</label>
                            <input
                                required
                                type="text"
                                className="input"
                                value={formData.name}
                                onChange={e => setFormData({ ...formData, name: e.target.value })}
                                placeholder="e.g. Downtown Plaza"
                            />
                        </div>
                        <div className="form-field">
                            <label className="label">Location / Address</label>
                            <input
                                required
                                type="text"
                                className="input"
                                value={formData.location}
                                onChange={e => setFormData({ ...formData, location: e.target.value })}
                                placeholder="e.g. 123 Main St"
                            />
                        </div>
                        <div className="form-field">
                            <label className="label">Budget (Optional)</label>
                            <input
                                type="number"
                                className="input"
                                value={formData.budget}
                                onChange={e => setFormData({ ...formData, budget: e.target.value })}
                                placeholder="e.g. 500000"
                                min="0"
                            />
                        </div>
                        <div className="flex justify-end gap-2 mt-6">
                            <button
                                type="button"
                                onClick={closeSiteModal}
                                className="btn btn-outline"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                            >
                                {editingSite ? 'Save Changes' : 'Save Site'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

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
                                    {site.budget !== undefined && (
                                        <div className="flex items-center gap-1 text-sm text-[var(--color-text-muted)] mt-1">
                                            <Wallet size={14} />
                                            <span>Budget: {formatCurrency(site.budget)}</span>
                                        </div>
                                    )}
                                </div>
                                <div className="site-card-edit">
                                    <button
                                        onClick={() => handleEdit(site)}
                                        className="btn btn-info btn-icon"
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
                                    <strong>{siteWorkers}</strong>
                                </div>
                                <div className="site-operational-tile">
                                    <Clock size={15} />
                                    <span>Hours</span>
                                    <strong>{siteHours.toFixed(1)}</strong>
                                </div>
                            </div>

                            <div className="site-status-row">
                                <span className={`badge ${meta.badgeClass}`}>
                                    {meta.label}
                                </span>
                            </div>

                            <div className="site-card-actions">
                                {status === 'active' && (
                                    <Link href="/attendance" className="btn btn-primary btn-sm">
                                        <CalendarCheck size={15} />
                                        Mark Attendance
                                    </Link>
                                )}
                                {status === 'active' && (
                                    <>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            onClick={() => updateSiteStatus(site, 'on-hold')}
                                        >
                                            <PauseCircle size={15} />
                                            Mark On Hold
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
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
                                            onClick={() => updateSiteStatus(site, 'active')}
                                        >
                                            <PlayCircle size={15} />
                                            Resume
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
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
        </div>
    );
}

function SummaryChip({ label, value, tone }: { label: string; value: number; tone: 'active' | 'hold' | 'completed' | 'hours' | 'total' }) {
    return (
        <div className={`site-summary-chip site-summary-${tone}`}>
            <span>{label}</span>
            <strong>{value}</strong>
        </div>
    );
}

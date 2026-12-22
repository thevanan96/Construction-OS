'use client';

import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { newId } from '@/lib/attendanceIds';
import { formatCurrency } from '@/lib/currency';
import { confirmDialog, toast } from '@/lib/feedback';
import { parseRupees } from '@/lib/paymentInput';
import { useApp } from '@/lib/store';
import type { Site } from '@/lib/types';

const STATUS_NAMES: Record<NonNullable<Site['status']>, string> = { active: 'Active', 'on-hold': 'On Hold', completed: 'Completed' };

/** Names that look the same to a person: capitals and extra spaces don't count. */
const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

interface SiteModalProps {
    /** The site to edit. Leave out to add a new one. */
    site?: Site;
    onClose: () => void;
}

/** The window for adding or editing a site. It stays open, with everything typed, until the site is saved. */
export function SiteModal({ site, onClose }: SiteModalProps) {
    const { sites, addSite, updateSite } = useApp();
    const id = useId();
    // Kept while the window is open, so trying again can't add the same site twice.
    const [newSiteId] = useState(newId);
    const [initialBudgetText] = useState(site?.budget ? site.budget.toLocaleString('en-US') : '');
    const [name, setName] = useState(site?.name ?? '');
    const [location, setLocation] = useState(site?.location ?? '');
    const [budgetText, setBudgetText] = useState(initialBudgetText);
    const [showErrors, setShowErrors] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const nameRef = useRef<HTMLInputElement>(null);
    const locationRef = useRef<HTMLInputElement>(null);
    const budgetRef = useRef<HTMLInputElement>(null);
    const isSubmittingRef = useRef(false);

    // An old budget may have cents: leaving it as it was is fine.
    const isBudgetUnchanged = Boolean(site?.budget) && budgetText === initialBudgetText;
    const budget = isBudgetUnchanged ? site!.budget! : parseRupees(budgetText);
    const nameError = name.trim() ? '' : 'Type the site name.';
    const locationError = location.trim() ? '' : 'Type the location or address.';
    const budgetError = !budgetText.trim() || isBudgetUnchanged ? ''
        : budget === null ? 'Use whole rupees, for example 500000.'
            : budget === 0 ? 'Leave this empty if there is no budget.' : '';

    const handleClose = () => {
        if (!isSaving) onClose();
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (isSubmittingRef.current) return;

        const firstWrongField = nameError ? nameRef : locationError ? locationRef : budgetError ? budgetRef : null;
        if (firstWrongField) {
            setShowErrors(true);
            firstWrongField.current?.focus();
            return;
        }

        isSubmittingRef.current = true;
        const values = { name: name.trim(), location: location.trim(), budget: budget ?? undefined };

        const isNameChanged = !site || normalizeName(site.name) !== normalizeName(name);
        const sameName = isNameChanged && sites.find(other =>
            other.id !== site?.id && other.id !== newSiteId && normalizeName(other.name) === normalizeName(name)
        );
        if (sameName) {
            const confirmed = await confirmDialog({
                title: `You already have a site called ${sameName.name}`,
                message: `It is in ${sameName.location} and marked ${STATUS_NAMES[sameName.status ?? 'active']}. Two sites with the same name are hard to tell apart in Attendance and Expenses.`,
                confirmLabel: site ? 'Save Anyway' : 'Add Anyway',
                cancelLabel: 'Change Name',
                focusCancel: true,
            });
            if (!confirmed) {
                isSubmittingRef.current = false;
                nameRef.current?.select();
                return;
            }
        }

        setSaveError(null);
        setIsSaving(true);
        const result = site
            ? await updateSite(site.id, values)
            : await addSite({ ...values, id: newSiteId, status: 'active' });

        if (result.saved) {
            toast.success(site ? 'Site updated' : 'Site added', { description: values.name });
            onClose();
            return;
        }
        // Not saved: keep what was typed.
        isSubmittingRef.current = false;
        setIsSaving(false);
        setSaveError(result.reason);
    };

    return (
        <Modal onClose={handleClose} className="max-w-md">
            <div className="modal-header">
                <div>
                    <h2 className="modal-title">{site ? 'Edit Site' : 'Add New Site'}</h2>
                    <p className="modal-subtitle">Site names appear in attendance and reports.</p>
                </div>
            </div>
            <form onSubmit={handleSubmit} noValidate>
                <div className="form-field">
                    <label className="label" htmlFor={`${id}-name`}>Site Name</label>
                    <input
                        ref={nameRef}
                        id={`${id}-name`}
                        type="text"
                        className="input"
                        autoComplete="off"
                        data-autofocus
                        value={name}
                        onChange={event => setName(event.target.value)}
                        placeholder="e.g. House, Nallur Road"
                        aria-invalid={showErrors && Boolean(nameError)}
                        aria-describedby={`${id}-name-error`}
                    />
                    <p id={`${id}-name-error`} className="site-field-error" aria-live="polite">{showErrors && nameError}</p>
                </div>
                <div className="form-field">
                    <label className="label" htmlFor={`${id}-location`}>Location / Address</label>
                    <input
                        ref={locationRef}
                        id={`${id}-location`}
                        type="text"
                        className="input"
                        autoComplete="off"
                        value={location}
                        onChange={event => setLocation(event.target.value)}
                        placeholder="e.g. Jaffna"
                        aria-invalid={showErrors && Boolean(locationError)}
                        aria-describedby={`${id}-location-error`}
                    />
                    <p id={`${id}-location-error`} className="site-field-error" aria-live="polite">{showErrors && locationError}</p>
                </div>
                <div className="form-field">
                    <label className="label" htmlFor={`${id}-budget`}>Budget in Rs. (Optional)</label>
                    {/* A text field, because number fields change when the mouse wheel turns over them. */}
                    <input
                        ref={budgetRef}
                        id={`${id}-budget`}
                        type="text"
                        inputMode="numeric"
                        className="input"
                        autoComplete="off"
                        value={budgetText}
                        onChange={event => setBudgetText(event.target.value)}
                        aria-invalid={Boolean(budgetError)}
                        aria-describedby={`${id}-budget-note`}
                    />
                    <p id={`${id}-budget-note`} className={`pay-note ${budgetError ? 'pay-note-error' : ''}`} aria-live="polite">
                        {budgetError || (budget !== null ? formatCurrency(budget) : 'Whole rupees, for example 500000')}
                    </p>
                </div>

                {saveError && (
                    <div className="plan-alert plan-alert-danger" role="alert">
                        <AlertTriangle size={18} aria-hidden="true" />
                        <span><strong>Not saved.</strong> {saveError}</span>
                    </div>
                )}

                <div className="flex justify-end gap-2 mt-6">
                    <button type="button" onClick={handleClose} className="btn btn-outline" disabled={isSaving}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={isSaving}>
                        {isSaving ? 'Saving…' : site ? 'Save Changes' : 'Save Site'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

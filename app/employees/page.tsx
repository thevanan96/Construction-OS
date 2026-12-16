'use client';

import { useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { usePlan } from '@/lib/usePlan';
import { Modal } from '@/components/Modal';
import { confirmDialog, toast } from '@/lib/feedback';
import { BadgeCheck, BriefcaseBusiness, Camera, Edit, Loader2, Phone, Plus, RotateCcw, Search, Trash2, TrendingUp, User, UserX, Users, X } from 'lucide-react';
import { Employee } from '@/lib/types';
import { removeAttachment, uploadAttachment, validateAttachmentFile } from '@/lib/storage';
import { AttachmentImage } from '@/components/AttachmentImage';
import { formatCurrency } from '@/lib/currency';
import { formatDisplayDate, getSriLankaDate } from '@/lib/dateUtils';

type EmployeeFilter = 'active' | 'inactive' | 'all';

export default function EmployeesPage() {
    const { employees, user, addEmployee, updateEmployee, deleteEmployee } = useApp();
    const { guardNewWorker } = usePlan();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
    const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
    const [initialPhotoPath, setInitialPhotoPath] = useState<string | undefined>(undefined);
    const photoInputRef = useRef<HTMLInputElement>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [selectedFilter, setSelectedFilter] = useState<EmployeeFilter>('active');
    const [selectedRole, setSelectedRole] = useState('all');

    // Increment Modal State
    const [showIncrementModal, setShowIncrementModal] = useState(false);
    const [incrementData, setIncrementData] = useState({
        employeeId: '', // Added to track which employee is being incremented
        roleName: '', // 'primary' or specific role name
        currentRate: 0,
        newRate: 0,
        effectiveDate: getSriLankaDate()
    });

    // Form State
    const [formData, setFormData] = useState({
        name: '',
        role: '',
        dailyRate: '',
        rateHistory: [] as { rate: number; effectiveDate: string }[], // Added rateHistory
        additionalRoles: [] as { role: string; dailyRate: number; rateHistory?: { rate: number; effectiveDate: string }[] }[], // Added rateHistory to additional roles
        joinedDate: getSriLankaDate(),
        phone: '',
        nic: '',
        photoPath: undefined as string | undefined
    });

    const resetForm = () => {
        setFormData({
            name: '',
            role: '',
            dailyRate: '',
            rateHistory: [], // Reset rateHistory
            additionalRoles: [],
            joinedDate: getSriLankaDate(),
            phone: '',
            nic: '',
            photoPath: undefined
        });
        setEditingId(null);
        setPhotoPreviewUrl(null);
        setInitialPhotoPath(undefined);
    };

    const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !user) return;

        const validationError = validateAttachmentFile('employee-photos', file);
        if (validationError) {
            toast.error("Couldn't use this photo", { description: validationError });
            return;
        }

        // Clean up a previous not-yet-saved upload from this same modal session
        // (e.g. the user picked a photo, then picked a different one before saving).
        if (formData.photoPath && formData.photoPath !== initialPhotoPath) {
            removeAttachment('employee-photos', formData.photoPath).catch(err => console.error('Error removing replaced photo:', err));
        }

        setPhotoPreviewUrl(URL.createObjectURL(file));
        setIsUploadingPhoto(true);
        try {
            const path = await uploadAttachment('employee-photos', user.id, file);
            setFormData(prev => ({ ...prev, photoPath: path }));
        } catch (err) {
            console.error('Error uploading photo:', err);
            toast.error('Photo upload failed', { description: 'Please check your connection and try again.' });
            setPhotoPreviewUrl(null);
        } finally {
            setIsUploadingPhoto(false);
        }
    };

    const handleRemovePhoto = () => {
        setFormData(prev => ({ ...prev, photoPath: undefined }));
        setPhotoPreviewUrl(null);
    };

    const handleOpenAdd = () => {
        if (!guardNewWorker()) return;
        resetForm();
        setIsModalOpen(true);
    };

    const handleEdit = (emp: Employee) => {
        setEditingId(emp.id);
        setFormData({
            name: emp.name,
            role: emp.role,
            dailyRate: emp.dailyRate.toString(),
            rateHistory: emp.rateHistory || [], // Load rateHistory
            additionalRoles: emp.additionalRoles || [],
            joinedDate: emp.joinedDate.split('T')[0],
            phone: emp.phone || '',
            nic: emp.nic || '',
            photoPath: emp.photoPath
        });
        setPhotoPreviewUrl(null);
        setInitialPhotoPath(emp.photoPath);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        // If a new photo was uploaded this session but never saved, clean it up
        // rather than leaving it orphaned in storage. The original (if any) is untouched.
        if (formData.photoPath && formData.photoPath !== initialPhotoPath) {
            removeAttachment('employee-photos', formData.photoPath).catch(err => console.error('Error cleaning up unsaved photo:', err));
        }
        setIsModalOpen(false);
    };

    const handleAddRole = () => {
        setFormData(prev => ({
            ...prev,
            additionalRoles: [...prev.additionalRoles, { role: '', dailyRate: 0, rateHistory: [] }]
        }));
    };

    const handleRemoveRole = (index: number) => {
        setFormData(prev => ({
            ...prev,
            additionalRoles: prev.additionalRoles.filter((_, i) => i !== index)
        }));
    };

    const handleRoleChange = (index: number, field: 'role' | 'dailyRate', value: string | number) => {
        const newRoles = [...formData.additionalRoles];
        newRoles[index] = { ...newRoles[index], [field]: value };
        setFormData(prev => ({ ...prev, additionalRoles: newRoles }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const employeeData = {
            name: formData.name,
            role: formData.role,
            dailyRate: Number(formData.dailyRate),
            rateHistory: formData.rateHistory, // Include rateHistory
            additionalRoles: formData.additionalRoles,
            joinedDate: formData.joinedDate,
            phone: formData.phone,
            nic: formData.nic,
            photoPath: formData.photoPath
        };

        let saved = true;
        if (editingId) {
            // Update
            saved = await updateEmployee(editingId, employeeData);
            if (saved) toast.success('Employee updated', { description: employeeData.name });
        } else {
            // Add
            const added = await addEmployee({
                ...employeeData,
                active: true,
            });
            if (added) toast.success('Employee added', { description: `${employeeData.name} can now be marked in attendance.` });
        }

        // Only clean up the old photo once the DB write actually succeeded — otherwise
        // the DB still points at it (e.g. save failed/rolled back) and deleting it here
        // would leave a broken reference.
        if (saved && initialPhotoPath && initialPhotoPath !== formData.photoPath) {
            removeAttachment('employee-photos', initialPhotoPath).catch(err => console.error('Error removing old photo:', err));
        }

        setIsModalOpen(false);
        resetForm();
    };

    const openIncrementModal = (employeeId: string, roleName: string, currentRate: number) => {
        setIncrementData({
            employeeId,
            roleName,
            currentRate,
            newRate: currentRate,
            effectiveDate: getSriLankaDate()
        });
        setShowIncrementModal(true);
    };

    const handleSaveIncrement = async () => {
        const { employeeId, roleName, newRate, effectiveDate } = incrementData;
        const newRateNum = Number(newRate);

        // Find the employee to update
        const employeeToUpdate = employees.find(emp => emp.id === employeeId);
        if (!employeeToUpdate) {
            console.error("Employee not found for increment.");
            setShowIncrementModal(false);
            return;
        }

        const newEntry = { rate: newRateNum, effectiveDate };
        let updatedEmployee = { ...employeeToUpdate };

        if (roleName === 'primary') {
            const currentHistory = [...(updatedEmployee.rateHistory || [])];

            // Backfill current rate if history is empty
            if (currentHistory.length === 0) {
                currentHistory.push({
                    rate: updatedEmployee.dailyRate,
                    effectiveDate: updatedEmployee.joinedDate // Assume initial rate started on join date
                });
            }

            const updatedHistory = [...currentHistory, newEntry];
            const isEffectiveNow = effectiveDate <= getSriLankaDate();
            updatedEmployee = {
                ...updatedEmployee,
                rateHistory: updatedHistory,
                dailyRate: isEffectiveNow ? newRateNum : updatedEmployee.dailyRate
            };
        } else {
            // Update Secondary Role
            const updatedRoles = (updatedEmployee.additionalRoles || []).map(r => {
                if (r.role === roleName) {
                    const currentHistory = [...(r.rateHistory || [])];

                    // Backfill current rate for role if history is empty
                    if (currentHistory.length === 0) {
                        currentHistory.push({
                            rate: r.dailyRate,
                            effectiveDate: updatedEmployee.joinedDate // Use employee join date as fallback for role start
                        });
                    }

                    const updatedHistory = [...currentHistory, newEntry];
                    const isEffectiveNow = effectiveDate <= getSriLankaDate();
                    return {
                        ...r,
                        rateHistory: updatedHistory,
                        dailyRate: isEffectiveNow ? newRateNum : r.dailyRate
                    };
                }
                return r;
            });
            updatedEmployee = { ...updatedEmployee, additionalRoles: updatedRoles };
        }

        const rateSaved = await updateEmployee(employeeId, updatedEmployee);
        if (rateSaved) {
            toast.success('Rate increment saved', {
                description: `${formatCurrency(newRateNum)} per day from ${formatDisplayDate(effectiveDate)}`,
            });
        }

        // Update local form data if we are currently editing this employee
        if (editingId === employeeId) {
            const isPrimary = roleName === 'primary';
            const isEffectiveNow = effectiveDate <= getSriLankaDate();

            if (isEffectiveNow) {
                if (isPrimary) {
                    setFormData(prev => ({ ...prev, dailyRate: newRateNum.toString(), rateHistory: updatedEmployee.rateHistory || [] }));
                } else {
                    setFormData(prev => ({ ...prev, additionalRoles: updatedEmployee.additionalRoles || [] }));
                }
            } else {
                // If future date, still update the background data structure (history) so another save doesn't overwrite it
                if (isPrimary) {
                    setFormData(prev => ({ ...prev, rateHistory: updatedEmployee.rateHistory || [] }));
                } else {
                    setFormData(prev => ({ ...prev, additionalRoles: updatedEmployee.additionalRoles || [] }));
                }
            }
        }

        setShowIncrementModal(false);
    };

    const handleDeactivate = async (employeeId: string) => {
        const employeeName = employees.find(emp => emp.id === employeeId)?.name ?? 'this employee';
        const confirmed = await confirmDialog({
            title: `Deactivate ${employeeName}?`,
            message: 'They will no longer appear in attendance and active workforce lists.\nAll historical attendance, salary, and payment records will be kept.',
            confirmLabel: 'Deactivate',
        });
        if (!confirmed) return;

        if (await updateEmployee(employeeId, { active: false })) {
            toast.success(`${employeeName} deactivated`, { description: 'You can reactivate them from the Inactive filter.' });
        }
    };

    const handleReactivate = async (employeeId: string) => {
        const employeeName = employees.find(emp => emp.id === employeeId)?.name ?? 'Employee';
        if (await updateEmployee(employeeId, { active: true })) {
            toast.success(`${employeeName} reactivated`);
        }
    };

    const handleDeleteInactive = async (employee: Employee) => {
        if (employee.active) return;

        const confirmed = await confirmDialog({
            title: `Permanently delete ${employee.name}?`,
            message: 'This removes their employee record and all related attendance and payment history.\nThis cannot be undone.',
            confirmLabel: 'Delete Employee',
            tone: 'danger',
        });
        if (!confirmed) return;

        if (await deleteEmployee(employee.id)) {
            toast.success(`${employee.name} deleted`);
        }
    };

    const employeesByStatus = employees.filter(emp => {
        if (selectedFilter === 'active') return emp.active;
        if (selectedFilter === 'inactive') return !emp.active;
        return true;
    });
    const roleOptions = Array.from(new Set(
        employees.flatMap(emp => [emp.role, ...(emp.additionalRoles || []).map(role => role.role)])
            .filter(Boolean)
    )).sort((a, b) => a.localeCompare(b));
    const filteredEmployees = employeesByStatus.filter(emp => {
        const matchesSearch = emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            emp.role.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (emp.nic && emp.nic.toLowerCase().includes(searchTerm.toLowerCase()));
        const employeeRoles = [emp.role, ...(emp.additionalRoles || []).map(role => role.role)];
        const matchesRole = selectedRole === 'all' || employeeRoles.includes(selectedRole);

        return matchesSearch && matchesRole;
    });
    const activeEmployees = employees.filter(emp => emp.active).length;
    const inactiveEmployees = employees.length - activeEmployees;
    const totalRoles = employees.reduce((count, emp) => count + 1 + (emp.additionalRoles?.length || 0), 0);

    return (
        <div className="shell employees-page">
            <div className="page-header employees-header">
                <div>
                    <div className="page-kicker">Workforce</div>
                    <h1 className="page-title">Employees</h1>
                    <p className="page-subtitle">Search worker profiles, manage roles and rates, and keep attendance-ready records clean.</p>
                </div>
                <button
                    onClick={handleOpenAdd}
                    className="btn btn-primary"
                >
                    <Plus size={18} />
                    Add Employee
                </button>
            </div>

            <div className="insight-strip">
                <div className="insight-card">
                    <div>
                        <span>Total Employees</span>
                        <strong>{employees.length}</strong>
                    </div>
                    <div className="soft-icon">
                        <Users size={20} />
                    </div>
                </div>
                <div className="insight-card">
                    <div>
                        <span>Active Employees</span>
                        <strong>{activeEmployees}</strong>
                    </div>
                    <div className="soft-icon">
                        <BadgeCheck size={20} />
                    </div>
                </div>
                <div className="insight-card">
                    <div>
                        <span>Inactive Employees</span>
                        <strong>{inactiveEmployees}</strong>
                    </div>
                    <div className="soft-icon warning">
                        <UserX size={20} />
                    </div>
                </div>
                <div className="insight-card">
                    <div>
                        <span>Roles Tracked</span>
                        <strong>{totalRoles}</strong>
                    </div>
                    <div className="soft-icon info">
                        <BriefcaseBusiness size={20} />
                    </div>
                </div>
            </div>

            <div className="site-filter-tabs employees-filter-tabs" role="tablist" aria-label="Filter employees by status">
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'active'}
                    className={`site-filter-tab ${selectedFilter === 'active' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('active')}
                >
                    Active Employees
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'inactive'}
                    className={`site-filter-tab ${selectedFilter === 'inactive' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('inactive')}
                >
                    Inactive Employees
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedFilter === 'all'}
                    className={`site-filter-tab ${selectedFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedFilter('all')}
                >
                    All Employees
                </button>
            </div>

            {isModalOpen && (
                <Modal onClose={handleCloseModal}>
                    <div className="modal-header">
                        <div>
                            <h2 className="modal-title">{editingId ? 'Edit Employee' : 'Add New Employee'}</h2>
                            <p className="modal-subtitle">Keep workforce records accurate for attendance and payroll.</p>
                        </div>
                        <button onClick={handleCloseModal} className="icon-button" type="button" aria-label="Close">
                            <X size={24} />
                        </button>
                    </div>

                    <form onSubmit={handleSubmit}>
                        <div className="employee-form-section-title">Profile</div>

                        <div className="form-field employee-photo-field">
                            <label className="label">Photo</label>
                            <div className="employee-photo-picker">
                                <button
                                    type="button"
                                    className="employee-photo-preview"
                                    onClick={() => photoInputRef.current?.click()}
                                    disabled={isUploadingPhoto}
                                >
                                    {isUploadingPhoto ? (
                                        <Loader2 size={22} className="animate-spin" />
                                    ) : photoPreviewUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={photoPreviewUrl} alt="" />
                                    ) : formData.photoPath ? (
                                        <AttachmentImage
                                            bucket="employee-photos"
                                            path={formData.photoPath}
                                            alt=""
                                            fallback={<Camera size={22} />}
                                        />
                                    ) : (
                                        <Camera size={22} />
                                    )}
                                </button>
                                <div>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            onClick={() => photoInputRef.current?.click()}
                                            disabled={isUploadingPhoto}
                                        >
                                            {formData.photoPath ? 'Replace Photo' : 'Upload Photo'}
                                        </button>
                                        {formData.photoPath && !isUploadingPhoto && (
                                            <button
                                                type="button"
                                                className="btn btn-danger-subtle btn-sm"
                                                onClick={handleRemovePhoto}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                    <p className="helper-text">JPEG, PNG or WebP, up to 5MB.</p>
                                </div>
                                <input
                                    ref={photoInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    onChange={handlePhotoChange}
                                />
                            </div>
                        </div>

                        <div className="form-field">
                            <label className="label">Full Name</label>
                            <input
                                required
                                type="text"
                                className="input"
                                value={formData.name}
                                onChange={e => setFormData({ ...formData, name: e.target.value })}
                                placeholder="e.g. John Doe"
                            />
                        </div>

                        <div className="form-grid">
                            <div className="form-field">
                                <label className="label">Role / Designation</label>
                                <input
                                    required
                                    type="text"
                                    className="input"
                                    value={formData.role}
                                    onChange={e => setFormData({ ...formData, role: e.target.value })}
                                    placeholder="e.g. Mason"
                                />
                            </div>
                            <div className="form-field">
                                <label className="label">Current Daily Rate</label>
                                <div className="flex gap-2">
                                    <input
                                        required
                                        type="number"
                                        className="input w-full"
                                        value={formData.dailyRate}
                                        onChange={e => setFormData({ ...formData, dailyRate: e.target.value })}
                                        placeholder="50"
                                        min="0"
                                    />
                                    {editingId && (
                                        <button
                                            type="button"
                                            onClick={() => openIncrementModal(editingId, 'primary', Number(formData.dailyRate))}
                                            className="btn btn-sm btn-outline text-blue-600 border-blue-200 hover:bg-blue-50 px-2"
                                            title="Add Increment"
                                        >
                                            <TrendingUp size={16} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="employee-form-section-title">Roles & Rates</div>
                        <div className="form-field border-t border-gray-100 pt-4">
                            <div className="flex justify-between items-center mb-2">
                                <label className="label text-sm font-semibold text-gray-500">Secondary Roles (Optional)</label>
                                <button
                                    type="button"
                                    onClick={handleAddRole}
                                    className="btn btn-sm btn-info flex items-center gap-1 text-xs"
                                >
                                    <Plus size={14} /> Add Role
                                </button>
                            </div>
                            {formData.additionalRoles.map((role, index) => (
                                <div key={index} className="flex gap-2 mb-2 items-center">
                                    <div className="flex-1">
                                        <input
                                            type="text"
                                            placeholder="Role (e.g. Driver)"
                                            className="input text-sm w-full"
                                            value={role.role}
                                            onChange={e => handleRoleChange(index, 'role', e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="w-32">
                                        <label className="text-xs text-gray-500 mb-1 block">Daily Rate</label>
                                        <div className="flex gap-1">
                                            <input
                                                type="number"
                                                placeholder="Rate"
                                                className="input text-sm w-full bg-white"
                                                value={role.dailyRate}
                                                onChange={e => handleRoleChange(index, 'dailyRate', Number(e.target.value))}
                                                required
                                                min="0"
                                            />
                                            {editingId && (
                                                <button
                                                    type="button"
                                                    onClick={() => openIncrementModal(editingId, role.role, role.dailyRate)}
                                                    className="btn btn-sm text-blue-600 hover:bg-blue-50 px-1 h-9 rounded border border-gray-200 bg-white"
                                                    title="Add Increment"
                                                >
                                                    <TrendingUp size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveRole(index)}
                                        className="btn btn-sm btn-danger-subtle btn-icon"
                                        title="Remove Role"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        <div className="employee-form-section-title">Contact</div>
                        <div className="form-field">
                            <label className="label">Mobile Number</label>
                            <input
                                required
                                type="tel"
                                className="input"
                                value={formData.phone}
                                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                placeholder="e.g. 0771234567"
                            />
                        </div>

                        <div className="form-field">
                            <label className="label">NIC Number</label>
                            <input
                                required
                                type="text"
                                className="input"
                                value={formData.nic}
                                onChange={e => setFormData({ ...formData, nic: e.target.value })}
                                placeholder="e.g. 960981306v"
                            />
                        </div>

                        <div className="form-field">
                            <label className="label">Joining Date</label>
                            <input
                                required
                                type="date"
                                className="input"
                                value={formData.joinedDate}
                                onChange={e => setFormData({ ...formData, joinedDate: e.target.value })}
                            />
                        </div>
                        <div className="flex justify-end gap-2 mt-6">
                            <button
                                type="button"
                                onClick={handleCloseModal}
                                className="btn btn-outline"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                            >
                                {editingId ? 'Update Employee' : 'Save Employee'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Increment Modal */}
            {showIncrementModal && (
                <Modal onClose={() => setShowIncrementModal(false)} className="max-w-sm">
                    <div className="modal-header">
                        <div>
                            <h3 className="modal-title">Add Rate Increment</h3>
                            <p className="modal-subtitle">
                                {incrementData.roleName === 'primary' ? 'Primary Role' : incrementData.roleName}
                            </p>
                        </div>
                    </div>

                    <div className="form-field">
                        <label className="label">New Daily Rate</label>
                        <input
                            type="number"
                            className="input text-lg font-bold"
                            value={incrementData.newRate}
                            onChange={e => setIncrementData({ ...incrementData, newRate: Number(e.target.value) })}
                            autoFocus
                        />
                        <p className="helper-text">Current rate: {formatCurrency(incrementData.currentRate)}</p>
                    </div>

                    <div className="form-field mb-6">
                        <label className="label">Effective From</label>
                        <input
                            type="date"
                            className="input"
                            value={incrementData.effectiveDate}
                            onChange={e => setIncrementData({ ...incrementData, effectiveDate: e.target.value })}
                        />
                        <p className="text-xs text-gray-400 mt-1">Changes will apply to attendance marked on or after this date.</p>
                    </div>

                    <div className="flex justify-end gap-2">
                        <button
                            onClick={() => setShowIncrementModal(false)}
                            className="btn btn-outline"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleSaveIncrement}
                            className="btn btn-primary"
                            disabled={incrementData.newRate <= 0}
                        >
                            Save Increment
                        </button>
                    </div>
                </Modal>
            )}

            <div className="workbench-panel employees-workbench mb-6">
                <div className="workbench-header">
                    <div>
                        <h2 className="workbench-title">Workforce Directory</h2>
                        <p className="workbench-meta">
                            Showing {filteredEmployees.length} of {employeesByStatus.length} employees
                        </p>
                    </div>
                    <div className="employees-directory-controls">
                        <div className="search-box employees-search-box">
                            <Search size={18} className="text-[var(--color-text-muted)]" />
                            <input
                                type="text"
                                placeholder="Search name, role, or NIC..."
                                className="input"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <select
                            className="input employees-role-filter"
                            value={selectedRole}
                            onChange={e => setSelectedRole(e.target.value)}
                            aria-label="Filter employees by role"
                        >
                            <option value="all">All roles</option>
                            {roleOptions.map(role => (
                                <option key={role} value={role}>{role}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="workbench-body">
                    {filteredEmployees.length === 0 ? (
                        <div className="empty-state">
                        <div>
                            <User size={44} className="mx-auto" />
                            <h3>No employees found</h3>
                            <p>{searchTerm ? 'Adjust the search term.' : 'Switch filters or add a new worker.'}</p>
                        </div>
                        </div>
                    ) : (
                        <div className="table-container employees-table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Roles</th>
                                        <th>Contact</th>
                                        <th>Daily Rate</th>
                                        <th>Status</th>
                                        <th style={{ textAlign: 'center', width: '260px' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredEmployees.map(emp => (
                                        <tr key={emp.id} className={`employees-table-row ${!emp.active ? 'employee-row-inactive' : ''}`}>
                                            <td data-label="Employee">
                                                <div className="employee-cell">
                                                    <AttachmentImage
                                                        bucket="employee-photos"
                                                        path={emp.photoPath}
                                                        alt={emp.name}
                                                        className="avatar-sm avatar-photo"
                                                        fallback={<div className="avatar-sm">{emp.name.charAt(0).toUpperCase()}</div>}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-[var(--color-text-main)]">{emp.name}</div>
                                                        <div className="subtle-line">Joined {emp.joinedDate.split('T')[0]}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td data-label="Roles">
                                                <div className="pill-row">
                                                    <span className="role-pill">{emp.role}</span>
                                                    {emp.additionalRoles?.map(role => (
                                                        <span key={role.role} className="role-pill">{role.role}</span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td data-label="Contact">
                                                <div className="subtle-stack">
                                                    <div className="subtle-line">
                                                        <Phone size={13} />
                                                        <span className="font-mono">{emp.phone || 'No phone'}</span>
                                                    </div>
                                                    <div className="subtle-line">
                                                        <span>NIC</span>
                                                        <span className="font-mono uppercase">{emp.nic || '-'}</span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td data-label="Current Rate">
                                                <span className="rate-chip">
                                                    <span>Current</span>
                                                    {formatCurrency(emp.dailyRate)}
                                                </span>
                                            </td>
                                            <td data-label="Status">
                                                <span className={`badge ${emp.active ? 'badge-active' : 'badge-inactive'}`}>
                                                    {emp.active ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="text-center" data-label="Actions">
                                                <div className="employees-row-actions">
                                                    <button
                                                        onClick={() => handleEdit(emp)}
                                                        className="btn btn-info btn-sm"
                                                        title="Edit employee"
                                                    >
                                                        <Edit size={16} />
                                                        Edit
                                                    </button>
                                                    {emp.active ? (
                                                        <button
                                                            onClick={() => handleDeactivate(emp.id)}
                                                            className="btn btn-danger-subtle btn-sm"
                                                            title="Deactivate employee"
                                                            type="button"
                                                        >
                                                            <UserX size={15} />
                                                            Deactivate
                                                        </button>
                                                    ) : (
                                                        <>
                                                            <button
                                                                onClick={() => handleReactivate(emp.id)}
                                                                className="btn btn-outline btn-sm"
                                                                title="Reactivate employee"
                                                                type="button"
                                                            >
                                                                <RotateCcw size={15} />
                                                                Reactivate
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteInactive(emp)}
                                                                className="btn btn-danger-subtle btn-sm"
                                                                title="Delete inactive employee"
                                                                type="button"
                                                            >
                                                                <Trash2 size={15} />
                                                                Delete
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

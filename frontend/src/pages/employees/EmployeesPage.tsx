import React, { useState, useEffect } from 'react';
import { Users, Plus, Edit2, RefreshCw, AlertCircle, Key, Shield, CheckCircle2, XCircle } from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { User, UserRole, EmployeeDesignation } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';
import { TableSkeleton } from '../../components/common/Skeleton.js';

export const EmployeesPage: React.FC = () => {
  const [employees, setEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Employee Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('WORKER');
  const [designation, setDesignation] = useState<EmployeeDesignation>('ATTENDANT');

  // Password Reset Modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);
  const [targetUserName, setTargetUserName] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const fetchEmployees = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<User[]>('/users', { force, signal });
      if (!signal?.aborted) setEmployees(data);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load employees.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchEmployees(false, controller.signal);
    return () => controller.abort();
  }, []);

  const openAddUserModal = () => {
    setEditingUser(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setPassword('Worker@123');
    setRole('WORKER');
    setDesignation('ATTENDANT');
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: User) => {
    setEditingUser(u);
    setFullName(u.fullName);
    setPhone(u.phone);
    setEmail(u.email || '');
    setRole(u.role);
    setDesignation((u.designation as EmployeeDesignation) || 'ATTENDANT');
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, {
          fullName,
          phone,
          email: email || null,
          role,
          designation
        });
      } else {
        await api.post('/users', {
          fullName,
          phone,
          email: email || null,
          password,
          role,
          designation
        });
      }
      setUserModalOpen(false);
      fetchEmployees();
    } catch (err: any) {
      alert(err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (id: string) => {
    try {
      await api.patch(`/users/${id}/status`);
      fetchEmployees();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle status');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId || !newPassword) return;
    setSubmitting(true);
    try {
      await api.post(`/users/${targetUserId}/reset-password`, { newPassword });
      setResetModalOpen(false);
      alert('Password updated successfully');
    } catch (err: any) {
      alert(err.message || 'Failed to reset password');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && employees.length === 0) {
    return (
      <div className="space-y-4">
        <TableSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Staff List & Roles</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Add or edit staff accounts, roles (Owner, Manager, Worker), and passwords
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchEmployees(true)}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
          <button
            onClick={openAddUserModal}
            className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* EMPLOYEES TABLE */}
      {employees.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No Employees Registered"
          description="Click above to add staff members to the station system."
          actionText="Add Employee"
          onAction={openAddUserModal}
        />
      ) : (
        <ResponsiveTable
          data={employees}
          keyExtractor={(emp) => emp.id}
          columns={[
            {
              key: 'name',
              header: 'Employee Name',
              render: (emp) => (
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#eef3f8] text-[#193653] font-bold flex items-center justify-center shrink-0 border border-[#d5e1ed]">
                    {emp.fullName.charAt(0)}
                  </div>
                  <div>
                    <span className="font-bold text-[#243447]">{emp.fullName}</span>
                    <div className="text-[10px] text-[#718096]">
                      Joined: {new Date(emp.createdAt).toLocaleDateString('en-IN')}
                    </div>
                  </div>
                </div>
              )
            },
            {
              key: 'contact',
              header: 'Contact',
              render: (emp) => (
                <div>
                  <div className="font-mono text-[#243447] font-medium text-xs">{emp.phone}</div>
                  {emp.email && <div className="text-[11px] text-[#718096]">{emp.email}</div>}
                </div>
              )
            },
            {
              key: 'role',
              header: 'Role',
              render: (emp) => (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                    emp.role === 'OWNER'
                      ? 'bg-[#eef3f8] text-[#193653] border border-[#d5e1ed]'
                      : emp.role === 'MANAGER'
                      ? 'bg-amber-50 text-[#C18428] border border-amber-200'
                      : 'bg-emerald-50 text-[#16865B] border border-emerald-200'
                  }`}
                >
                  {emp.role}
                </span>
              )
            },
            {
              key: 'designation',
              header: 'Designation',
              hideOnTablet: true,
              render: (emp) => (
                <span className="font-medium text-[#718096] text-xs">{emp.designation || 'ATTENDANT'}</span>
              )
            },
            {
              key: 'shifts',
              header: 'Shift Assignment',
              hideOnTablet: true,
              render: (emp) =>
                emp.shiftAssignments && emp.shiftAssignments.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {emp.shiftAssignments.map((s: any, idx: number) => (
                      <span
                        key={idx}
                        className="px-1.5 py-0.5 bg-[#F5F7FA] text-[#243447] rounded text-[10px] border border-[#E3E8EF]"
                      >
                        {s.shift.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[#718096] text-[11px]">Unassigned</span>
                )
            },
            {
              key: 'status',
              header: 'Status',
              render: (emp) => (
                <Badge variant={emp.status === 'ACTIVE' ? 'success' : 'neutral'}>{emp.status}</Badge>
              )
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (emp) => (
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTargetUserId(emp.id);
                      setTargetUserName(emp.fullName);
                      setNewPassword('');
                      setResetModalOpen(true);
                    }}
                    title="Reset Password"
                    className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#718096] hover:text-[#C18428] hover:bg-amber-50 rounded-lg transition-colors"
                  >
                    <Key className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditUserModal(emp)}
                    title="Edit Details"
                    className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#718096] hover:text-[#193653] hover:bg-[#eef3f8] rounded-lg transition-colors"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(emp.id)}
                    title={emp.status === 'ACTIVE' ? 'Deactivate Account' : 'Activate Account'}
                    className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#718096] hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    {emp.status === 'ACTIVE' ? (
                      <XCircle className="w-4 h-4 text-[#DC4545]" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#16865B]" />
                    )}
                  </button>
                </div>
              )
            }
          ]}
          renderMobileCard={(emp) => (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#eef3f8] text-[#193653] font-bold flex items-center justify-center shrink-0 border border-[#d5e1ed]">
                    {emp.fullName.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#243447] truncate">{emp.fullName}</div>
                    <div className="text-xs font-mono text-[#718096]">{emp.phone}</div>
                  </div>
                </div>
                <Badge variant={emp.status === 'ACTIVE' ? 'success' : 'neutral'}>{emp.status}</Badge>
              </div>
              <div className="flex items-center justify-between text-xs text-[#718096]">
                <span>Role: <strong className="text-[#243447]">{emp.role}</strong></span>
                <span>{emp.designation || 'ATTENDANT'}</span>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E3E8EF]">
                <button
                  type="button"
                  onClick={() => openEditUserModal(emp)}
                  className="flex-1 min-h-[42px] py-2 px-3 rounded-lg bg-[#eef3f8] text-[#193653] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetUserId(emp.id);
                    setTargetUserName(emp.fullName);
                    setNewPassword('');
                    setResetModalOpen(true);
                  }}
                  className="flex-1 min-h-[42px] py-2 px-3 rounded-lg bg-amber-50 text-[#C18428] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Key className="w-3.5 h-3.5" /> Reset Pin
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(emp.id)}
                  className="min-h-[42px] min-w-[42px] p-2 rounded-lg border border-[#E3E8EF] flex items-center justify-center"
                  title={emp.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                >
                  {emp.status === 'ACTIVE' ? (
                    <XCircle className="w-4 h-4 text-[#DC4545]" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-[#16865B]" />
                  )}
                </button>
              </div>
            </div>
          )}
        />
      )}

      {/* CREATE / EDIT USER MODAL */}
      <Modal
        isOpen={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? 'Edit Employee Details' : 'Register New Employee'}
        subtitle="Manage personal contact information, authorization role and station designation"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ramesh Kumar"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 00000"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@petrolpump.com"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          {!editingUser && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Initial Account Password *
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                System Role (RBAC) *
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                <option value="WORKER">Worker (Nozzle Attendant/Operator)</option>
                <option value="MANAGER">Manager (Shift Supervisor)</option>
                <option value="OWNER">Owner (Full Admin Privileges)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Station Designation *
              </label>
              <select
                value={designation}
                onChange={(e) => setDesignation(e.target.value as EmployeeDesignation)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                <option value="ATTENDANT">Attendant (Nozzle Operator)</option>
                <option value="CASHIER">Cashier (Cash Desk)</option>
                <option value="SUPERVISOR">Supervisor (Forecourt Lead)</option>
                <option value="OPERATOR">Operator</option>
                <option value="ACCOUNTANT">Accountant</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingUser ? 'Update Employee' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* PASSWORD RESET MODAL */}
      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title={`Reset Password: ${targetUserName}`}
        subtitle="Administrator override of employee sign-in credentials"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Updating...' : 'Set New Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

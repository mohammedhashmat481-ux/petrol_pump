import React, { useState, useEffect } from 'react';
import {
  FileText,
  Plus,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Clock
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.js';
import { Expense, ExpenseCategory } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';
import { TableSkeleton } from '../../components/common/Skeleton.js';

export const ExpensesPage: React.FC = () => {
  const { user } = useAuth();
  const isManagerOrOwner = user?.role === 'OWNER' || user?.role === 'MANAGER';
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expense Modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('TEA_SNACKS');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchExpenses = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<Expense[]>('/expenses', { force, signal });
      if (!signal?.aborted) setExpenses(data);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load expenses.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchExpenses(false, controller.signal);
    return () => controller.abort();
  }, []);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/expenses', {
        category,
        amount: parseFloat(amount),
        description,
        remarks: remarks || null
      });
      setExpenseModalOpen(false);
      setAmount('');
      setDescription('');
      setRemarks('');
      fetchExpenses();
    } catch (err: any) {
      alert(err.message || 'Failed to log expense');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveStatus = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      await api.patch(`/expenses/${id}/approve`, { status });
      fetchExpenses();
    } catch (err: any) {
      alert(err.message || 'Failed to update approval status');
    }
  };

  const totalApproved = React.useMemo(
    () => expenses.filter((e) => e.status === 'APPROVED').reduce((sum, e) => sum + Number(e.amount), 0),
    [expenses]
  );

  const totalPending = React.useMemo(
    () => expenses.filter((e) => e.status === 'PENDING_APPROVAL').reduce((sum, e) => sum + Number(e.amount), 0),
    [expenses]
  );

  if (loading && expenses.length === 0) {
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
          <h1 className="text-xl font-bold text-slate-800">Daily Expenses</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Write small pump spending like tea, generator fuel, cleaning, or repairs
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchExpenses(true)}
            className="p-2 min-h-[42px] min-w-[42px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
          <button
            onClick={() => setExpenseModalOpen(true)}
            className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-[#193653] rounded-lg hover:bg-[#315B80] shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Approved Expenses</span>
            <div className="text-2xl font-bold text-slate-800 font-mono mt-1">
              ₹{totalApproved.toFixed(2)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#16865B] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Waiting for Manager</span>
            <div className="text-2xl font-bold text-amber-800 font-mono mt-1">
              ₹{totalPending.toFixed(2)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#C18428] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* EXPENSES TABLE */}
      {expenses.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No Expenses Logged"
          description="Click the button above to record your first operational or petty expense."
          actionText="Record Expense"
          onAction={() => setExpenseModalOpen(true)}
        />
      ) : (
        <ResponsiveTable
          data={expenses}
          keyExtractor={(e) => e.id}
          columns={[
            {
              key: 'date',
              header: 'Date',
              render: (e) => (
                <span className="font-mono text-xs text-[#718096]">
                  {new Date(e.createdAt).toLocaleDateString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  })}
                </span>
              )
            },
            {
              key: 'category',
              header: 'Category',
              render: (e) => (
                <span className="font-semibold text-[#243447]">{e.category.replace('_', ' ')}</span>
              )
            },
            {
              key: 'description',
              header: 'Description',
              render: (e) => (
                <span className="text-[#718096] max-w-sm truncate block">{e.description}</span>
              )
            },
            {
              key: 'recordedBy',
              header: 'Recorded By',
              hideOnTablet: true,
              render: (e) => <span className="text-[#718096]">{e.recordedBy?.fullName}</span>
            },
            {
              key: 'amount',
              header: 'Amount',
              render: (e) => (
                <span className="font-mono font-bold text-[#243447] text-sm">
                  ₹{Number(e.amount).toFixed(2)}
                </span>
              )
            },
            {
              key: 'status',
              header: 'Status',
              render: (e) => (
                <Badge
                  variant={
                    e.status === 'APPROVED'
                      ? 'success'
                      : e.status === 'REJECTED'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {e.status === 'APPROVED'
                    ? 'Approved'
                    : e.status === 'REJECTED'
                    ? 'Rejected'
                    : 'Waiting'}
                </Badge>
              )
            },
            {
              key: 'approval',
              header: 'Approval',
              align: 'right',
              render: (e) =>
                e.status === 'PENDING_APPROVAL' ? (
                  isManagerOrOwner ? (
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApproveStatus(e.id, 'APPROVED')}
                        title="Approve Expense"
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#16865B] hover:bg-emerald-50 rounded-lg"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveStatus(e.id, 'REJECTED')}
                        title="Reject Expense"
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[#DC4545] hover:bg-rose-50 rounded-lg"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#718096]">Waiting</span>
                  )
                ) : (
                  <span className="text-[11px] text-[#718096]">
                    {e.approvedBy ? `by ${e.approvedBy.fullName}` : 'Approved'}
                  </span>
                )
            }
          ]}
          renderMobileCard={(e) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#193653]">{e.category.replace('_', ' ')}</div>
                  <div className="text-sm font-semibold text-[#243447] mt-0.5">{e.description}</div>
                </div>
                <div className="text-base font-mono font-bold text-[#243447] shrink-0">
                  ₹{Number(e.amount).toFixed(2)}
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-[#718096] pt-2 border-t border-[#E3E8EF]">
                <div>
                  <span>{e.recordedBy?.fullName}</span> •{' '}
                  <span className="font-mono">
                    {new Date(e.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </span>
                </div>
                <Badge
                  variant={
                    e.status === 'APPROVED'
                      ? 'success'
                      : e.status === 'REJECTED'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {e.status === 'APPROVED'
                    ? 'Approved'
                    : e.status === 'REJECTED'
                    ? 'Rejected'
                    : 'Waiting'}
                </Badge>
              </div>
              {isManagerOrOwner && e.status === 'PENDING_APPROVAL' && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleApproveStatus(e.id, 'APPROVED')}
                    className="flex-1 min-h-[44px] py-2 bg-[#16865B] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveStatus(e.id, 'REJECTED')}
                    className="flex-1 min-h-[44px] py-2 bg-[#DC4545] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <XCircle className="w-4 h-4" /> Reject
                  </button>
                </div>
              )}
            </div>
          )}
        />
      )}

      {/* RECORD EXPENSE MODAL */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Add Expense"
        subtitle="Write money spent on tea, cleaning, generator or repairs"
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              What did you spend on? *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm"
            >
              <option value="TEA_SNACKS">Tea & Snacks</option>
              <option value="GENERATOR_DIESEL">Generator Fuel</option>
              <option value="STATIONERY">Paper Rolls / Pen</option>
              <option value="MAINTENANCE">Cleaning & Repair</option>
              <option value="EMPLOYEE_EXPENSE">Staff Advance / Travel</option>
              <option value="OFFICE_EXPENSE">Office Expense</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount (₹) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 250"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-[#E3E8EF] rounded-lg text-base font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Details *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Tea for staff or pipe repair"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Extra Note (Optional)
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional note..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#193653] hover:bg-[#315B80] rounded-lg shadow-sm"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

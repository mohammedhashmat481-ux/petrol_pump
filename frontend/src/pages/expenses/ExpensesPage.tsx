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
import { api } from '../../api/client.js';
import { Expense, ExpenseCategory } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';

export const ExpensesPage: React.FC = () => {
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

  const fetchExpenses = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<Expense[]>('/expenses');
      setExpenses(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenses();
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

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-sky-600" />
        <span className="text-xs font-medium">Fetching expense vouchers...</span>
      </div>
    );
  }

  const totalApproved = expenses
    .filter((e) => e.status === 'APPROVED')
    .reduce((sum, e) => sum + Number(e.amount), 0);

  const totalPending = expenses
    .filter((e) => e.status === 'PENDING_APPROVAL')
    .reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Forecourt & Operational Expenses</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Log forecourt petty expenses, diesel generator self-consumption, maintenance vouchers and approvals
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchExpenses}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
          <button
            onClick={() => setExpenseModalOpen(true)}
            className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Record Expense</span>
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
            <span className="text-xs font-medium text-slate-500">Total Approved Expenses</span>
            <div className="text-2xl font-bold text-slate-800 font-mono mt-1">
              ₹{totalApproved.toFixed(2)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Pending Manager Approval</span>
            <div className="text-2xl font-bold text-amber-800 font-mono mt-1">
              ₹{totalPending.toFixed(2)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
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
                  {e.status}
                </Badge>
              )
            },
            {
              key: 'approval',
              header: 'Approval',
              align: 'right',
              render: (e) =>
                e.status === 'PENDING_APPROVAL' ? (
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
                  {e.status}
                </Badge>
              </div>
              {e.status === 'PENDING_APPROVAL' && (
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
        title="Record Forecourt Expense"
        subtitle="Voucher for staff conveyance, maintenance or station petty cash"
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Expense Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="TEA_SNACKS">Tea & Staff Refreshments</option>
              <option value="GENERATOR_DIESEL">Generator Diesel Self-Consumption</option>
              <option value="STATIONERY">Stationery & Printer Paper Rolls</option>
              <option value="MAINTENANCE">Forecourt Minor Repairs & Cleaning</option>
              <option value="EMPLOYEE_EXPENSE">Staff Advance / Conveyance</option>
              <option value="OFFICE_EXPENSE">Office Supplies</option>
              <option value="OTHER">Other Operational Expense</option>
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
              placeholder="e.g. 250.00"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-[#E3E8EF] rounded-lg text-base sm:text-sm font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description / Voucher Particulars *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Diesel dispensed for backup power generator testing"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Remarks (Optional)
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Approved as per station emergency protocol"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Recording...' : 'Log Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

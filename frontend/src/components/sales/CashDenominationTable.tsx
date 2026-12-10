import React, { useState, useEffect } from 'react';
import {
  Banknote,
  Coins,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  IndianRupee,
  UserCheck
} from 'lucide-react';
import { api } from '../../api/client.js';
import {
  CurrencyDenomination,
  DenominationCountItem,
  ShiftCashReconciliation,
  UserRole
} from '../../types/index.js';
import { Badge } from '../common/Badge.js';

interface CashDenominationTableProps {
  shiftSessionId: string;
  expectedCash: number;
  readOnly?: boolean;
  initialReconciliation?: ShiftCashReconciliation | null;
  userRole?: UserRole;
  onChange?: (data: {
    denominations: DenominationCountItem[];
    actualPhysicalCash: number;
    varianceAmount: number;
    varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
    openingFloat: number;
    cashRefunds: number;
    cashDrops: number;
    workerRemarks: string;
  }) => void;
  onVerified?: () => void;
}

const DEFAULT_DENOMINATIONS: Array<{ value: number; type: 'NOTE' | 'COIN'; label: string }> = [
  { value: 500, type: 'NOTE', label: '₹500 Note' },
  { value: 200, type: 'NOTE', label: '₹200 Note' },
  { value: 100, type: 'NOTE', label: '₹100 Note' },
  { value: 50, type: 'NOTE', label: '₹50 Note' },
  { value: 20, type: 'NOTE', label: '₹20 Note' },
  { value: 10, type: 'NOTE', label: '₹10 Note' },
  { value: 20, type: 'COIN', label: '₹20 Coin' },
  { value: 10, type: 'COIN', label: '₹10 Coin' },
  { value: 5, type: 'COIN', label: '₹5 Coin' },
  { value: 2, type: 'COIN', label: '₹2 Coin' },
  { value: 1, type: 'COIN', label: '₹1 Coin' }
];

export const CashDenominationTable: React.FC<CashDenominationTableProps> = ({
  shiftSessionId,
  expectedCash,
  readOnly = false,
  initialReconciliation,
  userRole,
  onChange,
  onVerified
}) => {
  const [denominationsList, setDenominationsList] = useState<
    Array<{ value: number; type: 'NOTE' | 'COIN'; label: string }>
  >(DEFAULT_DENOMINATIONS);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [openingFloat, setOpeningFloat] = useState<number>(0);
  const [cashRefunds, setCashRefunds] = useState<number>(0);
  const [cashDrops, setCashDrops] = useState<number>(0);
  const [workerRemarks, setWorkerRemarks] = useState<string>('');
  const [managerRemarks, setManagerRemarks] = useState<string>('');
  const [showAdjustments, setShowAdjustments] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Load configured denominations from backend API (shared via API cache)
  useEffect(() => {
    const controller = new AbortController();
    const fetchDenominations = async () => {
      try {
        const res = await api.get<CurrencyDenomination[]>('/shifts/denominations', {
          signal: controller.signal
        });
        if (!controller.signal.aborted && res && res.length > 0) {
          setDenominationsList(
            res.map((d) => ({
              value: d.value,
              type: d.type,
              label: d.label
            }))
          );
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setDenominationsList(DEFAULT_DENOMINATIONS);
        }
      }
    };
    fetchDenominations();
    return () => controller.abort();
  }, []);

  // Initialize from initialReconciliation if provided
  useEffect(() => {
    if (initialReconciliation) {
      const initialCounts: Record<string, number> = {};
      if (initialReconciliation.denominations && Array.isArray(initialReconciliation.denominations)) {
        initialReconciliation.denominations.forEach((d) => {
          const key = `${d.type}_${d.value}`;
          initialCounts[key] = d.count;
        });
      }
      setCounts(initialCounts);
      setOpeningFloat(Number(initialReconciliation.openingFloat || 0));
      setCashRefunds(Number(initialReconciliation.cashRefunds || 0));
      setCashDrops(Number(initialReconciliation.cashDrops || 0));
      setWorkerRemarks(initialReconciliation.workerRemarks || '');
      setManagerRemarks(initialReconciliation.managerRemarks || '');
    }
  }, [initialReconciliation]);

  // Handle count change
  const handleCountChange = (type: 'NOTE' | 'COIN', value: number, val: string) => {
    const numeric = Math.max(0, parseInt(val, 10) || 0);
    const key = `${type}_${value}`;
    const nextCounts = { ...counts, [key]: numeric };
    setCounts(nextCounts);
    notifyParent(nextCounts, openingFloat, cashRefunds, cashDrops, workerRemarks);
  };

  const handleIncrement = (type: 'NOTE' | 'COIN', value: number, step: number) => {
    const key = `${type}_${value}`;
    const current = counts[key] || 0;
    const next = Math.max(0, current + step);
    const nextCounts = { ...counts, [key]: next };
    setCounts(nextCounts);
    notifyParent(nextCounts, openingFloat, cashRefunds, cashDrops, workerRemarks);
  };

  const handleResetAll = () => {
    const resetCounts: Record<string, number> = {};
    denominationsList.forEach((d) => {
      resetCounts[`${d.type}_${d.value}`] = 0;
    });
    setCounts(resetCounts);
    notifyParent(resetCounts, openingFloat, cashRefunds, cashDrops, workerRemarks);
  };

  // Calculate live sum (memoized for responsive keypad typing)
  const denominationItems: DenominationCountItem[] = React.useMemo(
    () =>
      denominationsList.map((d) => {
        const key = `${d.type}_${d.value}`;
        const count = counts[key] || 0;
        return {
          value: d.value,
          type: d.type,
          count,
          total: count * d.value
        };
      }),
    [denominationsList, counts]
  );

  const actualPhysicalCash = React.useMemo(
    () => denominationItems.reduce((sum, item) => sum + item.total, 0),
    [denominationItems]
  );

  // Compute live expected cash taking float, refunds, and drops into account
  const computedExpectedCash = Math.max(
    0,
    expectedCash + openingFloat - cashRefunds - cashDrops
  );

  const varianceAmount = Math.round((actualPhysicalCash - computedExpectedCash) * 100) / 100;
  let varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' = 'BALANCED';
  if (Math.abs(varianceAmount) < 1.0) {
    varianceStatus = 'BALANCED';
  } else if (varianceAmount > 0) {
    varianceStatus = 'SURPLUS';
  } else {
    varianceStatus = 'SHORTAGE';
  }

  const notifyParent = (
    currentCounts: Record<string, number>,
    flt: number,
    ref: number,
    drp: number,
    rem: string
  ) => {
    if (!onChange) return;
    const items: DenominationCountItem[] = denominationsList.map((d) => {
      const key = `${d.type}_${d.value}`;
      const count = currentCounts[key] || 0;
      return {
        value: d.value,
        type: d.type,
        count,
        total: count * d.value
      };
    });
    const phys = items.reduce((sum, i) => sum + i.total, 0);
    const exp = Math.max(0, expectedCash + flt - ref - drp);
    const diff = Math.round((phys - exp) * 100) / 100;
    let status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' = 'BALANCED';
    if (Math.abs(diff) < 1.0) status = 'BALANCED';
    else if (diff > 0) status = 'SURPLUS';
    else status = 'SHORTAGE';

    onChange({
      denominations: items,
      actualPhysicalCash: phys,
      varianceAmount: diff,
      varianceStatus: status,
      openingFloat: flt,
      cashRefunds: ref,
      cashDrops: drp,
      workerRemarks: rem
    });
  };

  const handleManagerVerification = async (newStatus: 'VERIFIED' | 'REJECTED') => {
    if (!shiftSessionId) return;
    setVerifying(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await api.post(`/shifts/${shiftSessionId}/cash-reconciliation/verify`, {
        status: newStatus,
        managerRemarks: managerRemarks || undefined
      });
      setActionSuccess(`Physical cash reconciliation successfully ${newStatus.toLowerCase()}!`);
      if (onVerified) onVerified();
    } catch (err: any) {
      setActionError(err.message || 'Failed to verify cash reconciliation');
    } finally {
      setVerifying(false);
    }
  };

  const isManagerOrOwner = userRole === 'MANAGER' || userRole === 'OWNER';
  const notes = React.useMemo(() => denominationsList.filter((d) => d.type === 'NOTE'), [denominationsList]);
  const coins = React.useMemo(() => denominationsList.filter((d) => d.type === 'COIN'), [denominationsList]);

  return (
    <div className="space-y-5">
      {/* HEADER & SUMMARY STATUS */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 text-[#243447] space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-[#16865B]" />
              <span>Count Cash Notes & Coins</span>
            </h3>
            {initialReconciliation && (
              <Badge
                variant={
                  initialReconciliation.status === 'VERIFIED'
                    ? 'success'
                    : initialReconciliation.status === 'REJECTED'
                    ? 'danger'
                    : 'warning'
                }
              >
                {initialReconciliation.status === 'VERIFIED'
                  ? 'Checked by Manager'
                  : initialReconciliation.status === 'REJECTED'
                  ? 'Needs Fix'
                  : 'Waiting Check'}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Enter how many notes and coins you have in hand
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={handleResetAll}
            className="flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors self-start"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear All</span>
          </button>
        )}
      </div>

      {/* ACTION ALERTS */}
      {actionSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {actionError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs font-medium text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* METRIC COMPARISON TILES */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Expected Cash */}
        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
          <span className="text-[11px] font-bold text-slate-500 block">
            Cash Should Have
          </span>
          <div className="text-lg font-bold font-mono text-slate-800 mt-1">
            ₹{computedExpectedCash.toFixed(2)}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            From meter sales
          </span>
        </div>

        {/* Actual Physical Cash */}
        <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200">
          <span className="text-[11px] font-bold text-[#16865B] block">
            Cash You Counted
          </span>
          <div className="text-xl font-black font-mono text-[#16865B] mt-1">
            ₹{actualPhysicalCash.toFixed(2)}
          </div>
          <span className="text-[10px] text-[#16865B] mt-0.5 block">
            Total notes & coins
          </span>
        </div>

        {/* Cash Variance */}
        <div
          className={`p-3.5 rounded-xl border ${
            Math.abs(varianceAmount) < 1.0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : varianceAmount > 0
              ? 'bg-sky-50 border-sky-200 text-sky-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="text-[11px] font-bold block opacity-80">
            Difference
          </span>
          <div className="text-lg font-bold font-mono mt-1">
            {varianceAmount > 0 ? `+₹${varianceAmount.toFixed(2)}` : `₹${varianceAmount.toFixed(2)}`}
          </div>
          <span className="text-[10px] font-semibold mt-0.5 block">
            {varianceStatus === 'BALANCED'
              ? 'Exact Match (₹0)'
              : varianceStatus === 'SURPLUS'
              ? 'Extra Cash'
              : 'Cash Less'}
          </span>
        </div>

        {/* Verification Status */}
        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-slate-500 block">
            Cash Status
          </span>
          <div className="mt-1">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                varianceStatus === 'BALANCED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : varianceStatus === 'SURPLUS'
                  ? 'bg-sky-100 text-sky-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {varianceStatus === 'BALANCED'
                ? 'Exact Match'
                : varianceStatus === 'SURPLUS'
                ? 'Extra Cash'
                : 'Cash Less'}
            </span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {readOnly ? 'Checked by Manager' : 'Ready to send'}
          </span>
        </div>
      </div>

      {/* FLOAT / REFUND / DROPS OPTIONAL ADJUSTMENTS (COLLAPSIBLE FOR SIMPLICITY) */}
      {!readOnly && (
        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setShowAdjustments((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-700"
          >
            <span>Extra Cash Info (Starting Cash / Cash Given Early — Optional)</span>
            <span className="text-[#315B80] underline">{showAdjustments ? 'Hide' : 'Open'}</span>
          </button>
          {showAdjustments && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Starting Cash in Drawer (₹)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={openingFloat || ''}
                  onChange={(e) => {
                    const val = Math.max(0, parseFloat(e.target.value) || 0);
                    setOpeningFloat(val);
                    notifyParent(counts, val, cashRefunds, cashDrops, workerRemarks);
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2 min-h-[42px] bg-white border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Cash Returned to Customer (₹)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={cashRefunds || ''}
                  onChange={(e) => {
                    const val = Math.max(0, parseFloat(e.target.value) || 0);
                    setCashRefunds(val);
                    notifyParent(counts, openingFloat, val, cashDrops, workerRemarks);
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2 min-h-[42px] bg-white border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Cash Given to Manager Earlier (₹)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={cashDrops || ''}
                  onChange={(e) => {
                    const val = Math.max(0, parseFloat(e.target.value) || 0);
                    setCashDrops(val);
                    notifyParent(counts, openingFloat, cashRefunds, val, workerRemarks);
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2 min-h-[42px] bg-white border border-slate-300 rounded-lg text-sm font-mono font-semibold text-slate-800"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* DENOMINATION COUNTING TABLES: TWO COLUMN GRID (NOTES & COINS) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. CURRENCY NOTES TABLE */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
          <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-700" />
              <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                Currency Notes
              </h4>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-800">
              ₹
              {denominationItems
                .filter((d) => d.type === 'NOTE')
                .reduce((s, i) => s + i.total, 0)
                .toLocaleString('en-IN')}
            </span>
          </div>

          <div className="overflow-x-auto scroll-touch">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-2.5 sm:px-3">Denom</th>
                  <th className="py-2.5 px-2 sm:px-3 text-center">Count</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {notes.map((item) => {
                  const count = counts[`NOTE_${item.value}`] || 0;
                  const total = count * item.value;
                  return (
                    <tr key={`note_${item.value}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-2.5 sm:px-3">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <span className="px-2 py-0.5 bg-emerald-100 text-[#16865B] text-[11px] font-bold rounded-md font-mono shrink-0">
                            ₹{item.value}
                          </span>
                          <span className="hidden xl:inline text-slate-600 font-medium truncate max-w-[110px]">{item.label}</span>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 sm:px-3">
                        {readOnly ? (
                          <div className="text-center font-mono font-bold text-slate-900">
                            {count}
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1 sm:gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease ₹${item.value} notes`}
                              onClick={() => handleIncrement('NOTE', item.value, -1)}
                              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg text-sm font-bold transition-colors"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              value={count === 0 ? '' : count}
                              onChange={(e) => handleCountChange('NOTE', item.value, e.target.value)}
                              placeholder="0"
                              className="w-14 sm:w-16 min-h-[40px] sm:min-h-[34px] px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-center text-sm sm:text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#16865B]/30"
                            />
                            <button
                              type="button"
                              aria-label={`Increase ₹${item.value} notes`}
                              onClick={() => handleIncrement('NOTE', item.value, 1)}
                              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg text-sm font-bold transition-colors"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        ₹{total.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. CURRENCY COINS TABLE */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
          <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-700" />
              <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Coins
              </h4>
            </div>
            <span className="text-xs font-mono font-bold text-amber-800">
              ₹
              {denominationItems
                .filter((d) => d.type === 'COIN')
                .reduce((s, i) => s + i.total, 0)
                .toLocaleString('en-IN')}
            </span>
          </div>

          <div className="overflow-x-auto scroll-touch">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-2.5 sm:px-3">Denom</th>
                  <th className="py-2.5 px-2 sm:px-3 text-center">Count</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {coins.map((item) => {
                  const count = counts[`COIN_${item.value}`] || 0;
                  const total = count * item.value;
                  return (
                    <tr key={`coin_${item.value}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-2.5 sm:px-3">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <span className="px-2 py-0.5 bg-amber-100 text-[#C18428] text-[11px] font-bold rounded-md font-mono shrink-0">
                            ₹{item.value}
                          </span>
                          <span className="hidden xl:inline text-slate-600 font-medium truncate max-w-[110px]">{item.label}</span>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 sm:px-3">
                        {readOnly ? (
                          <div className="text-center font-mono font-bold text-slate-900">
                            {count}
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1 sm:gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease ₹${item.value} coins`}
                              onClick={() => handleIncrement('COIN', item.value, -1)}
                              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg text-sm font-bold transition-colors"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              value={count === 0 ? '' : count}
                              onChange={(e) => handleCountChange('COIN', item.value, e.target.value)}
                              placeholder="0"
                              className="w-14 sm:w-16 min-h-[40px] sm:min-h-[34px] px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-center text-sm sm:text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C18428]/30"
                            />
                            <button
                              type="button"
                              aria-label={`Increase ₹${item.value} coins`}
                              onClick={() => handleIncrement('COIN', item.value, 1)}
                              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg text-sm font-bold transition-colors"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        ₹{total.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* TOTAL PHYSICAL CASH BAR */}
      <div className="p-4 bg-[#193653] text-white rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-slate-300 block">
            Total Cash Counted (Notes + Coins)
          </span>
          <div className="text-2xl font-black font-mono text-emerald-300 mt-0.5">
            ₹{actualPhysicalCash.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="text-[11px] font-semibold text-slate-300 block">
              Difference
            </span>
            <span
              className={`text-lg font-bold font-mono ${
                Math.abs(varianceAmount) < 1.0
                  ? 'text-emerald-300'
                  : varianceAmount > 0
                  ? 'text-sky-300'
                  : 'text-rose-300'
              }`}
            >
              {varianceAmount > 0 ? `+₹${varianceAmount.toFixed(2)}` : `₹${varianceAmount.toFixed(2)}`}
            </span>
          </div>
          <span
            className={`px-3 py-1 rounded-lg text-xs font-bold ${
              Math.abs(varianceAmount) < 1.0
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : varianceAmount > 0
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
            }`}
          >
            {varianceStatus === 'BALANCED'
              ? 'Exact Match'
              : varianceStatus === 'SURPLUS'
              ? 'Extra Cash'
              : 'Cash Less'}
          </span>
        </div>
      </div>

      {/* WORKER REMARKS (REQUIRED IF DIFFERENCE != 0) */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Cash Note / Reason{' '}
          {Math.abs(varianceAmount) >= 1.0 && (
            <span className="text-[#DC4545] font-bold">* (Write why cash is less or extra)</span>
          )}
        </label>
        {readOnly ? (
          <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
            {workerRemarks || 'No note written.'}
          </p>
        ) : (
          <textarea
            rows={2}
            value={workerRemarks}
            onChange={(e) => {
              setWorkerRemarks(e.target.value);
              notifyParent(counts, openingFloat, cashRefunds, cashDrops, e.target.value);
            }}
            placeholder={
              Math.abs(varianceAmount) >= 1.0
                ? 'Write simple reason why cash is less or extra (e.g. coin change problem)...'
                : 'Optional note...'
            }
            className={`w-full px-3 py-2.5 bg-white border rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 ${
              Math.abs(varianceAmount) >= 1.0 && (!workerRemarks || workerRemarks.trim().length === 0)
                ? 'border-rose-400 focus:ring-rose-500/30 bg-rose-50/20'
                : 'border-slate-300 focus:ring-[#315B80]/30'
            }`}
          />
        )}
      </div>
      </div>

      {/* AUDIT DETAILS & MANAGER VERIFICATION CONTROLS */}
      {initialReconciliation && initialReconciliation.enteredAt && !Number.isNaN(new Date(initialReconciliation.enteredAt).getTime()) && (
        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 text-[#243447]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <span className="text-slate-400">Entered By:</span>{' '}
              <span className="font-semibold text-slate-800">
                {initialReconciliation.enteredBy?.fullName || 'Worker'}
              </span>{' '}
              • <span className="text-slate-400">Time:</span>{' '}
              <span className="font-semibold">
                {new Date(initialReconciliation.enteredAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata'
                })}
              </span>
            </div>

            {initialReconciliation.verifiedBy && initialReconciliation.verifiedAt && (
              <div>
                <span className="text-slate-400">Checked By:</span>{' '}
                <span className="font-semibold text-slate-800">
                  {initialReconciliation.verifiedBy.fullName}
                </span>{' '}
                • <span className="text-slate-400">Time:</span>{' '}
                <span className="font-semibold">
                  {new Date(initialReconciliation.verifiedAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata'
                  })}
                </span>
              </div>
            )}
          </div>

          {initialReconciliation.managerRemarks && (
            <div className="text-xs bg-white p-3 rounded-xl border border-slate-200 text-slate-700">
              <span className="font-bold text-slate-800">Supervisor Remarks:</span>{' '}
              <span>{initialReconciliation.managerRemarks}</span>
            </div>
          )}

          {/* MANAGER VERIFICATION BUTTONS (IF PENDING AND USER IS MANAGER/OWNER) */}
          {readOnly &&
            isManagerOrOwner &&
            initialReconciliation.status === 'PENDING_VERIFICATION' && (
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Manager Verification Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={managerRemarks}
                    onChange={(e) => setManagerRemarks(e.target.value)}
                    placeholder="e.g. Physical count verified in cash safe, Rs. 100 shortage recovered from attendant."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleManagerVerification('REJECTED')}
                    disabled={verifying}
                    className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] bg-[#DC4545] hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    <span>Reject Cash Reconciliation</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleManagerVerification('VERIFIED')}
                    disabled={verifying}
                    className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] bg-[#16865B] hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify & Approve Cash Count</span>
                  </button>
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  );
};

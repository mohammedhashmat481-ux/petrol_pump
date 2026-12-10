import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Fuel,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Plus,
  Send,
  IndianRupee,
  CreditCard,
  Receipt,
  AlertTriangle,
  History,
  Lock,
  ArrowRight,
  UserCheck,
  ShieldAlert,
  Wrench,
  SlidersHorizontal
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import {
  WorkerShiftContext,
  ShiftPaymentTransaction,
  PaymentMode,
  CreditCustomer,
  CreditVehicle,
  ShiftHandoverLog,
  DenominationCountItem,
  ShiftCashReconciliation
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';
import { CashDenominationTable } from '../../components/sales/CashDenominationTable.js';

export const DailySalesPage: React.FC = () => {
  const [context, setContext] = useState<WorkerShiftContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Meter inputs state: nozzleId -> { closing: string, testing: string, rollover: boolean }
  const [meterInputs, setMeterInputs] = useState<Record<string, { closing: string; testing: string; rollover: boolean }>>({});
  const [openingInputs, setOpeningInputs] = useState<Record<string, string>>({});

  // Cash In Hand & Denomination Input
  const [actualCashInHand, setActualCashInHand] = useState<string>('0');
  const [workerRemarks, setWorkerRemarks] = useState<string>('');
  const [denominationItems, setDenominationItems] = useState<DenominationCountItem[]>([]);
  const [cashRecon, setCashRecon] = useState<ShiftCashReconciliation | null>(null);
  const [openingFloat, setOpeningFloat] = useState<number>(0);
  const [cashRefunds, setCashRefunds] = useState<number>(0);
  const [cashDrops, setCashDrops] = useState<number>(0);

  // Modals
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditCustomers, setCreditCustomers] = useState<CreditCustomer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [creditNozzleId, setCreditNozzleId] = useState('');
  const [creditLiters, setCreditLiters] = useState('');
  const [creditBillNumber, setCreditBillNumber] = useState('');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expCategory, setExpCategory] = useState('TEA_SNACKS');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  // Shift Handover State
  const [mismatchReasons, setMismatchReasons] = useState<Record<string, string>>({});
  const [meterResets, setMeterResets] = useState<Record<string, boolean>>({});
  const [resetReasons, setResetReasons] = useState<Record<string, string>>({});
  const [managerOverrideModalOpen, setManagerOverrideModalOpen] = useState(false);
  const [overrideNozzleId, setOverrideNozzleId] = useState('');
  const [overrideMeter, setOverrideMeter] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideIsReset, setOverrideIsReset] = useState(false);
  const [handoverHistoryModalOpen, setHandoverHistoryModalOpen] = useState(false);
  const [handoverLogs, setHandoverLogs] = useState<ShiftHandoverLog[]>([]);
  const [loadingHandoverLogs, setLoadingHandoverLogs] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const fetchWorkerContext = useCallback(async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<WorkerShiftContext>('/shifts/worker-context', { force, signal });
      if (signal?.aborted) return;
      setContext(data);

      // Initialize meter inputs
      const initialMeters: Record<string, { closing: string; testing: string; rollover: boolean }> = {};
      const initialOpenings: Record<string, string> = {};

      data.assignedNozzles.forEach((n) => {
        initialMeters[n.nozzleId] = {
          closing: n.currentClosingMeter > 0 ? n.currentClosingMeter.toString() : n.suggestedOpeningMeter.toString(),
          testing: n.testingLiters ? n.testingLiters.toString() : '0',
          rollover: false
        };
        initialOpenings[n.nozzleId] = n.suggestedOpeningMeter.toString();
      });

      setMeterInputs(initialMeters);
      setOpeningInputs(initialOpenings);

      // Load cash reconciliation if available
      if (data.shiftSession?.id) {
        try {
          const recon = await api.get<ShiftCashReconciliation>(
            `/shifts/${data.shiftSession.id}/cash-reconciliation`,
            { force, signal }
          );
          if (!signal?.aborted && recon) {
            setCashRecon(recon);
            setActualCashInHand(String(recon.actualPhysicalCash || 0));
            setWorkerRemarks(recon.workerRemarks || '');
            setOpeningFloat(Number(recon.openingFloat || 0));
            setCashRefunds(Number(recon.cashRefunds || 0));
            setCashDrops(Number(recon.cashDrops || 0));
            if (recon.denominations && Array.isArray(recon.denominations)) {
              setDenominationItems(recon.denominations);
            }
          }
        } catch (reconErr) {
          if (isAbortError(reconErr)) throw reconErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load worker shift session.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  const fetchHandoverLogs = useCallback(async () => {
    setLoadingHandoverLogs(true);
    try {
      const data = await api.get<ShiftHandoverLog[]>('/shifts/handover/logs');
      setHandoverLogs(data);
      setHandoverHistoryModalOpen(true);
    } catch (err: any) {
      alert(err.message || 'Failed to load shift handover history');
    } finally {
      setLoadingHandoverLogs(false);
    }
  }, []);

  const fetchCreditCustomers = useCallback(async () => {
    try {
      const data = await api.get<CreditCustomer[]>('/credit/customers');
      setCreditCustomers(data);
      if (data.length > 0) {
        setSelectedCustomerId((prev) => prev || data[0].id);
        if (data[0].vehicles && data[0].vehicles.length > 0) {
          setSelectedVehicleId((prev) => prev || data[0].vehicles![0].id);
        }
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkerContext(false, controller.signal);
    return () => {
      controller.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [fetchWorkerContext]);

  const showToast = useCallback((msg: string) => {
    setSuccessToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSuccessToast(null), 4000);
  }, []);

  const handleDenominationChange = useCallback(
    (data: {
      denominations: DenominationCountItem[];
      actualPhysicalCash: number;
      openingFloat: number;
      cashRefunds: number;
      cashDrops: number;
      workerRemarks: string;
    }) => {
      setActualCashInHand(data.actualPhysicalCash.toString());
      setDenominationItems(data.denominations);
      setOpeningFloat(data.openingFloat);
      setCashRefunds(data.cashRefunds);
      setCashDrops(data.cashDrops);
      setWorkerRemarks(data.workerRemarks);
    },
    []
  );

  // 1. Confirm Opening Readings with Automatic Handover Rules
  const handleConfirmOpenings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context) return;
    setSubmitting(true);
    try {
      const payload = {
        shiftSessionId: context.shiftSession.id,
        openingReadings: context.assignedNozzles.map((n) => {
          const raw = openingInputs[n.nozzleId] || n.suggestedOpeningMeter.toString();
          const val = parseFloat(raw);
          const diff = Math.round((val - n.suggestedOpeningMeter) * 1000) / 1000;
          const isMismatch = Math.abs(diff) > 0.001 && !meterResets[n.nozzleId];
          return {
            nozzleId: n.nozzleId,
            openingMeter: val,
            isMismatch,
            mismatchReason: isMismatch ? (mismatchReasons[n.nozzleId] || 'Reading discrepancy recorded at shift handover') : undefined,
            isMeterReset: Boolean(meterResets[n.nozzleId]),
            resetReason: meterResets[n.nozzleId] ? resetReasons[n.nozzleId] : undefined
          };
        })
      };

      await api.post('/shifts/open-confirm', payload);
      showToast('Opening meter readings confirmed and handover logged. Shift is now ACTIVE.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to confirm opening meters');
    } finally {
      setSubmitting(false);
    }
  };

  // 1B. Manager Override Exception Submission
  const handleManagerOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context || !overrideNozzleId || !overrideReason || !overrideMeter) return;
    setSubmitting(true);
    try {
      await api.post('/shifts/handover/manager-override', {
        shiftSessionId: context.shiftSession.id,
        nozzleId: overrideNozzleId,
        approvedOpeningMeter: parseFloat(overrideMeter),
        reason: overrideReason,
        isMeterReset: overrideIsReset
      });
      setManagerOverrideModalOpen(false);
      setOverrideReason('');
      showToast('Manager handover exception approved and recorded.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to approve manager override');
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Save Closing Readings
  const handleSaveReadings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context) return;
    setSubmitting(true);
    try {
      const payload = {
        readings: context.assignedNozzles.map((n) => {
          const m = meterInputs[n.nozzleId];
          return {
            nozzleId: n.nozzleId,
            closingMeter: parseFloat(m.closing || '0'),
            testingLiters: parseFloat(m.testing || '0'),
            isRolloverApproved: m.rollover,
            revisionReason: 'Worker shift meter update'
          };
        })
      };

      await api.post(`/shifts/${context.shiftSession.id}/readings`, payload);
      showToast('Nozzle meter readings saved and sales recalculated.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to save readings');
    } finally {
      setSubmitting(false);
    }
  };

  // 3. Add Payment Transaction
  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context || !payAmount) return;
    setSubmitting(true);
    try {
      await api.post(`/shifts/${context.shiftSession.id}/payments`, {
        paymentMode: payMode,
        amount: parseFloat(payAmount),
        referenceNumber: payRef || null,
        notes: payNotes || null
      });
      setPaymentModalOpen(false);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      showToast(`Payment of ₹${payAmount} via ${payMode} recorded.`);
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  // 4. Add Credit Sale
  const handleAddCreditSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context || !selectedCustomerId || !creditLiters || !creditBillNumber) return;
    setSubmitting(true);
    try {
      const nozzle = context.assignedNozzles.find((n) => n.nozzleId === creditNozzleId) || context.assignedNozzles[0];
      await api.post('/credit/sales', {
        shiftSessionId: context.shiftSession.id,
        customerId: selectedCustomerId,
        vehicleId: selectedVehicleId || null,
        nozzleId: nozzle.nozzleId,
        liters: parseFloat(creditLiters),
        billNumber: creditBillNumber
      });
      setCreditModalOpen(false);
      setCreditLiters('');
      setCreditBillNumber('');
      showToast('Credit fuel sale recorded and added to customer ledger.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to record credit sale');
    } finally {
      setSubmitting(false);
    }
  };

  // 5. Add Expense
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context || !expAmount || !expDesc) return;
    setSubmitting(true);
    try {
      await api.post('/expenses', {
        shiftSessionId: context.shiftSession.id,
        category: expCategory,
        amount: parseFloat(expAmount),
        description: expDesc
      });
      setExpenseModalOpen(false);
      setExpAmount('');
      setExpDesc('');
      showToast('Forecourt expense recorded.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to record expense');
    } finally {
      setSubmitting(false);
    }
  };

  // 6. Final Shift Submit with Cash Denomination Breakdown
  const handleSubmitShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context) return;

    const actualCash = parseFloat(actualCashInHand || '0');
    const diff = Math.round((actualCash - cashExpected) * 100) / 100;
    if (Math.abs(diff) >= 1.0 && (!workerRemarks || workerRemarks.trim().length === 0)) {
      alert(
        `A cash difference exists: Physical Cash (₹${actualCash.toFixed(2)}) differs from Expected Cash (₹${cashExpected.toFixed(2)}) by ₹${Math.abs(diff).toFixed(2)}. Worker explanation remarks are required.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/shifts/${context.shiftSession.id}/submit`, {
        cashInHand: actualCash,
        openingFloat,
        cashRefunds,
        cashDrops,
        denominations: denominationItems,
        workerRemarks
      });
      showToast('Shift and physical cash denomination breakdown submitted successfully for Manager Verification.');
      fetchWorkerContext();
    } catch (err: any) {
      alert(err.message || 'Failed to submit shift');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !context) {
    return (
      <div className="space-y-4 max-w-6xl">
        <CardSkeleton count={4} />
      </div>
    );
  }

  if (error || !context) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Unable to Access Shift Console"
        description={error || 'No active shift session is available for your employee profile.'}
        actionText="Retry Loading"
        onAction={() => fetchWorkerContext(true)}
      />
    );
  }

  const session = context.shiftSession;
  const isScheduled = session.status === 'SCHEDULED';
  const isStarted = session.status === 'STARTED' || session.status === 'REJECTED';
  const isSubmitted = session.status === 'SUBMITTED' || session.status === 'UNDER_VERIFICATION';
  const isApproved = session.status === 'APPROVED';
  const isClosed = session.status === 'CLOSED';

  // Live calculations for summary
  const totalGrossFuelRevenue = context.assignedNozzles.reduce((sum, n) => {
    const input = meterInputs[n.nozzleId];
    if (!input) return sum + n.grossAmount;
    const cl = parseFloat(input.closing) || 0;
    const op = n.suggestedOpeningMeter;
    const test = parseFloat(input.testing) || 0;
    let diff = cl - op;
    if (cl < op && input.rollover) diff = 100000.0 - op + cl;
    const net = Math.max(0, diff - test);
    return sum + net * n.fuelPrice;
  }, 0);

  const payments = session.payments || [];
  const digitalTotal = payments
    .filter((p) => p.paymentMode !== 'CASH')
    .reduce((sum, p) => sum + Number(p.amount), 0);

  const creditTotal = (session.creditSales || []).reduce((sum, c) => sum + Number(c.totalAmount), 0);
  const expenseTotal = (session.expenses || [])
    .filter((e) => e.status === 'APPROVED')
    .reduce((sum, e) => sum + Number(e.amount), 0);

  const cashExpected = Math.max(0, totalGrossFuelRevenue - digitalTotal - creditTotal - expenseTotal);
  const actualCash = parseFloat(actualCashInHand) || 0;
  const variance = actualCash - cashExpected;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* SUCCESS TOAST */}
      {successToast && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-emerald-600 text-white rounded-xl shadow-lg text-xs font-medium flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* REJECTION WARNING BANNER */}
      {session.status === 'REJECTED' && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900">
              Shift Returned by Manager for Correction
            </h4>
            <p className="text-xs mt-1 text-rose-700">
              Remarks: <span className="font-semibold">{session.rejectionReason}</span>
            </p>
            <p className="text-[11px] text-rose-500 mt-1">
              Please correct the nozzle meter readings, payment collections, or cash drop counts below and re-submit.
            </p>
          </div>
        </div>
      )}

      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-800">Daily Sales & Meter</h1>
            <Badge
              variant={
                isClosed
                  ? 'neutral'
                  : isApproved
                  ? 'success'
                  : isSubmitted
                  ? 'info'
                  : session.status === 'REJECTED'
                  ? 'danger'
                  : 'warning'
              }
            >
              {isScheduled
                ? 'Not Started'
                : isSubmitted
                ? 'Sent to Manager'
                : isApproved
                ? 'Approved'
                : isClosed
                ? 'Closed'
                : session.status === 'REJECTED'
                ? 'Needs Fix'
                : 'Shift Open'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Worker: <span className="font-semibold text-slate-700">{context.employee.fullName}</span> • Shift:{' '}
            <span className="font-semibold text-slate-700">{session.shiftMaster?.name}</span> • Attendance:{' '}
            <span className="font-semibold text-emerald-600">
              {context.attendanceStatus === 'PRESENT' ? 'Checked In' : 'Marked on Start'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <button
            onClick={fetchHandoverLogs}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
          >
            <History className="w-4 h-4 text-slate-400" />
            <span>Past Shift Logs</span>
          </button>
          <button
            onClick={() => fetchWorkerContext(true)}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* STAGE A: OPENING CONFIRMATION SCREEN (IF SCHEDULED) */}
      {/* ---------------------------------------------------- */}
      {isScheduled ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-800">
                  Step 1: Automatic Shift Handover & Opening Meters
                </h2>
                <Badge variant="info">Automatic Handover</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Previous approved shift closing readings have been transferred to your nozzles. Verify counters before opening lines.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchHandoverLogs}
              className="flex items-center gap-1.5 text-xs text-sky-600 hover:text-sky-700 font-semibold self-start"
            >
              <History className="w-3.5 h-3.5" />
              <span>View Past Handovers</span>
            </button>
          </div>

          <form onSubmit={handleConfirmOpenings} className="space-y-6">
            <div className="grid grid-cols-1 gap-6">
              {context.assignedNozzles.map((nozzle) => {
                const currentVal = parseFloat(openingInputs[nozzle.nozzleId] || nozzle.suggestedOpeningMeter.toString());
                const diff = Math.round((currentVal - nozzle.suggestedOpeningMeter) * 1000) / 1000;
                const isMismatch = Math.abs(diff) > 0.001 && !meterResets[nozzle.nozzleId];
                const isPending = Boolean(nozzle.handover?.isPreviousShiftPendingApproval);

                return (
                  <div
                    key={nozzle.nozzleId}
                    className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4 hover:border-slate-300 transition-colors"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between border-b border-slate-200/60 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                            {nozzle.machineNumber}
                          </span>
                          <span className="text-slate-300">•</span>
                          <h3 className="text-sm font-bold text-slate-900">{nozzle.nozzleNumber}</h3>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs font-semibold text-slate-700">{nozzle.fuelName}</span>
                          <span className="text-xs text-slate-400">(@ ₹{nozzle.fuelPrice.toFixed(2)}/L)</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-[11px] text-slate-500">Tank: {nozzle.tankIdentifier}</span>
                        </div>
                      </div>
                      <Badge variant="info">{nozzle.fuelCode}</Badge>
                    </div>

                    {/* Pending Approval Warning */}
                    {isPending && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start justify-between gap-3 text-amber-900">
                        <div className="flex items-start gap-2.5">
                          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-bold text-amber-900">
                              Previous Shift Pending Manager Approval
                            </p>
                            <p className="text-[11px] text-amber-700 mt-0.5">
                              Previous shift ({nozzle.handover?.pendingShiftName || 'Previous Shift'}) submitted by{' '}
                              <span className="font-semibold">{nozzle.handover?.pendingWorkerName || 'Attendant'}</span> is awaiting verification. Automatic handover is held.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideNozzleId(nozzle.nozzleId);
                            setOverrideMeter(nozzle.suggestedOpeningMeter.toString());
                            setManagerOverrideModalOpen(true);
                          }}
                          className="px-2.5 py-1 text-[11px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg shrink-0 shadow-xs"
                        >
                          Manager Override
                        </button>
                      </div>
                    )}

                    {/* HANDOVER TRANSFER DISPLAY CARD */}
                    <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                        {/* Outgoing Worker / Shift */}
                        <div className="space-y-1.5 pr-0 md:pr-4">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                            <span>Outgoing Employee</span>
                          </div>
                          <div className="text-sm font-bold text-slate-800">
                            {nozzle.handover?.previousWorkerName || 'Initial Setup / Commissioning'}
                          </div>
                          <div className="text-xs text-slate-500">
                            Shift:{' '}
                            <span className="font-medium text-slate-700">
                              {nozzle.handover?.previousShiftName || 'Initial Setup'}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 pt-1">
                            <span className="text-xs text-slate-400">Previous Closing:</span>
                            <span className="text-base font-mono font-black text-slate-900">
                              {nozzle.handover?.previousClosingReading !== undefined
                                ? nozzle.handover.previousClosingReading.toFixed(3)
                                : nozzle.suggestedOpeningMeter.toFixed(3)}
                            </span>
                            <span className="text-[11px] text-slate-400">Liters</span>
                          </div>
                        </div>

                        {/* Incoming Worker / Shift */}
                        <div className="space-y-1.5 pt-3 md:pt-0 md:pl-4">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 uppercase tracking-wider">
                            <ArrowRight className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Incoming Employee (Current)</span>
                          </div>
                          <div className="text-sm font-bold text-slate-800">
                            {nozzle.handover?.currentWorkerName || context.employee.fullName}
                          </div>
                          <div className="text-xs text-slate-500">
                            Shift:{' '}
                            <span className="font-medium text-slate-700">
                              {nozzle.handover?.currentShiftName || session.shiftMaster?.name}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 pt-1">
                            <span className="text-xs text-slate-400">Suggested Opening:</span>
                            <span className="text-base font-mono font-black text-emerald-600">
                              {nozzle.handover?.suggestedOpeningReading !== undefined
                                ? nozzle.handover.suggestedOpeningReading.toFixed(3)
                                : nozzle.suggestedOpeningMeter.toFixed(3)}
                            </span>
                            <span className="text-[11px] text-emerald-600 font-semibold">Liters</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Numeric Input & Mismatch Controls */}
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold text-slate-800">
                          Confirmed Opening Totalizer Reading (Liters) *
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setOpeningInputs({
                              ...openingInputs,
                              [nozzle.nozzleId]: nozzle.suggestedOpeningMeter.toString()
                            });
                            setMismatchReasons({
                              ...mismatchReasons,
                              [nozzle.nozzleId]: ''
                            });
                          }}
                          className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 hover:underline"
                        >
                          Reset to Suggested ({nozzle.suggestedOpeningMeter.toFixed(3)})
                        </button>
                      </div>

                      <div className="relative">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          required
                          value={openingInputs[nozzle.nozzleId] || ''}
                          onChange={(e) =>
                            setOpeningInputs({
                              ...openingInputs,
                              [nozzle.nozzleId]: e.target.value
                            })
                          }
                          className={`w-full text-xl font-mono font-black rounded-xl px-4 py-3 border focus:outline-none focus:ring-2 shadow-inner transition-colors ${
                            isMismatch
                              ? 'bg-amber-50/50 border-amber-300 text-amber-900 focus:ring-amber-500/20 focus:border-amber-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:ring-sky-500/20 focus:border-sky-600'
                          }`}
                        />
                      </div>

                      {/* Mismatch Warning & Explanation Field */}
                      {isMismatch && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-amber-900">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                              Meter Mismatch Detected: Reading differs by{' '}
                              <span className="font-mono">{diff > 0 ? `+${diff.toFixed(3)}` : diff.toFixed(3)} L</span>{' '}
                              from previous approved closing.
                            </span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                              Explanation Reason for Discrepancy *
                            </label>
                            <input
                              type="text"
                              required
                              value={mismatchReasons[nozzle.nozzleId] || ''}
                              onChange={(e) =>
                                setMismatchReasons({
                                  ...mismatchReasons,
                                  [nozzle.nozzleId]: e.target.value
                                })
                              }
                              placeholder="e.g. Forecourt calibration testing, customer vehicle fuel adjustment, physical counter variation"
                              className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                        </div>
                      )}

                      {/* Authorized Meter Reset Toggle */}
                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 hover:text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(meterResets[nozzle.nozzleId])}
                            onChange={(e) =>
                              setMeterResets({
                                ...meterResets,
                                [nozzle.nozzleId]: e.target.checked
                              })
                            }
                            className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                          />
                          <span className="font-medium">
                            Authorized Meter Reset (Dispenser / Pulser Replacement)
                          </span>
                        </label>
                      </div>

                      {meterResets[nozzle.nozzleId] && (
                        <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl space-y-2 text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-purple-900">
                            <Wrench className="w-4 h-4 text-purple-600" />
                            <span>Totalizer Pulser Unit Replacement / Hardware Reset</span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-purple-800 mb-1">
                              Reset Reason / Service Slip ID *
                            </label>
                            <input
                              type="text"
                              required
                              value={resetReasons[nozzle.nozzleId] || ''}
                              onChange={(e) =>
                                setResetReasons({
                                  ...resetReasons,
                                  [nozzle.nozzleId]: e.target.value
                                })
                              }
                              placeholder="e.g. Gilbarco OEM service technician replaced totalizer board"
                              className="w-full px-3 py-2 bg-white border border-purple-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-500">
                Confirming will start the shift timer, record immutable shift handover logs, and register your attendance.
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-600/20 flex items-center gap-2 transition-all disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm All Readings & Start Shift</span>
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ---------------------------------------------------- */
        /* STAGE B: ACTIVE SHIFT FORECOURT WORKING CONSOLE     */
        /* ---------------------------------------------------- */
        <div className="space-y-6">
          {/* NOZZLE READINGS FORM */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-800">
                  Pump Meter Readings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Type the closing meter number shown on each pump machine
                </p>
              </div>

              {isStarted && (
                <button
                  type="button"
                  onClick={handleSaveReadings}
                  disabled={submitting}
                  className="px-4 py-2 min-h-[42px] bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  Save Meter
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
              {context.assignedNozzles.map((nozzle) => {
                const input = meterInputs[nozzle.nozzleId] || {
                  closing: nozzle.currentClosingMeter.toString(),
                  testing: nozzle.testingLiters.toString(),
                  rollover: false
                };

                const opening = nozzle.suggestedOpeningMeter;
                const closing = parseFloat(input.closing) || 0;
                const testing = parseFloat(input.testing) || 0;

                let diff = closing - opening;
                if (closing < opening && input.rollover) {
                  diff = 100000.0 - opening + closing;
                }
                const netLitres = Math.max(0, diff - testing);
                const salesAmt = Math.round(netLitres * nozzle.fuelPrice * 100) / 100;
                const isInvalid = closing > 0 && closing < opening && !input.rollover;

                return (
                  <div
                    key={nozzle.nozzleId}
                    className={`p-5 rounded-2xl border transition-all ${
                      isInvalid
                        ? 'border-rose-300 bg-rose-50/30'
                        : 'border-slate-200 bg-white hover:border-sky-200'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {nozzle.machineNumber}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            Tank: {nozzle.tankIdentifier}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-800">{nozzle.nozzleNumber}</h3>
                        <span className="text-xs text-slate-500">
                          {nozzle.fuelName} @ ₹{nozzle.fuelPrice.toFixed(2)}/L
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] uppercase text-slate-400 font-semibold block">
                          Start Meter
                        </span>
                        <span className="text-sm font-mono font-bold text-slate-700">
                          {opening.toFixed(3)} L
                        </span>
                      </div>
                    </div>

                    {/* Inputs */}
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          End Meter (Litres) *
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          disabled={!isStarted}
                          value={input.closing}
                          onChange={(e) =>
                            setMeterInputs({
                              ...meterInputs,
                              [nozzle.nozzleId]: { ...input, closing: e.target.value }
                            })
                          }
                          className="w-full min-h-[46px] text-base font-mono font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653] focus:bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Test Fuel (Litres)
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          disabled={!isStarted}
                          value={input.testing}
                          onChange={(e) =>
                            setMeterInputs({
                              ...meterInputs,
                              [nozzle.nozzleId]: { ...input, testing: e.target.value }
                            })
                          }
                          className="w-full min-h-[46px] text-base font-mono font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653] focus:bg-white"
                        />
                      </div>
                    </div>

                    {/* Rollover Toggle */}
                    {isStarted && (
                      <div className="mt-2.5 flex items-center justify-between text-[11px]">
                        <label className="flex items-center gap-1.5 cursor-pointer text-slate-500">
                          <input
                            type="checkbox"
                            checked={input.rollover}
                            onChange={(e) =>
                              setMeterInputs({
                                ...meterInputs,
                                [nozzle.nozzleId]: { ...input, rollover: e.target.checked }
                              })
                            }
                            className="w-3.5 h-3.5 rounded text-sky-600"
                          />
                          <span>Meter crossed 99999 → 00000 (Reset to 0)</span>
                        </label>
                      </div>
                    )}

                    {/* Live Output Metrics */}
                    <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[10px] text-slate-400 block font-medium">Litres Run</span>
                        <span className="font-mono font-bold text-xs text-slate-800">
                          {diff.toFixed(3)} L
                        </span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[10px] text-slate-400 block font-medium">Sold Litres</span>
                        <span className="font-mono font-bold text-xs text-emerald-700">
                          {netLitres.toFixed(3)} L
                        </span>
                      </div>
                      <div className="bg-sky-50/70 p-2 rounded-lg">
                        <span className="text-[10px] text-sky-600 block font-medium">Total Money</span>
                        <span className="font-mono font-bold text-xs text-sky-900">
                          ₹{salesAmt.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* TWO COLUMN ROW: PAYMENTS & CREDIT SALES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* PAYMENT COLLECTIONS */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-sky-600" />
                    <h3 className="text-sm font-bold text-slate-800">UPI, Card & Cash Given</h3>
                  </div>

                  {isStarted && (
                    <button
                      type="button"
                      onClick={() => setPaymentModalOpen(true)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-sky-600 bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Payment</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 mt-3 max-h-56 overflow-y-auto">
                  {payments.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No UPI or Card added yet. Click "+ Add Payment" above.
                    </div>
                  ) : (
                    payments.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{p.paymentMode.replace('_', ' ')}</span>
                          {p.referenceNumber && (
                            <span className="text-slate-400 text-[11px] ml-2 font-mono">
                              Slip: {p.referenceNumber}
                            </span>
                          )}
                          {p.notes && <p className="text-[10px] text-slate-500 mt-0.5">{p.notes}</p>}
                        </div>
                        <span className="font-mono font-bold text-slate-900 text-sm">
                          ₹{Number(p.amount).toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Total UPI & Cards:</span>
                <span className="font-mono font-bold text-sky-800 text-sm">
                  ₹{digitalTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* B2B CREDIT (UDHAAR) SALES */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-amber-600" />
                    <h3 className="text-sm font-bold text-slate-800">Credit Sales (Udhaar)</h3>
                  </div>

                  {isStarted && (
                    <button
                      type="button"
                      onClick={() => {
                        if (creditCustomers.length === 0) fetchCreditCustomers();
                        setCreditModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Credit</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 mt-3 max-h-56 overflow-y-auto">
                  {(session.creditSales || []).length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No credit (Udhaar) sales added in this shift.
                    </div>
                  ) : (
                    session.creditSales?.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 bg-amber-50/40 rounded-xl border border-amber-100 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{c.customer?.companyName}</span>
                          <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5 font-mono">
                            <span>Vehicle: {c.vehicle?.vehicleNumber || 'None'}</span>
                            <span>Bill: {c.billNumber}</span>
                            <span>{Number(c.liters).toFixed(3)}L</span>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-amber-900 text-sm">
                          ₹{Number(c.totalAmount).toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Total Credit (Udhaar):</span>
                <span className="font-mono font-bold text-amber-800 text-sm">
                  ₹{creditTotal.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* RECONCILIATION & SHIFT CLOSING PANEL */}
          <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-700 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <IndianRupee className="w-5 h-5 text-emerald-400" />
                  <span>Cash Counting & Close Shift</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Total fuel sale minus UPI/cards, credit and expenses = Cash you should have
                </p>
              </div>

              {isStarted && (
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(true)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Expense</span>
                </button>
              )}
            </div>

            {/* Reconciliation Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Total Fuel Sale
                </span>
                <div className="text-xl font-bold font-mono text-white mt-1">
                  ₹{totalGrossFuelRevenue.toFixed(2)}
                </div>
              </div>

              <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Minus UPI & Cards
                </span>
                <div className="text-xl font-bold font-mono text-sky-400 mt-1">
                  - ₹{digitalTotal.toFixed(2)}
                </div>
              </div>

              <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Minus Credit & Expense
                </span>
                <div className="text-xl font-bold font-mono text-amber-400 mt-1">
                  - ₹{(creditTotal + expenseTotal).toFixed(2)}
                </div>
              </div>

              <div className="bg-emerald-950/60 p-4 rounded-xl border border-emerald-500/30">
                <span className="text-[10px] text-emerald-300 uppercase font-semibold block">
                  Cash You Should Have
                </span>
                <div className="text-2xl font-black font-mono text-emerald-400 mt-1">
                  ₹{cashExpected.toFixed(2)}
                </div>
              </div>
            </div>

            {/* CASH DENOMINATION COUNTING & RECONCILIATION */}
            <div className="pt-6 border-t border-slate-700">
              <CashDenominationTable
                shiftSessionId={session.id}
                expectedCash={cashExpected}
                readOnly={!isStarted}
                initialReconciliation={cashRecon || session.cashReconciliation}
                userRole={context.employee.role}
                onChange={handleDenominationChange}
                onVerified={() => fetchWorkerContext(true)}
              />
            </div>

            {isStarted ? (
              <form onSubmit={handleSubmitShift} className="pt-4 border-t border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  All meter readings and counted cash notes/coins will be sent to your Manager.
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-3 bg-emerald-500 hover:bg-emerald-600 text-slate-900 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 self-end"
                >
                  <Send className="w-4 h-4" />
                  <span>Send Shift to Manager</span>
                </button>
              </form>
            ) : (
              <div className="pt-4 border-t border-slate-700 flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-400">Cash You Counted:</span>{' '}
                  <span className="font-mono font-bold text-white text-base ml-1">
                    ₹{Number(session.settlement?.cashCollected || cashRecon?.actualPhysicalCash || 0).toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Difference:</span>{' '}
                  <span
                    className={`font-mono font-bold text-base ml-1 ${
                      Number(session.settlement?.varianceAmount || cashRecon?.varianceAmount || 0) >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    ₹{Number(session.settlement?.varianceAmount || cashRecon?.varianceAmount || 0).toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MODALS: ADD PAYMENT, ADD CREDIT SALE, ADD EXPENSE   */}
      {/* ---------------------------------------------------- */}

      {/* PAYMENT MODAL */}
      <Modal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="Add UPI / Card Payment"
        subtitle="Enter PhonePe, GPay, Card, or Cash given to Manager"
      >
        <form onSubmit={handleAddPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Payment Type *
            </label>
            <select
              value={payMode}
              onChange={(e) => setPayMode(e.target.value as PaymentMode)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
            >
              <option value="UPI">UPI (PhonePe / GPay / Paytm)</option>
              <option value="DEBIT_CARD">Debit Card</option>
              <option value="CREDIT_CARD">Credit Card</option>
              <option value="FLEET_CARD">Fleet Card</option>
              <option value="CASH">Cash Given to Manager</option>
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
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="e.g. 1500"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-base font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Slip / UPI Number (Optional)
            </label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. Slip 4021"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#193653] hover:bg-[#315B80] rounded-lg shadow-sm"
            >
              {submitting ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CREDIT SALE MODAL */}
      <Modal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        title="Add Credit Sale (Udhaar)"
        subtitle="Give fuel on credit to a saved customer"
      >
        <form onSubmit={handleAddCreditSale} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Customer Name *
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                const cust = creditCustomers.find((c) => c.id === e.target.value);
                if (cust?.vehicles && cust.vehicles.length > 0) {
                  setSelectedVehicleId(cust.vehicles[0].id);
                }
              }}
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
            >
              {creditCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} (Due: ₹{Number(c.currentBalance).toFixed(0)} / Limit: ₹{Number(c.creditLimit).toFixed(0)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle Number
              </label>
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm font-mono"
              >
                <option value="">-- Any Vehicle --</option>
                {creditCustomers
                  .find((c) => c.id === selectedCustomerId)
                  ?.vehicles?.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicleNumber} {v.driverName ? `(${v.driverName})` : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pump Nozzle *
              </label>
              <select
                value={creditNozzleId}
                onChange={(e) => setCreditNozzleId(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-slate-800"
              >
                {context.assignedNozzles.map((n) => (
                  <option key={n.nozzleId} value={n.nozzleId}>
                    {n.nozzleNumber} ({n.fuelName} ₹{n.fuelPrice.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fuel Litres *
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.001"
                required
                value={creditLiters}
                onChange={(e) => setCreditLiters(e.target.value)}
                placeholder="e.g. 50"
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-base font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill / Slip Number *
              </label>
              <input
                type="text"
                required
                value={creditBillNumber}
                onChange={(e) => setCreditBillNumber(e.target.value)}
                placeholder="e.g. 1024"
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-base font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreditModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Saving...' : 'Save Credit'}
            </button>
          </div>
        </form>
      </Modal>

      {/* EXPENSE MODAL */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Add Shift Expense"
        subtitle="Money spent from cash drawer during shift"
      >
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              What was it for? *
            </label>
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm"
            >
              <option value="TEA_SNACKS">Tea & Snacks</option>
              <option value="GENERATOR_DIESEL">Generator Fuel</option>
              <option value="STATIONERY">Paper Rolls / Pen</option>
              <option value="MAINTENANCE">Cleaning & Small Repair</option>
              <option value="EMPLOYEE_EXPENSE">Staff Advance / Travel</option>
              <option value="OFFICE_EXPENSE">Office Expense</option>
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
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="e.g. 150"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-base font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Write Details *
            </label>
            <input
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="e.g. Tea for staff or paper roll"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm"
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

      {/* MANAGER HANDOVER OVERRIDE MODAL */}
      <Modal
        isOpen={managerOverrideModalOpen}
        onClose={() => setManagerOverrideModalOpen(false)}
        title="Authorize Shift Handover Exception"
        subtitle="Manager verification to override unapproved shifts or authorize meter discrepancies"
      >
        <form onSubmit={handleManagerOverrideSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Assigned Dispenser Nozzle *
            </label>
            <select
              value={overrideNozzleId}
              onChange={(e) => setOverrideNozzleId(e.target.value)}
              required
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">Select Nozzle</option>
              {context?.assignedNozzles.map((n) => (
                <option key={n.nozzleId} value={n.nozzleId}>
                  {n.machineNumber} - {n.nozzleNumber} ({n.fuelName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Authorized Opening Totalizer Reading (Liters) *
            </label>
            <input
              type="number"
              step="0.001"
              required
              value={overrideMeter}
              onChange={(e) => setOverrideMeter(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="overrideIsReset"
              checked={overrideIsReset}
              onChange={(e) => setOverrideIsReset(e.target.checked)}
              className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            <label htmlFor="overrideIsReset" className="text-xs font-medium text-slate-700 cursor-pointer">
              Authorized Mechanical / Dispenser Pulser Reset
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Manager Authorization Reason & Reference *
            </label>
            <textarea
              required
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="e.g. Physical counter verified in person. Previous morning shift verified manually by Supervisor."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setManagerOverrideModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Authorizing...' : 'Approve Override & Open Line'}
            </button>
          </div>
        </form>
      </Modal>

      {/* SHIFT HANDOVER HISTORY & AUDIT TRAIL MODAL */}
      <Modal
        isOpen={handoverHistoryModalOpen}
        onClose={() => setHandoverHistoryModalOpen(false)}
        title="Shift Handover Audit Trail"
        subtitle="Historical log of nozzle meter transfers between outgoing and incoming employees"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          {loadingHandoverLogs ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading handover logs...</div>
          ) : handoverLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No shift handover records logged yet.
            </div>
          ) : (
            <div className="space-y-3">
              {handoverLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-bold text-slate-800">
                        {log.nozzle?.dispenser?.machineNumber} - {log.nozzle?.nozzleNumber}
                      </span>
                      <span className="text-slate-400 text-[11px] ml-2">
                        {new Date(log.handoverTimestamp).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short'
                        })}
                      </span>
                    </div>
                    {log.isMeterReset ? (
                      <Badge variant="warning">Meter Reset</Badge>
                    ) : log.isMismatch ? (
                      <Badge variant="danger">Discrepancy</Badge>
                    ) : (
                      <Badge variant="success">Balanced</Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[11px] bg-white p-2.5 rounded-lg border border-slate-200/60">
                    <div>
                      <div className="text-slate-400 font-medium">Outgoing Worker:</div>
                      <div className="font-semibold text-slate-700">
                        {log.outgoingWorker?.fullName || 'Initial Commissioning'}
                      </div>
                      <div className="font-mono text-slate-900 mt-1">
                        Closing: {Number(log.previousClosingMeter).toFixed(3)} L
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 font-medium">Incoming Worker:</div>
                      <div className="font-semibold text-slate-700">
                        {log.incomingWorker?.fullName}
                      </div>
                      <div className="font-mono text-emerald-600 font-bold mt-1">
                        Opening: {Number(log.actualOpeningMeter).toFixed(3)} L
                      </div>
                    </div>
                  </div>

                  {log.isMismatch && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                      <span className="font-bold">Mismatch Diff:</span>{' '}
                      {Number(log.mismatchDiff) > 0 ? `+${Number(log.mismatchDiff).toFixed(3)}` : Number(log.mismatchDiff).toFixed(3)} L
                      {log.mismatchReason && <div>Reason: {log.mismatchReason}</div>}
                    </div>
                  )}

                  {log.isMeterReset && log.resetReason && (
                    <div className="text-[11px] text-purple-800 bg-purple-50 p-2 rounded border border-purple-200">
                      <span className="font-bold">Reset Reason:</span> {log.resetReason}
                    </div>
                  )}

                  {log.managerOverride && (
                    <div className="text-[10px] text-slate-500 italic">
                      Authorized by Manager: {log.managerOverride.fullName}
                      {log.overrideReason && ` (${log.overrideReason})`}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setHandoverHistoryModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import {
  Clock,
  CheckCircle,
  XCircle,
  Eye,
  RefreshCw,
  AlertCircle,
  IndianRupee,
  Lock,
  FileCheck,
  Gauge,
  ClipboardCheck
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { ShiftSession } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CashDenominationTable } from '../../components/sales/CashDenominationTable.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';
import { CardSkeleton, TableSkeleton } from '../../components/common/Skeleton.js';

const DailySalesPage = lazy(() =>
  import('../sales/DailySalesPage.js').then((m) => ({ default: m.DailySalesPage }))
);

function getShiftStatusLabel(status: string): string {
  switch (status) {
    case 'SCHEDULED':
      return 'Not Started';
    case 'STARTED':
      return 'Shift Open';
    case 'SUBMITTED':
      return 'Waiting Check';
    case 'UNDER_VERIFICATION':
      return 'Checking';
    case 'APPROVED':
      return 'Approved';
    case 'CLOSED':
      return 'Closed';
    case 'REJECTED':
      return 'Needs Fix';
    default:
      return status;
  }
}

export const ShiftSessionsPage: React.FC = () => {
  const [pageTab, setPageTab] = useState<'verify' | 'entry'>('verify');
  const [sessions, setSessions] = useState<ShiftSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail Modal State
  const [selectedSession, setSelectedSession] = useState<ShiftSession | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Reject Modal State
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const fetchSessions = useCallback(async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<ShiftSession[]>('/shifts/sessions', { force, signal });
      if (!signal?.aborted) setSessions(data);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load shift sessions.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchSessions(false, controller.signal);
    return () => controller.abort();
  }, [fetchSessions]);

  const openSessionDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await api.get<ShiftSession>(`/shifts/sessions/${id}`);
      setSelectedSession(detail);
    } catch (err: any) {
      alert(err.message || 'Failed to load session details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleVerify = async (id: string) => {
    setSubmitting(true);
    try {
      await api.post(`/shifts/${id}/verify`);
      openSessionDetail(id);
      fetchSessions(true);
    } catch (err: any) {
      alert(err.message || 'Verification action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    try {
      await api.post(`/shifts/${id}/approve`);
      openSessionDetail(id);
      fetchSessions(true);
    } catch (err: any) {
      alert(err.message || 'Approval action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || !rejectionReason) return;
    setSubmitting(true);
    try {
      await api.post(`/shifts/${selectedSession.id}/reject`, { rejectionReason });
      setRejectModalOpen(false);
      setRejectionReason('');
      openSessionDetail(selectedSession.id);
      fetchSessions(true);
    } catch (err: any) {
      alert(err.message || 'Rejection action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAndLock = async (id: string) => {
    if (!window.confirm('Lock and officially close this shift? This will update nozzle cumulative master meters and decrement underground fuel tank stock.')) {
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/shifts/${id}/close`);
      openSessionDetail(id);
      fetchSessions(true);
    } catch (err: any) {
      alert(err.message || 'Close action failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && sessions.length === 0) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={2} />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* HEADER + COMBINED TABS */}
      <div className="bg-white rounded-2xl border border-[#E3E8EF] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#243447]">Shifts & Sales</h1>
            <p className="text-xs text-[#718096] mt-0.5">
              Check worker shift cash & meters, or enter today’s pump meter readings
            </p>
          </div>

          {pageTab === 'verify' && (
            <button
              onClick={() => fetchSessions(true)}
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#718096] bg-white border border-[#E3E8EF] rounded-lg hover:bg-slate-50 shadow-xs self-start"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:inline-flex gap-2 pt-3 border-t border-[#E3E8EF]">
          <button
            type="button"
            onClick={() => setPageTab('verify')}
            className={`flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold transition-colors ${
              pageTab === 'verify'
                ? 'bg-[#193653] text-white shadow-xs'
                : 'bg-[#F5F7FA] text-[#718096] hover:text-[#243447]'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>Check Worker Shifts</span>
          </button>
          <button
            type="button"
            onClick={() => setPageTab('entry')}
            className={`flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold transition-colors ${
              pageTab === 'entry'
                ? 'bg-[#193653] text-white shadow-xs'
                : 'bg-[#F5F7FA] text-[#718096] hover:text-[#243447]'
            }`}
          >
            <Gauge className="w-4 h-4 shrink-0" />
            <span>Enter Shift Meter</span>
          </button>
        </div>
      </div>

      {pageTab === 'entry' ? (
        <Suspense fallback={<CardSkeleton count={2} />}>
          <DailySalesPage />
        </Suspense>
      ) : (
        <>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* SESSIONS TABLE */}
      {sessions.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No Shifts Found"
          description="Worker shifts will show here once started or sent for checking."
        />
      ) : (
        <ResponsiveTable
          data={sessions}
          keyExtractor={(s) => s.id}
          columns={[
            {
              key: 'date',
              header: 'Date',
              render: (s) => (
                <span className="font-mono text-xs text-[#718096]">
                  {new Date(s.shiftDate).toLocaleDateString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  })}
                </span>
              )
            },
            {
              key: 'shift',
              header: 'Shift',
              render: (s) => <span className="font-semibold text-[#243447]">{s.shiftMaster?.name}</span>
            },
            {
              key: 'operator',
              header: 'Worker',
              hideOnTablet: true,
              render: (s) => <span className="text-[#718096]">{s.openedBy?.fullName}</span>
            },
            {
              key: 'status',
              header: 'Status',
              render: (s) => (
                <Badge
                  variant={
                    s.status === 'CLOSED'
                      ? 'neutral'
                      : s.status === 'APPROVED'
                      ? 'success'
                      : s.status === 'SUBMITTED' || s.status === 'UNDER_VERIFICATION'
                      ? 'info'
                      : s.status === 'REJECTED'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {getShiftStatusLabel(s.status)}
                </Badge>
              )
            },
            {
              key: 'revenue',
              header: 'Total Sale',
              render: (s) => (
                <span className="font-mono font-bold text-[#243447]">
                  ₹{Number(s.settlement?.grossRevenue || 0).toFixed(2)}
                </span>
              )
            },
            {
              key: 'variance',
              header: 'Cash Diff',
              render: (s) =>
                s.settlement ? (
                  <span
                    className={`font-mono font-bold ${
                      Number(s.settlement.varianceAmount) >= 0 ? 'text-[#16865B]' : 'text-[#DC4545]'
                    }`}
                  >
                    {Number(s.settlement.varianceAmount) >= 0
                      ? `+₹${Number(s.settlement.varianceAmount).toFixed(2)}`
                      : `₹${Number(s.settlement.varianceAmount).toFixed(2)}`}
                  </span>
                ) : (
                  <span className="text-[#718096]">Waiting</span>
                )
            },
            {
              key: 'action',
              header: 'Action',
              align: 'right',
              render: (s) => (
                <button
                  type="button"
                  onClick={() => openSessionDetail(s.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-[#193653] bg-[#eef3f8] hover:bg-[#d5e1ed] rounded-lg border border-[#d5e1ed] inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Check Shift</span>
                </button>
              )
            }
          ]}
          renderMobileCard={(s) => (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#243447]">{s.shiftMaster?.name}</div>
                  <div className="text-xs font-mono text-[#718096]">
                    {new Date(s.shiftDate).toLocaleDateString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric'
                    })}{' '}
                    • {s.openedBy?.fullName}
                  </div>
                </div>
                <Badge
                  variant={
                    s.status === 'CLOSED'
                      ? 'neutral'
                      : s.status === 'APPROVED'
                      ? 'success'
                      : s.status === 'SUBMITTED' || s.status === 'UNDER_VERIFICATION'
                      ? 'info'
                      : s.status === 'REJECTED'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {getShiftStatusLabel(s.status)}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E3E8EF]">
                <div>
                  <span className="text-[#718096]">Sale: </span>
                  <strong className="font-mono text-[#243447]">
                    ₹{Number(s.settlement?.grossRevenue || 0).toFixed(2)}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => openSessionDetail(s.id)}
                  className="px-3 py-2 min-h-[40px] text-xs font-semibold text-[#193653] bg-[#eef3f8] hover:bg-[#d5e1ed] rounded-lg border border-[#d5e1ed] inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Check Shift</span>
                </button>
              </div>
            </div>
          )}
        />
      )}

      {/* DETAILED INSPECTION MODAL */}
      <Modal
        isOpen={!!selectedSession}
        onClose={() => setSelectedSession(null)}
        title={`Check Shift: ${selectedSession?.shiftMaster?.name}`}
        subtitle={`Date: ${selectedSession?.shiftDate ? new Date(selectedSession.shiftDate).toLocaleDateString('en-IN') : ''} • Worker: ${selectedSession?.openedBy?.fullName}`}
        maxWidth="2xl"
      >
        {selectedSession && (
          <div className="space-y-6">
            {/* Status & Lifecycle Timeline */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Shift Status
                </span>
                <span className="text-base font-extrabold text-slate-800">
                  {getShiftStatusLabel(selectedSession.status)}
                </span>
              </div>

              {/* Action Buttons for Manager */}
              <div className="flex flex-wrap items-center gap-2">
                {selectedSession.status === 'SUBMITTED' && (
                  <button
                    onClick={() => handleVerify(selectedSession.id)}
                    disabled={submitting}
                    className="px-3 py-2 min-h-[40px] bg-[#315B80] hover:bg-[#193653] text-white rounded-lg text-xs font-semibold"
                  >
                    Mark as Checking
                  </button>
                )}

                {(selectedSession.status === 'SUBMITTED' ||
                  selectedSession.status === 'UNDER_VERIFICATION') && (
                  <>
                    <button
                      onClick={() => setRejectModalOpen(true)}
                      disabled={submitting}
                      className="px-3 py-2 min-h-[40px] bg-rose-50 hover:bg-rose-100 text-[#DC4545] border border-rose-200 rounded-lg text-xs font-semibold"
                    >
                      Send Back for Fix
                    </button>
                    <button
                      onClick={() => handleApprove(selectedSession.id)}
                      disabled={submitting}
                      className="px-4 py-2 min-h-[40px] bg-[#16865B] hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                    >
                      Approve Shift
                    </button>
                  </>
                )}

                {selectedSession.status === 'APPROVED' && (
                  <button
                    onClick={() => handleCloseAndLock(selectedSession.id)}
                    disabled={submitting}
                    className="px-4 py-2 min-h-[40px] bg-[#193653] hover:bg-black text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Close & Lock Shift</span>
                  </button>
                )}

                {selectedSession.status === 'CLOSED' && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-slate-200/60 px-3 py-1.5 rounded-lg">
                    <FileCheck className="w-4 h-4 text-[#16865B]" />
                    <span>Closed & Saved</span>
                  </div>
                )}
              </div>
            </div>

            {/* Nozzle Meter Readings Inspection Table */}
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                Forecourt Totalizer Readings
              </h4>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Nozzle</th>
                      <th className="py-2.5 px-3">Opening</th>
                      <th className="py-2.5 px-3">Closing</th>
                      <th className="py-2.5 px-3">Testing</th>
                      <th className="py-2.5 px-3">Net Liters</th>
                      <th className="py-2.5 px-3">Rate</th>
                      <th className="py-2.5 px-3 text-right">Gross Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 font-mono">
                    {selectedSession.readings?.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-3 font-sans font-bold text-slate-800">
                          {r.nozzle?.nozzleNumber} ({r.nozzle?.fuelType?.code})
                        </td>
                        <td className="py-2.5 px-3">{Number(r.openingMeter).toFixed(3)}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {Number(r.closingMeter).toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">{Number(r.testingLiters).toFixed(3)}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">
                          {Number(r.netDispensedLiters).toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3">₹{Number(r.pricePerLiter).toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          ₹{Number(r.grossAmount).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reconciliation Snapshot */}
            {selectedSession.settlement && (
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  Financial Settlement Breakdown
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                    <span className="text-[10px] text-slate-400 block font-sans">Gross Fuel</span>
                    <span className="text-sm font-bold text-slate-900">
                      ₹{Number(selectedSession.settlement.totalFuelSalesAmount).toFixed(2)}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                    <span className="text-[10px] text-slate-400 block font-sans">Digital (UPI/Cards)</span>
                    <span className="text-sm font-bold text-sky-700">
                      ₹{(
                        Number(selectedSession.settlement.upiCollected) +
                        Number(selectedSession.settlement.debitCardCollected) +
                        Number(selectedSession.settlement.creditCardCollected)
                      ).toFixed(2)}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                    <span className="text-[10px] text-slate-400 block font-sans">Credit Indents</span>
                    <span className="text-sm font-bold text-amber-700">
                      ₹{Number(selectedSession.settlement.creditSalesAmount).toFixed(2)}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                    <span className="text-[10px] text-slate-400 block font-sans">Cash Expected</span>
                    <span className="text-sm font-bold text-emerald-700">
                      ₹{Number(selectedSession.settlement.cashExpected).toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 p-3 bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-between text-xs font-mono">
                  <div>
                    <span className="text-slate-500 font-sans">Actual Cash Handed Over:</span>
                    <span className="font-bold text-slate-900 text-sm ml-1.5">
                      ₹{Number(selectedSession.settlement.cashCollected).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-sans">Cash Variance:</span>
                    <span
                      className={`font-black text-sm ml-1.5 ${
                        Number(selectedSession.settlement.varianceAmount) >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      ₹{Number(selectedSession.settlement.varianceAmount).toFixed(2)} (
                      {selectedSession.settlement.varianceStatus})
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Physical Cash Denomination Breakdown & Manager Verification */}
            {(selectedSession.cashReconciliation || selectedSession.settlement) && (
              <div className="pt-2 border-t border-slate-200">
                <CashDenominationTable
                  shiftSessionId={selectedSession.id}
                  expectedCash={Number(
                    selectedSession.settlement?.cashExpected ||
                      selectedSession.cashReconciliation?.expectedCash ||
                      0
                  )}
                  readOnly={true}
                  initialReconciliation={selectedSession.cashReconciliation}
                  userRole="MANAGER"
                  onVerified={() => {
                    openSessionDetail(selectedSession.id);
                    fetchSessions();
                  }}
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* REJECT SHIFT REASON MODAL */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject Shift Submission"
        subtitle="Specify what errors or discrepancies need to be corrected by the forecourt operator"
      >
        <form onSubmit={handleReject} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Rejection Remarks / Correction Details *
            </label>
            <textarea
              required
              rows={4}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Petrol meter ending reading looks wrong, or UPI payment slip is missing."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm"
            >
              {submitting ? 'Sending back...' : 'Send Back for Fix'}
            </button>
          </div>
        </form>
      </Modal>
        </>
      )}
    </div>
  );
};

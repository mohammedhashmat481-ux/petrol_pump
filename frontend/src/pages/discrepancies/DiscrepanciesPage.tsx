import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Filter,
  RefreshCw,
  Search,
  SlidersHorizontal,
  ChevronRight,
  Eye,
  UserCheck,
  Building2,
  Fuel,
  Database,
  Truck,
  Layers,
  ArrowRight,
  Send,
  XCircle,
  FileText
} from 'lucide-react';
import { api } from '../../api/client.js';
import {
  DiscrepancyRecord,
  DiscrepancyStats,
  DiscrepancyCategory,
  DiscrepancySeverity,
  DiscrepancyStatus,
  DiscrepancyThresholdConfig,
  User
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';

export const DiscrepanciesPage: React.FC = () => {
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyRecord[]>([]);
  const [stats, setStats] = useState<DiscrepancyStats | null>(null);
  const [thresholds, setThresholds] = useState<DiscrepancyThresholdConfig | null>(null);
  const [managers, setManagers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedDiscrepancy, setSelectedDiscrepancy] = useState<DiscrepancyRecord | null>(null);
  const [thresholdModalOpen, setThresholdModalOpen] = useState(false);

  // Workflow Form State
  const [workflowAction, setWorkflowAction] = useState<'ASSIGN' | 'REVIEW' | 'RESOLVE' | 'REJECT'>('REVIEW');
  const [assignedManagerId, setAssignedManagerId] = useState<string>('');
  const [resolutionRemarks, setResolutionRemarks] = useState<string>('');
  const [resolutionActionCode, setResolutionActionCode] = useState<string>('AUTHORIZED_RESOLUTION');
  const [submittingWorkflow, setSubmittingWorkflow] = useState(false);

  // Threshold form state
  const [thresholdForm, setThresholdForm] = useState<Partial<DiscrepancyThresholdConfig>>({});
  const [savingThresholds, setSavingThresholds] = useState(false);

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const queryParams = new URLSearchParams();
      if (selectedCategory !== 'ALL') queryParams.append('category', selectedCategory);
      if (selectedSeverity !== 'ALL') queryParams.append('severity', selectedSeverity);
      if (selectedStatus !== 'ALL') queryParams.append('status', selectedStatus);
      if (searchQuery) queryParams.append('search', searchQuery);
      const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';

      const [statsData, listData, threshData, usersData] = await Promise.all([
        api.get<DiscrepancyStats>('/discrepancies/stats'),
        api.get<DiscrepancyRecord[]>(`/discrepancies${queryString}`),
        api.get<DiscrepancyThresholdConfig>('/discrepancies/thresholds'),
        api.get<User[]>('/users')
      ]);

      setStats(statsData);
      setDiscrepancies(listData);
      setThresholds(threshData);
      setThresholdForm(threshData);
      setManagers(usersData.filter((u) => u.role === 'MANAGER' || u.role === 'OWNER'));
    } catch (err: any) {
      setError(err.message || 'Failed to load discrepancies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedCategory, selectedSeverity, selectedStatus, searchQuery]);

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await api.post<{ totalScanned: number; discrepanciesFlagged: number }>(
        '/discrepancies/scan',
        {}
      );
      showToast(
        `Discrepancy scan completed: ${res.totalScanned} records audited, ${res.discrepanciesFlagged} new alerts detected.`
      );
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to run discrepancy scan');
    } finally {
      setScanning(false);
    }
  };

  const handleOpenDetail = async (id: string) => {
    try {
      const detail = await api.get<DiscrepancyRecord>(`/discrepancies/${id}`);
      setSelectedDiscrepancy(detail);
      setResolutionRemarks('');
      setResolutionActionCode('AUTHORIZED_RESOLUTION');
      if (managers.length > 0) setAssignedManagerId(managers[0].id);
      setDetailModalOpen(true);
    } catch (err: any) {
      alert(err.message || 'Failed to fetch discrepancy details');
    }
  };

  const handleWorkflowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscrepancy) return;
    setSubmittingWorkflow(true);

    try {
      if (workflowAction === 'ASSIGN') {
        if (!assignedManagerId) {
          alert('Please select a manager to assign this discrepancy.');
          return;
        }
        await api.post(`/discrepancies/${selectedDiscrepancy.id}/assign`, {
          assignedManagerId,
          remarks: resolutionRemarks || undefined
        });
        showToast('Discrepancy successfully assigned to manager.');
      } else {
        if (!resolutionRemarks || resolutionRemarks.trim().length < 5) {
          alert('Please provide detailed resolution remarks (at least 5 characters).');
          return;
        }
        const targetStatus =
          workflowAction === 'REVIEW'
            ? 'UNDER_REVIEW'
            : workflowAction === 'RESOLVE'
            ? 'RESOLVED'
            : 'REJECTED';

        await api.post(`/discrepancies/${selectedDiscrepancy.id}/status`, {
          status: targetStatus,
          resolutionRemarks,
          resolutionAction: workflowAction === 'RESOLVE' ? resolutionActionCode : 'DISMISSED'
        });
        showToast(`Discrepancy status updated to ${targetStatus}.`);
      }

      setDetailModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Workflow action failed');
    } finally {
      setSubmittingWorkflow(false);
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingThresholds(true);
    try {
      await api.put('/discrepancies/thresholds', {
        maxTestingLitersPerShift: Number(thresholdForm.maxTestingLitersPerShift || 15.0),
        unusuallyHighSalesLiters: Number(thresholdForm.unusuallyHighSalesLiters || 3000.0),
        unusuallyLowSalesLiters: Number(thresholdForm.unusuallyLowSalesLiters || 5.0),
        cashVarianceWarningThreshold: Number(thresholdForm.cashVarianceWarningThreshold || 50.0),
        cashVarianceCriticalThreshold: Number(thresholdForm.cashVarianceCriticalThreshold || 500.0),
        stockDipToleranceLiters: Number(thresholdForm.stockDipToleranceLiters || 50.0),
        purchaseQuantityToleranceLiters: Number(thresholdForm.purchaseQuantityToleranceLiters || 10.0),
        shiftClosingGraceHours: Number(thresholdForm.shiftClosingGraceHours || 2.0),
        priceCalculationTolerance: Number(thresholdForm.priceCalculationTolerance || 1.0)
      });
      showToast('Discrepancy detection thresholds updated successfully.');
      setThresholdModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to update thresholds');
    } finally {
      setSavingThresholds(false);
    }
  };

  const categories: Array<{ id: string; label: string; icon: any }> = [
    { id: 'ALL', label: 'All Discrepancies', icon: ShieldAlert },
    { id: 'METER_READING', label: 'Meter Readings', icon: Fuel },
    { id: 'FINANCIAL', label: 'Cash & Finance', icon: Layers },
    { id: 'STOCK', label: 'Tank Stock', icon: Database },
    { id: 'PURCHASE', label: 'Purchases', icon: Truck },
    { id: 'OPERATIONAL', label: 'Operations', icon: Clock },
    { id: 'SECURITY', label: 'Security & Audit', icon: AlertTriangle }
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      {/* SUCCESS TOAST */}
      {successToast && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-emerald-600 text-white rounded-xl shadow-lg text-xs font-medium flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-rose-600" />
              <span>Intelligent Discrepancy Detection & Alert System</span>
            </h1>
            <Badge variant="danger">Real-Time Radar</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated multi-angle surveillance across meters, cash collections, DIP stock, and purchase invoices
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setThresholdModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
          >
            <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            <span>Threshold Settings</span>
          </button>

          <button
            type="button"
            onClick={handleRunScan}
            disabled={scanning}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm shadow-rose-600/30 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Auditing Database...' : 'Run Discrepancy Radar Scan'}</span>
          </button>
        </div>
      </div>

      {/* SUMMARY STAT TILES */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Open */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Open Alerts</span>
            <AlertCircle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-2">
            {stats?.totalOpen || 0}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            Awaiting human investigation
          </span>
        </div>

        {/* Critical Alerts */}
        <div className="p-4 bg-rose-50/60 rounded-2xl border border-rose-200 shadow-xs">
          <div className="flex items-center justify-between text-rose-700">
            <span className="text-[11px] font-bold uppercase tracking-wider">Critical Alerts</span>
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600"></span>
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-rose-700 mt-2">
            {stats?.criticalAlerts || 0}
          </div>
          <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">
            High financial / security risk
          </span>
        </div>

        {/* Under Review */}
        <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200 shadow-xs">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-[11px] font-bold uppercase tracking-wider">Under Investigation</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black font-mono text-amber-800 mt-2">
            {stats?.pendingReview || 0}
          </div>
          <span className="text-[10px] text-amber-700 font-semibold mt-0.5 block">
            Assigned to shift supervisor
          </span>
        </div>

        {/* Resolved */}
        <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200 shadow-xs">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-[11px] font-bold uppercase tracking-wider">Resolved Discrepancies</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-700 mt-2">
            {stats?.resolvedAlerts || 0}
          </div>
          <span className="text-[10px] text-emerald-600 font-semibold mt-0.5 block">
            Authorized with audit trail
          </span>
        </div>
      </div>

      {/* CATEGORY TABS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-200">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const count = cat.id === 'ALL' ? stats?.totalOpen : stats?.categoryBreakdown[cat.id] || 0;
          const isActive = selectedCategory === cat.id;

          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-rose-400' : 'text-slate-400'}`} />
              <span>{cat.label}</span>
              {count !== undefined && count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    isActive ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* FILTER CONTROLS & SEARCH BAR */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, title or description..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
          </div>

          <select
            value={selectedSeverity}
            onChange={(e) => setSelectedSeverity(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical Only</option>
            <option value="WARNING">Warning</option>
            <option value="INFORMATIONAL">Informational</option>
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="DETECTED">Detected (New)</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="REJECTED">Dismissed</option>
          </select>
        </div>

        <span className="text-xs text-slate-500 font-medium">
          Showing <span className="font-bold text-slate-800">{discrepancies.length}</span> alert
          records
        </span>
      </div>

      {/* DISCREPANCIES LIST TABLE */}
      {loading ? (
        <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-rose-600" />
          <span className="text-xs font-medium">Auditing discrepancy records...</span>
        </div>
      ) : discrepancies.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No Open Discrepancies Detected"
          description="The forecourt is operating within all approved mathematical, meter-reading, and cash reconciliation tolerances."
          actionText="Run Full System Scan"
          onAction={handleRunScan}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Discrepancy ID</th>
                <th className="py-3 px-4">Alert Title & Event Details</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Expected vs Actual</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Assigned / Time</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {discrepancies.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                  {/* ID & Category */}
                  <td className="py-3 px-4">
                    <span className="font-mono font-bold text-slate-900 block">
                      {d.discrepancyNumber}
                    </span>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">
                      {d.category}
                    </span>
                  </td>

                  {/* Title & Description */}
                  <td className="py-3 px-4 max-w-xs">
                    <span className="font-bold text-slate-800 block text-xs">{d.title}</span>
                    <span className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                      {d.description}
                    </span>
                    <div className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-400 font-medium">
                      {d.nozzle && <span>Nozzle: {d.nozzle.nozzleNumber}</span>}
                      {d.shiftSession && <span>• Shift: {d.shiftSession.shiftMaster?.name}</span>}
                      {d.tank && <span>• Tank: {d.tank.identifier}</span>}
                      {d.purchaseOrder && <span>• PO: {d.purchaseOrder.invoiceNumber}</span>}
                    </div>
                  </td>

                  {/* Severity */}
                  <td className="py-3 px-4">
                    <Badge
                      variant={
                        d.severity === 'CRITICAL'
                          ? 'danger'
                          : d.severity === 'WARNING'
                          ? 'warning'
                          : 'info'
                      }
                    >
                      {d.severity}
                    </Badge>
                  </td>

                  {/* Expected vs Actual */}
                  <td className="py-3 px-4 font-mono text-[11px]">
                    <div className="text-slate-500">Exp: {d.expectedValue}</div>
                    <div className="font-bold text-slate-800">Act: {d.actualValue}</div>
                    {d.difference && (
                      <div
                        className={`font-semibold ${
                          d.difference.startsWith('-') ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      >
                        Diff: {d.difference}
                      </div>
                    )}
                  </td>

                  {/* Status */}
                  <td className="py-3 px-4">
                    <Badge
                      variant={
                        d.status === 'RESOLVED'
                          ? 'success'
                          : d.status === 'UNDER_REVIEW'
                          ? 'warning'
                          : d.status === 'ASSIGNED'
                          ? 'info'
                          : d.status === 'REJECTED'
                          ? 'neutral'
                          : 'danger'
                      }
                    >
                      {d.status.replace('_', ' ')}
                    </Badge>
                  </td>

                  {/* Assigned / Timestamp */}
                  <td className="py-3 px-4">
                    <span className="font-medium text-slate-700 block">
                      {d.assignedManager?.fullName || 'Unassigned'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(d.detectedAt).toLocaleTimeString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                      , {new Date(d.detectedAt).toLocaleDateString('en-IN')}
                    </span>
                  </td>

                  {/* Action */}
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(d.id)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-black text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 ml-auto shadow-xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Inspect</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MODAL 1: INSPECT & RESOLVE DISCREPANCY               */}
      {/* ---------------------------------------------------- */}
      <Modal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={selectedDiscrepancy ? `Discrepancy ${selectedDiscrepancy.discrepancyNumber}` : 'Inspect'}
        subtitle="Complete audit parameters, root cause investigation, and authorized human resolution"
      >
        {selectedDiscrepancy && (
          <div className="space-y-5 text-xs">
            {/* Header Status Card */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      selectedDiscrepancy.severity === 'CRITICAL'
                        ? 'danger'
                        : selectedDiscrepancy.severity === 'WARNING'
                        ? 'warning'
                        : 'info'
                    }
                  >
                    {selectedDiscrepancy.severity}
                  </Badge>
                  <span className="font-bold uppercase tracking-wider text-slate-500">
                    {selectedDiscrepancy.category}
                  </span>
                </div>
                <Badge
                  variant={
                    selectedDiscrepancy.status === 'RESOLVED'
                      ? 'success'
                      : selectedDiscrepancy.status === 'UNDER_REVIEW'
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {selectedDiscrepancy.status.replace('_', ' ')}
                </Badge>
              </div>

              <h3 className="text-sm font-bold text-slate-900">{selectedDiscrepancy.title}</h3>
              <p className="text-slate-600 leading-relaxed">{selectedDiscrepancy.description}</p>
            </div>

            {/* Context & Data Metrics Grid */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Expected Benchmark
                </span>
                <span className="text-xs font-mono font-bold text-slate-800 mt-1 block">
                  {selectedDiscrepancy.expectedValue}
                </span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Actual Recorded Value
                </span>
                <span className="text-xs font-mono font-bold text-rose-700 mt-1 block">
                  {selectedDiscrepancy.actualValue}
                </span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Variance Difference
                </span>
                <span className="text-xs font-mono font-black text-rose-700 mt-1 block">
                  {selectedDiscrepancy.difference || 'N/A'}
                </span>
              </div>
            </div>

            {/* Affected Operational Entities */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                Related Station Entities
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-700">
                <div>
                  <span className="text-slate-400 block text-[10px]">Worker:</span>
                  <span className="font-semibold">
                    {selectedDiscrepancy.worker?.fullName || 'Not specific'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Nozzle:</span>
                  <span className="font-semibold">
                    {selectedDiscrepancy.nozzle?.nozzleNumber || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Tank:</span>
                  <span className="font-semibold">
                    {selectedDiscrepancy.tank?.identifier || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Shift Session:</span>
                  <span className="font-semibold">
                    {selectedDiscrepancy.shiftSession?.shiftMaster?.name || 'N/A'}
                  </span>
                </div>
              </div>
            </div>

            {/* RESOLUTION HISTORY AUDIT TIMELINE */}
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                Resolution History Audit Trail
              </h4>
              <div className="border border-slate-200 rounded-xl p-3 bg-white max-h-40 overflow-y-auto space-y-2">
                {selectedDiscrepancy.history && selectedDiscrepancy.history.length > 0 ? (
                  selectedDiscrepancy.history.map((log) => (
                    <div key={log.id} className="pb-2 border-b border-slate-100 last:border-0">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-800">
                          {log.performedBy?.fullName || 'System Engine'} ({log.action})
                        </span>
                        <span className="text-slate-400 text-[10px]">
                          {new Date(log.performedAt).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata'
                          })}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">{log.remarks}</p>
                    </div>
                  ))
                ) : (
                  <span className="text-slate-400">No previous resolution logs recorded.</span>
                )}
              </div>
            </div>

            {/* RESOLUTION WORKFLOW ACTIONS (IF NOT CLOSED) */}
            {selectedDiscrepancy.status !== 'RESOLVED' && selectedDiscrepancy.status !== 'REJECTED' && (
              <form onSubmit={handleWorkflowSubmit} className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700">Select Workflow Action:</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setWorkflowAction('REVIEW')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        workflowAction === 'REVIEW'
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Investigate (Under Review)
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkflowAction('RESOLVE')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        workflowAction === 'RESOLVE'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Approve & Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkflowAction('ASSIGN')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        workflowAction === 'ASSIGN'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Assign Manager
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkflowAction('REJECT')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        workflowAction === 'REJECT'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Dismiss / Reject
                    </button>
                  </div>
                </div>

                {workflowAction === 'ASSIGN' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assign to Shift Supervisor / Manager *
                    </label>
                    <select
                      value={assignedManagerId}
                      onChange={(e) => setAssignedManagerId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                    >
                      {managers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} ({m.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {workflowAction === 'RESOLVE' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Resolution Action Category
                    </label>
                    <select
                      value={resolutionActionCode}
                      onChange={(e) => setResolutionActionCode(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                    >
                      <option value="AUTHORIZED_RESOLUTION">Authorized Manager Sign-Off</option>
                      <option value="CASH_RECOVERED">Cash Shortage Recovered from Attendant</option>
                      <option value="METER_CALIBRATED">Dispenser Pulser Unit Recalibrated</option>
                      <option value="STOCK_ADJUSTMENT_LOGGED">Approved Stock Ledger Adjustment</option>
                      <option value="FALSE_POSITIVE_AUDITED">Audited & Verified Legitimate</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {workflowAction === 'ASSIGN'
                      ? 'Assignment Notes (Optional)'
                      : 'Authorized Human Resolution Remarks * (Required)'}
                  </label>
                  <textarea
                    rows={3}
                    required={workflowAction !== 'ASSIGN'}
                    value={resolutionRemarks}
                    onChange={(e) => setResolutionRemarks(e.target.value)}
                    placeholder="Provide root-cause investigation notes, verified physical vouchers, or authorized explanation..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Important: Discrepancy resolution never automatically modifies or recalculates underlying sales or meter transactions.
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={submittingWorkflow}
                    className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white font-bold rounded-xl shadow-xs transition-colors disabled:opacity-50"
                  >
                    {submittingWorkflow ? 'Submitting...' : 'Confirm Workflow Action'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      {/* ---------------------------------------------------- */}
      {/* MODAL 2: THRESHOLD SETTINGS CONFIGURATION            */}
      {/* ---------------------------------------------------- */}
      <Modal
        isOpen={thresholdModalOpen}
        onClose={() => setThresholdModalOpen(false)}
        title="Configurable Discrepancy Thresholds"
        subtitle="Fine-tune tolerance parameters, high-volume limits, and cash variance triggers"
      >
        <form onSubmit={handleSaveThresholds} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Max Testing Liters / Shift (L) *
              </label>
              <input
                type="number"
                step="0.1"
                required
                value={thresholdForm.maxTestingLitersPerShift || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    maxTestingLitersPerShift: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Unusually High Sales (Liters/Shift) *
              </label>
              <input
                type="number"
                step="1"
                required
                value={thresholdForm.unusuallyHighSalesLiters || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    unusuallyHighSalesLiters: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Cash Variance Warning Trigger (₹) *
              </label>
              <input
                type="number"
                step="1"
                required
                value={thresholdForm.cashVarianceWarningThreshold || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    cashVarianceWarningThreshold: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Cash Variance Critical Trigger (₹) *
              </label>
              <input
                type="number"
                step="1"
                required
                value={thresholdForm.cashVarianceCriticalThreshold || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    cashVarianceCriticalThreshold: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Underground Tank DIP Tolerance (L) *
              </label>
              <input
                type="number"
                step="1"
                required
                value={thresholdForm.stockDipToleranceLiters || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    stockDipToleranceLiters: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Purchase Decantation Tolerance (L) *
              </label>
              <input
                type="number"
                step="1"
                required
                value={thresholdForm.purchaseQuantityToleranceLiters || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    purchaseQuantityToleranceLiters: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Shift Overdue Grace Duration (Hours) *
              </label>
              <input
                type="number"
                step="0.5"
                required
                value={thresholdForm.shiftClosingGraceHours || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    shiftClosingGraceHours: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Price Calculation Math Tolerance (₹) *
              </label>
              <input
                type="number"
                step="0.5"
                required
                value={thresholdForm.priceCalculationTolerance || ''}
                onChange={(e) =>
                  setThresholdForm({
                    ...thresholdForm,
                    priceCalculationTolerance: parseFloat(e.target.value)
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setThresholdModalOpen(false)}
              className="px-4 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingThresholds}
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg shadow-sm disabled:opacity-50"
            >
              {savingThresholds ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

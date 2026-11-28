import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase,
  IndianRupee,
  Droplet,
  Fuel,
  Clock,
  Calendar,
  Lock,
  Unlock,
  Download,
  RefreshCw,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Truck,
  Users,
  ShieldAlert,
  ArrowUpRight,
  TrendingUp,
  FileSpreadsheet,
  Receipt,
  Building2,
  Send,
  Mail,
  MessageSquare
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.js';
import {
  OwnerDailySummary,
  OwnerSummaryConfig
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';

export const OwnerSummaryPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isManagerOrAdmin = user?.role === 'OWNER' || user?.role === 'MANAGER';

  // Date selection state
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [summary, setSummary] = useState<OwnerDailySummary | null>(null);
  const [config, setConfig] = useState<OwnerSummaryConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals state
  const [isFinalizeModalOpen, setIsFinalizeModalOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [configClosingTime, setConfigClosingTime] = useState('23:59');
  const [configAutoFinalize, setConfigAutoFinalize] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchSummary = async (dateStr: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<OwnerDailySummary>(`/owner-summary?date=${dateStr}`);
      setSummary(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load owner daily summary');
    } finally {
      setLoading(false);
    }
  };

  const fetchConfig = async () => {
    try {
      const cfg = await api.get<OwnerSummaryConfig>('/owner-summary/config');
      setConfig(cfg);
      setConfigClosingTime(cfg.summaryGenerationTime);
      setConfigAutoFinalize(cfg.autoFinalizeBusinessDay);
    } catch (e) {
      console.error('Failed to load summary config', e);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  useEffect(() => {
    fetchSummary(selectedDate);
  }, [selectedDate]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const refreshed = await api.post<OwnerDailySummary>('/owner-summary/generate', {
        date: selectedDate
      });
      setSummary(refreshed);
      showToast('Forecourt summary refreshed with latest transactions.');
    } catch (err: any) {
      alert(err.message || 'Refresh failed');
    } finally {
      setRefreshing(false);
    }
  };

  const handleFinalize = async () => {
    try {
      const finalized = await api.post<OwnerDailySummary>('/owner-summary/finalize', {
        date: selectedDate
      });
      setSummary(finalized);
      setIsFinalizeModalOpen(false);
      showToast('Business day finalized & locked successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to finalize business day');
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const updated = await api.put<OwnerSummaryConfig>('/owner-summary/config', {
        summaryGenerationTime: configClosingTime,
        autoFinalizeBusinessDay: configAutoFinalize
      });
      setConfig(updated);
      setIsConfigModalOpen(false);
      showToast('Closing configuration saved.');
    } catch (err: any) {
      alert(err.message || 'Failed to update config');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDownloadExcel = () => {
    const token = localStorage.getItem('ppms_token');
    window.open(`/api/v1/owner-summary/export/excel?date=${selectedDate}`, '_blank');
  };

  const setPresetDate = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  const isToday = selectedDate === new Date().toISOString().split('T')[0];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* TOAST MESSAGE */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="w-5 h-5" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      {/* HEADER & CONTROLS */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Station Title */}
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-sm shadow-amber-500/30">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-black text-slate-900 tracking-tight">
                    Daily Owner Business Summary
                  </h1>
                  {summary?.isFinalized ? (
                    <span className="flex items-center gap-1 text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Lock className="w-3 h-3 text-emerald-600" /> Finalized
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      <Unlock className="w-3 h-3 text-amber-600" /> Provisional (In Progress)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Single-screen forecourt reconciliation, fuel volume, digital & cash drawer collections, stock audit & discrepancies
                </p>
              </div>
            </div>
          </div>

          {/* DATE SELECTOR & ACTIONS */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick date pills */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setPresetDate(0)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isToday ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Today
              </button>
              <button
                onClick={() => setPresetDate(1)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  !isToday ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yesterday
              </button>
            </div>

            {/* Date Picker */}
            <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
              <Calendar className="w-4 h-4 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
              />
            </div>

            {/* Refresh */}
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition-colors"
              title="Refresh Forecourt Metrics"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            {/* Excel Download */}
            <button
              onClick={handleDownloadExcel}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>

            {/* Finalize Button */}
            {isManagerOrAdmin && !summary?.isFinalized && (
              <button
                onClick={() => setIsFinalizeModalOpen(true)}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Finalize Day</span>
              </button>
            )}

            {/* Config button */}
            {isManagerOrAdmin && (
              <button
                onClick={() => setIsConfigModalOpen(true)}
                className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition-colors"
                title="Configure Closing Time"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Closing Config Banner */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              Configured Closing Cutoff:{' '}
              <strong className="text-slate-800 font-mono">{config?.summaryGenerationTime || '23:59'} IST</strong>
            </span>
            <span>•</span>
            <span>
              Station:{' '}
              <strong className="text-slate-800">
                {config?.companyName} - {config?.pumpName} ({config?.dealerCode})
              </strong>
            </span>
          </div>
          {summary?.isFinalized && summary.finalizedAt && (
            <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <span>Locked on {new Date(summary.finalizedAt).toLocaleTimeString('en-IN')} by {summary.finalizedBy?.fullName || 'Manager'}</span>
            </div>
          )}
        </div>
      </div>

      {/* ERROR BANNER */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-3 text-rose-700 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 5 EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Total Fuel Revenue */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Fuel Sales</span>
            <Fuel className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-2">
            ₹{Number(summary?.totalFuelSalesAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>Total Volume:</span>
            <span className="font-mono font-bold text-slate-700">{Number(summary?.totalLitersSold || 0).toFixed(2)} L</span>
          </div>
        </div>

        {/* Collections */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Collections</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-600 mt-2">
            ₹{Number(summary?.totalCollections || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>Cash: ₹{Number(summary?.cashCollection || 0).toFixed(0)}</span>
            <span>Digital: ₹{(Number(summary?.upiCollection || 0) + Number(summary?.cardCollection || 0)).toFixed(0)}</span>
          </div>
        </div>

        {/* Credit Khata Outstanding */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Credit Balances</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black font-mono text-purple-700 mt-2">
            ₹{Number(summary?.totalOutstandingCredit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>Today Udhaar: ₹{Number(summary?.creditSalesAmount || 0).toFixed(0)}</span>
            <span className="text-emerald-600">Recovered: ₹{Number(summary?.creditPaymentsReceived || 0).toFixed(0)}</span>
          </div>
        </div>

        {/* Total Expenses */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Daily Expenses</span>
            <Building2 className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black font-mono text-rose-600 mt-2">
            ₹{Number(summary?.totalExpenses || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>Staff: ₹{Number(summary?.employeeExpenses || 0).toFixed(0)}</span>
            <span>Office: ₹{Number(summary?.officeExpenses || 0).toFixed(0)}</span>
          </div>
        </div>

        {/* Discrepancies & Cash Difference */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Financial Variance</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <div className={`text-2xl font-black font-mono mt-2 ${Number(summary?.cashDifference || 0) < 0 ? 'text-rose-600' : 'text-slate-800'}`}>
            ₹{Number(summary?.cashDifference || 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>Open Radar Alerts:</span>
            <span className={`font-bold px-1.5 py-0.2 rounded ${summary?.unresolvedDiscrepancies ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
              {summary?.unresolvedDiscrepancies || 0}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 1: FUEL SALES & NOZZLE FORECOURT BREAKDOWN */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Fuel className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">Forecourt Fuel Sales Breakdown</h2>
          </div>
          <button
            onClick={() => navigate('/daily-sales')}
            className="text-xs font-bold text-sky-600 hover:text-sky-700 flex items-center gap-1"
          >
            Open Daily Sales Console <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5">
          {/* Petrol vs Diesel Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
            {/* Petrol MS */}
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <Droplet className="w-3.5 h-3.5 text-emerald-600 fill-emerald-100" />
                  Petrol (Motor Spirit / MS)
                </span>
                <span className="text-xs font-mono font-bold text-emerald-800">
                  {Number(summary?.petrolLitersSold || 0).toFixed(2)} Litres
                </span>
              </div>
              <div className="text-xl font-black font-mono text-emerald-900 mt-2">
                ₹{Number(summary?.petrolRevenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </div>

            {/* Diesel HSD */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Droplet className="w-3.5 h-3.5 text-amber-600 fill-amber-100" />
                  Diesel (High Speed Diesel / HSD)
                </span>
                <span className="text-xs font-mono font-bold text-amber-800">
                  {Number(summary?.dieselLitersSold || 0).toFixed(2)} Litres
                </span>
              </div>
              <div className="text-xl font-black font-mono text-amber-900 mt-2">
                ₹{Number(summary?.dieselRevenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          {/* Nozzle-by-Nozzle Forensic Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Machine</th>
                  <th className="py-2.5 px-3">Nozzle</th>
                  <th className="py-2.5 px-3">Fuel</th>
                  <th className="py-2.5 px-3">Opening Meter</th>
                  <th className="py-2.5 px-3">Closing Meter</th>
                  <th className="py-2.5 px-3">Testing (L)</th>
                  <th className="py-2.5 px-3">Net Litres Sold</th>
                  <th className="py-2.5 px-3">Rate/L</th>
                  <th className="py-2.5 px-3 text-right">Revenue (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {summary?.nozzleReadings && summary.nozzleReadings.length > 0 ? (
                  summary.nozzleReadings.map((n, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/60 font-medium">
                      <td className="py-2 px-3 font-sans font-bold text-slate-800">{n.machineNumber}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">{n.nozzleNumber}</td>
                      <td className="py-2 px-3 font-sans">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${n.fuelCode === 'MS' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                          {n.fuelCode}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600">{Number(n.openingReading).toFixed(2)}</td>
                      <td className="py-2 px-3 text-slate-800">{Number(n.closingReading).toFixed(2)}</td>
                      <td className="py-2 px-3 text-amber-600">{Number(n.testingLiters).toFixed(2)}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">{Number(n.netLiters).toFixed(2)}</td>
                      <td className="py-2 px-3 text-slate-600">₹{Number(n.ratePerLiter).toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900">
                        ₹{Number(n.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-400 font-sans">
                      No nozzle meter readings logged for this date yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 2: PAYMENT COLLECTIONS & CREDIT KHATA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Collections Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-emerald-600" />
              Collections Reconciliation (Cash vs Digital)
            </h3>
            <span className="text-xs font-mono font-bold text-emerald-600">
              ₹{Number(summary?.totalCollections || 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="space-y-3 mt-4">
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <span className="text-xs font-bold text-slate-800">Physical Cash In Drawer</span>
              </div>
              <span className="text-sm font-mono font-black text-slate-900">
                ₹{Number(summary?.cashCollection || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
                <span className="text-xs font-bold text-slate-800">UPI / QR Payment Apps</span>
              </div>
              <span className="text-sm font-mono font-black text-slate-900">
                ₹{Number(summary?.upiCollection || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                <span className="text-xs font-bold text-slate-800">Debit / Credit POS Cards</span>
              </div>
              <span className="text-sm font-mono font-black text-slate-900">
                ₹{Number(summary?.cardCollection || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
                <span className="text-xs font-bold text-slate-800">Other Digital / Fleet Portals</span>
              </div>
              <span className="text-sm font-mono font-black text-slate-900">
                ₹{Number(summary?.otherDigitalCollection || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Credit Khata & Recoveries */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-purple-600" />
              B2B Credit (Udhaar) & Recovery
            </h3>
            <button
              onClick={() => navigate('/credit')}
              className="text-xs font-bold text-purple-600 hover:text-purple-700 flex items-center gap-1"
            >
              Open Credit Khata <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 mt-4">
            <div className="flex items-center justify-between p-3 rounded-xl bg-purple-50/50 border border-purple-200/60">
              <div>
                <span className="text-xs font-bold text-purple-900">Credit Sales Dispensed Today</span>
                <span className="text-[10px] text-purple-600 block">Udhaar fuel given to verified fleet customers</span>
              </div>
              <span className="text-sm font-mono font-black text-purple-900">
                ₹{Number(summary?.creditSalesAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/60">
              <div>
                <span className="text-xs font-bold text-emerald-900">Credit Payments Recovered Today</span>
                <span className="text-[10px] text-emerald-600 block">Cash/NEFT received against outstanding customer bills</span>
              </div>
              <span className="text-sm font-mono font-black text-emerald-900">
                ₹{Number(summary?.creditPaymentsReceived || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <span className="text-xs font-bold text-slate-800">Total Station Outstanding Credit</span>
                <span className="text-[10px] text-slate-500 block">Total pending collection across all credit accounts</span>
              </div>
              <span className="text-base font-mono font-black text-slate-900">
                ₹{Number(summary?.totalOutstandingCredit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 3: STOCK & TANK PERPETUAL AUDIT */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Underground Tank Stock Audit & Reconciliation</h2>
          </div>
          <button
            onClick={() => navigate('/stock')}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
          >
            Open Stock & DIP Audit <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto p-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Fuel Grade</th>
                <th className="py-2.5 px-3">Opening Stock (L)</th>
                <th className="py-2.5 px-3">Purchases Decanted (L)</th>
                <th className="py-2.5 px-3">Dispensed Sales (L)</th>
                <th className="py-2.5 px-3">Expected Closing (L)</th>
                <th className="py-2.5 px-3">Physical DIP Stock (L)</th>
                <th className="py-2.5 px-3 text-right">Variance / Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs">
              {/* Petrol */}
              <tr className="hover:bg-slate-50/60 font-semibold">
                <td className="py-3 px-3 font-sans font-bold text-emerald-800 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  Petrol (MS)
                </td>
                <td className="py-3 px-3 text-slate-700">{Number(summary?.petrolOpeningStock || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-emerald-600">+{Number(summary?.petrolPurchases || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-rose-600">-{Number(summary?.petrolSalesStock || 0).toFixed(2)}</td>
                <td className="py-3 px-3 font-bold text-slate-900">{Number(summary?.petrolExpectedClosing || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-slate-800">
                  {summary?.petrolPhysicalStock ? `${Number(summary.petrolPhysicalStock).toFixed(2)}` : (
                    <span className="text-slate-400 font-sans text-[11px]">DIP Not Recorded</span>
                  )}
                </td>
                <td className="py-3 px-3 text-right">
                  {summary?.petrolStockVariance !== null && summary?.petrolStockVariance !== undefined ? (
                    <span className={`font-bold ${summary.petrolStockVariance < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {summary.petrolStockVariance > 0 ? '+' : ''}{Number(summary.petrolStockVariance).toFixed(2)} L
                    </span>
                  ) : (
                    <span className="text-slate-400 font-sans">--</span>
                  )}
                </td>
              </tr>

              {/* Diesel */}
              <tr className="hover:bg-slate-50/60 font-semibold">
                <td className="py-3 px-3 font-sans font-bold text-amber-800 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  Diesel (HSD)
                </td>
                <td className="py-3 px-3 text-slate-700">{Number(summary?.dieselOpeningStock || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-emerald-600">+{Number(summary?.dieselPurchases || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-rose-600">-{Number(summary?.dieselSalesStock || 0).toFixed(2)}</td>
                <td className="py-3 px-3 font-bold text-slate-900">{Number(summary?.dieselExpectedClosing || 0).toFixed(2)}</td>
                <td className="py-3 px-3 text-slate-800">
                  {summary?.dieselPhysicalStock ? `${Number(summary.dieselPhysicalStock).toFixed(2)}` : (
                    <span className="text-slate-400 font-sans text-[11px]">DIP Not Recorded</span>
                  )}
                </td>
                <td className="py-3 px-3 text-right">
                  {summary?.dieselStockVariance !== null && summary?.dieselStockVariance !== undefined ? (
                    <span className={`font-bold ${summary.dieselStockVariance < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {summary.dieselStockVariance > 0 ? '+' : ''}{Number(summary.dieselStockVariance).toFixed(2)} L
                    </span>
                  ) : (
                    <span className="text-slate-400 font-sans">--</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 4: FORECOURT OPERATIONS & STAFF ATTENDANCE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Staff & Shift Operations */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              Forecourt Staff & Shift Status
            </h3>
            <button
              onClick={() => navigate('/attendance')}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
            >
              Open Staff Attendance <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-4">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Scheduled</span>
              <div className="text-xl font-black font-mono text-slate-800 mt-0.5">
                {summary?.employeesScheduled || 0}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
              <span className="text-[10px] font-bold text-emerald-700 uppercase">Present</span>
              <div className="text-xl font-black font-mono text-emerald-700 mt-0.5">
                {summary?.employeesPresent || 0}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-center">
              <span className="text-[10px] font-bold text-rose-700 uppercase">Absent</span>
              <div className="text-xl font-black font-mono text-rose-700 mt-0.5">
                {summary?.employeesAbsent || 0}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Shifts Completed: <strong className="text-emerald-600">{summary?.shiftsCompleted || 0}</strong>
            </span>
            <span className="text-slate-600">
              Shifts In-Progress: <strong className="text-amber-600">{summary?.shiftsPending || 0}</strong>
            </span>
            <span className="text-slate-600">
              Pending Approvals: <strong className="text-indigo-600">{summary?.pendingApprovals || 0}</strong>
            </span>
          </div>
        </div>

        {/* Machine Forecourt Summary */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Fuel className="w-4 h-4 text-sky-600" />
              Machine-Wise Dispensing Performance
            </h3>
            <button
              onClick={() => navigate('/dispensers')}
              className="text-xs font-bold text-sky-600 hover:text-sky-700 flex items-center gap-1"
            >
              View Machines <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 mt-4">
            {summary?.machineBreakdown && summary.machineBreakdown.length > 0 ? (
              summary.machineBreakdown.map((m, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-900 block">{m.machineNumber}</span>
                    <span className="text-[10px] text-slate-500">
                      {m.nozzles.length} Nozzles Active (Petrol + Diesel)
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-bold text-xs text-slate-900 block">
                      {Number(m.totalLiters).toFixed(2)} Litres
                    </span>
                    <span className="font-mono text-[11px] text-emerald-600 font-semibold">
                      ₹{Number(m.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-xs text-slate-400">
                Machine performance data logging...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 5: ACCOUNTING COMPLIANCE & INTEGRATION STATUS */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-emerald-600" />
            Accounting Rules Compliance & Future Dispatch Integrations
          </h3>
          <span className="text-[11px] text-slate-400">Owner Forecourt Audit Standard</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          {/* Rules Check */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Credit (Udhaar) sales strictly segregated from physical cash collections.</span>
            </div>
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Credit recovery payments accounted without revenue double-counting.</span>
            </div>
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Fuel purchases decanted directly into tank asset ledger, not mixed with sales.</span>
            </div>
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Finalized summaries are immutable and preserve audit timestamps.</span>
            </div>
          </div>

          {/* WhatsApp & Email Integration Hooks */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Automated Dispatch Readiness
            </span>
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                <span className="font-semibold text-slate-800">WhatsApp Daily Summary Bot</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Service Ready
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-sky-600" />
                <span className="font-semibold text-slate-800">Owner Email PDF & Excel Dispatch</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                Service Ready
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* MODAL: FINALIZE BUSINESS DAY */}
      {/* ============================================================== */}
      <Modal
        isOpen={isFinalizeModalOpen}
        onClose={() => setIsFinalizeModalOpen(false)}
        title="Finalize & Lock Business Day"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Are you sure you want to finalize the business day for <strong>{selectedDate}</strong>?
          </p>

          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-[11px] font-semibold space-y-1">
            <div>• All fuel volumes, digital collections, and physical cash amounts will be officially locked.</div>
            <div>• The finalized state is idempotent and records your audit timestamp and manager ID.</div>
            <div>• Ensure all shift sessions and DIP readings for today are submitted.</div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsFinalizeModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleFinalize}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Confirm Finalization
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: CONFIGURE CLOSING TIME */}
      {/* ============================================================== */}
      <Modal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        title="Owner Business Day Closing Settings"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Daily Summary Cutoff Time (HH:mm in IST)
            </label>
            <input
              type="text"
              placeholder="e.g. 23:59 or 06:00"
              value={configClosingTime}
              onChange={(e) => setConfigClosingTime(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-indigo-600 font-mono"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              The time when the station automatically compiles the day's financial summary.
            </span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="autoFinalizeCheck"
              checked={configAutoFinalize}
              onChange={(e) => setConfigAutoFinalize(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <label htmlFor="autoFinalizeCheck" className="text-xs font-bold text-slate-700">
              Enable Automatic Day Finalization at Cutoff
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsConfigModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveConfig}
              disabled={savingConfig}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              {savingConfig ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

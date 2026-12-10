import React, { useState, useEffect, useCallback, useMemo, Suspense, lazy } from 'react';
import {
  Layers,
  AlertTriangle,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertCircle,
  FileText,
  TrendingDown,
  TrendingUp,
  Activity,
  Calendar,
  Check,
  Calculator,
  Sliders,
  Clock,
  Truck,
  Building2
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import {
  TankStockSummary,
  StockLedgerEntry,
  TankDipReading,
  StockAdjustment,
  Tank
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

const PurchasesPage = lazy(() => import('../purchases/PurchasesPage.js'));
const SuppliersPage = lazy(() => import('../suppliers/SuppliersPage.js'));

export const StockPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'matrix' | 'dip' | 'purchases' | 'suppliers' | 'ledger' | 'adjustments'>('matrix');
  const [summaries, setSummaries] = useState<TankStockSummary[]>([]);
  const [tanks, setTanks] = useState<Tank[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<StockLedgerEntry[]>([]);
  const [dipReadings, setDipReadings] = useState<TankDipReading[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New DIP Reading Modal / Form State
  const [dipModalOpen, setDipModalOpen] = useState(false);
  const [selectedTankId, setSelectedTankId] = useState('');
  const [readingDate, setReadingDate] = useState(new Date().toISOString().split('T')[0]);
  const [dipMm, setDipMm] = useState('');
  const [waterDipMm, setWaterDipMm] = useState('0');
  const [dipRemarks, setDipRemarks] = useState('');
  const [readingSource, setReadingSource] = useState<'MANUAL_DIP' | 'ATG_AUTOMATED'>('MANUAL_DIP');
  const [dipPreview, setDipPreview] = useState<{
    convertedVolumeLiters: number;
    hasCalibrationChart: boolean;
  } | null>(null);
  const [dipSubmitting, setDipSubmitting] = useState(false);

  // Reconcile Modal State
  const [reconcileReading, setReconcileReading] = useState<TankDipReading | null>(null);
  const [reconciling, setReconciling] = useState(false);

  // Adjustment Modal State
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjTankId, setAdjTankId] = useState('');
  const [adjType, setAdjType] = useState<'GAIN' | 'LOSS'>('LOSS');
  const [adjVolume, setAdjVolume] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjSubmitting, setAdjSubmitting] = useState(false);

  // Ledger Filter
  const [ledgerFilterTank, setLedgerFilterTank] = useState('');

  const loadData = useCallback(async (force = false, signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError(null);

      const [summaryRes, tankRes, dipRes, adjRes] = await Promise.all([
        api.get<TankStockSummary[]>('/stock/summary', { force, signal }),
        api.get<Tank[]>('/tanks', { force, signal }),
        api.get<TankDipReading[]>('/stock/dip-readings', { force, signal }),
        api.get<StockAdjustment[]>('/stock/adjustments', { force, signal })
      ]);

      if (signal?.aborted) return;
      setSummaries(summaryRes || []);
      setTanks(tankRes || []);
      if (tankRes && tankRes.length > 0 && !selectedTankId) {
        setSelectedTankId(tankRes[0].id);
        setAdjTankId(tankRes[0].id);
      }
      setDipReadings(dipRes || []);
      setAdjustments(adjRes || []);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load stock inventory data');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedTankId]);

  useEffect(() => {
    const controller = new AbortController();
    loadData(false, controller.signal);
    return () => controller.abort();
  }, []);

  // Lazy-load stock ledger only when user opens Stock Log tab
  useEffect(() => {
    if (activeTab !== 'ledger') return;
    const controller = new AbortController();
    api
      .get<{ entries: StockLedgerEntry[] }>('/stock/ledger?limit=50', { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setLedgerEntries(res?.entries || []);
      })
      .catch((err) => {
        if (!isAbortError(err)) console.error('Failed to load stock ledger', err);
      });
    return () => controller.abort();
  }, [activeTab]);

  // Live DIP calibration preview calculation
  useEffect(() => {
    const calcPreview = async () => {
      const parsedMm = parseFloat(dipMm);
      if (!selectedTankId || isNaN(parsedMm) || parsedMm < 0) {
        setDipPreview(null);
        return;
      }

      try {
        const res = await api.post<{ convertedVolumeLiters: number; hasCalibrationChart: boolean }>(
          `/stock/tanks/${selectedTankId}/calibrate-dip`,
          { dipMm: parsedMm }
        );
        setDipPreview({
          convertedVolumeLiters: res.convertedVolumeLiters,
          hasCalibrationChart: res.hasCalibrationChart
        });
      } catch (err) {
        setDipPreview(null);
      }
    };

    const timer = setTimeout(calcPreview, 250);
    return () => clearTimeout(timer);
  }, [selectedTankId, dipMm]);

  // Submit DIP Reading
  const handleRecordDip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTankId || !dipMm) return;

    try {
      setDipSubmitting(true);
      await api.post('/stock/dip-readings', {
        tankId: selectedTankId,
        readingDate,
        dipMm: parseFloat(dipMm),
        waterDipMm: parseFloat(waterDipMm) || 0,
        readingSource,
        remarks: dipRemarks || undefined
      });

      setDipModalOpen(false);
      setDipMm('');
      setDipRemarks('');
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to save DIP reading');
    } finally {
      setDipSubmitting(false);
    }
  };

  // Reconcile DIP variance with physical tank stock
  const handleApplyReconciliation = async () => {
    if (!reconcileReading) return;

    try {
      setReconciling(true);
      await api.post(`/stock/dip-readings/${reconcileReading.id}/reconcile`);
      setReconcileReading(null);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to apply physical stock reconciliation');
    } finally {
      setReconciling(false);
    }
  };

  // Submit Stock Adjustment Request
  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTankId || !adjVolume || !adjReason) return;

    try {
      setAdjSubmitting(true);
      await api.post('/stock/adjustments', {
        tankId: adjTankId,
        adjustmentType: adjType,
        volumeLiters: parseFloat(adjVolume),
        reason: adjReason
      });

      setAdjModalOpen(false);
      setAdjVolume('');
      setAdjReason('');
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to submit adjustment request');
    } finally {
      setAdjSubmitting(false);
    }
  };

  // Approve Stock Adjustment
  const handleApproveAdjustment = async (id: string) => {
    if (!confirm('Are you sure you want to approve this stock adjustment? Tank inventory will be updated immediately.')) {
      return;
    }

    try {
      await api.post(`/stock/adjustments/${id}/approve`);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to approve adjustment');
    }
  };

  const filteredLedger = useMemo(
    () => (ledgerFilterTank ? ledgerEntries.filter((e) => e.tankId === ledgerFilterTank) : ledgerEntries),
    [ledgerEntries, ledgerFilterTank]
  );

  if (loading && summaries.length === 0) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243447] tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-[#193653]" />
            Stock & Tanker Deliveries
          </h1>
          <p className="text-xs text-[#718096] mt-1">
            Check underground tank fuel, DIP readings, tanker purchases, and suppliers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => loadData(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={() => setAdjModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <Sliders className="w-3.5 h-3.5 text-[#C18428]" />
            Adjust Stock
          </button>

          <button
            onClick={() => setDipModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#193653] hover:bg-[#315B80] rounded-lg transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add DIP Check
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. REAL-TIME TANK CAPACITY & ALERTS GAUGE CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaries.map((tank) => {
          const colorHex = tank.fuelType?.colorHex || '#0284c7';
          return (
            <div
              key={tank.tankId}
              className={`p-4 rounded-xl border bg-white shadow-xs transition-all relative overflow-hidden ${
                tank.isLowStock
                  ? 'border-rose-300 ring-2 ring-rose-100'
                  : 'border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div
                className="absolute top-0 left-0 right-0 h-1"
                style={{ backgroundColor: colorHex }}
              />

              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tank.identifier}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 leading-tight mt-0.5">
                    {tank.tankName}
                  </h3>
                  <span className="text-[11px] font-medium text-slate-500">
                    {tank.fuelType?.name || 'Fuel'}
                  </span>
                </div>

                {tank.isLowStock ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                    <AlertTriangle className="w-3 h-3" />
                    Low Stock
                  </span>
                ) : (
                  <span className="text-xs font-mono font-bold text-slate-700">
                    {tank.fillPercentage.toFixed(1)}%
                  </span>
                )}
              </div>

              {/* Progress Fill Bar */}
              <div className="mt-3.5 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    tank.isLowStock ? 'bg-rose-500' : 'bg-sky-600'
                  }`}
                  style={{ width: `${Math.min(tank.fillPercentage, 100)}%` }}
                />
              </div>

              {/* Volume Numbers */}
              <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400">Current Stock</span>
                  <p className="font-mono font-bold text-slate-900">
                    {tank.currentStockLiters.toLocaleString('en-IN')} L
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400">Deadstock Min</span>
                  <p className="font-mono font-medium text-rose-600">
                    {tank.minimumStockLiters.toLocaleString('en-IN')} L
                  </p>
                </div>
              </div>

              {tank.latestDipReading && (
                <div className="mt-2 text-[10px] text-slate-500 flex items-center justify-between">
                  <span>Last DIP: {tank.latestDipReading.dipMm}mm</span>
                  <span
                    className={
                      tank.stockVariance >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'
                    }
                  >
                    Δ {tank.stockVariance >= 0 ? `+${tank.stockVariance}` : tank.stockVariance} L
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto scroll-touch">
        <nav className="flex space-x-5 min-w-max">
          <button
            onClick={() => setActiveTab('matrix')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'matrix'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Fuel Stock
          </button>

          <button
            onClick={() => setActiveTab('dip')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'dip'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            DIP Check ({dipReadings.length})
          </button>

          <button
            onClick={() => setActiveTab('purchases')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'purchases'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Tanker Bills
          </button>

          <button
            onClick={() => setActiveTab('suppliers')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'suppliers'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Suppliers
          </button>

          <button
            onClick={() => setActiveTab('ledger')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'ledger'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Stock Log
          </button>

          <button
            onClick={() => setActiveTab('adjustments')}
            className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'adjustments'
                ? 'border-[#193653] text-[#193653]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Adjust Stock ({adjustments.length})
          </button>
        </nav>
      </div>

      {/* COMBINED TAB: TANKER PURCHASES */}
      {activeTab === 'purchases' && (
        <Suspense fallback={<CardSkeleton count={2} />}>
          <PurchasesPage />
        </Suspense>
      )}

      {/* COMBINED TAB: OMC SUPPLIERS */}
      {activeTab === 'suppliers' && (
        <Suspense fallback={<CardSkeleton count={2} />}>
          <SuppliersPage />
        </Suspense>
      )}

      {/* TAB 1: DAILY STOCK RECONCILIATION MATRIX */}
      {activeTab === 'matrix' && (
        <div className="space-y-4">
          {/* Formula Rule Banner */}
          <div className="p-3 bg-sky-50/70 border border-sky-100 rounded-xl text-sky-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold uppercase tracking-wider text-[10px] bg-sky-200/70 text-sky-800 px-1.5 py-0.5 rounded">
                Formula
              </span>
              <span className="font-medium">
                Expected Closing Stock = Opening Stock + Confirmed Purchases − Net Fuel Dispensed + Approved Adjustments
              </span>
            </div>
            <span className="text-[11px] text-sky-700">Stock movements sourced from immutable ledger</span>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Tank / Fuel</th>
                    <th className="py-3 px-4 text-right">Opening Stock</th>
                    <th className="py-3 px-4 text-right">Purchases (+)</th>
                    <th className="py-3 px-4 text-right">Net Sold (−)</th>
                    <th className="py-3 px-4 text-right">Adjustments (±)</th>
                    <th className="py-3 px-4 text-right bg-slate-50">Expected Closing</th>
                    <th className="py-3 px-4 text-right">Physical DIP Stock</th>
                    <th className="py-3 px-4 text-right">Variance (Δ)</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {summaries.map((row) => {
                    const isBalanced = Math.abs(row.stockVariance) < 0.001;
                    const isSurplus = row.stockVariance > 0;
                    return (
                      <tr key={row.tankId} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{row.identifier}</div>
                          <div className="text-[11px] text-slate-500">{row.fuelType?.name}</div>
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {row.openingStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-emerald-600 font-medium">
                          +{row.purchasedQuantity.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-rose-600 font-medium">
                          −{row.netFuelSold.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-amber-600">
                          {row.approvedAdjustments >= 0 ? '+' : ''}
                          {row.approvedAdjustments.toFixed(2)} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 bg-slate-50/50">
                          {row.expectedClosingStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-sky-700">
                          {row.actualPhysicalStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold">
                          <span
                            className={
                              isBalanced
                                ? 'text-slate-500'
                                : isSurplus
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }
                          >
                            {isSurplus ? `+${row.stockVariance.toFixed(2)}` : row.stockVariance.toFixed(2)} L
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center">
                          {isBalanced ? (
                            <Badge variant="success">Balanced</Badge>
                          ) : isSurplus ? (
                            <Badge variant="info">Surplus</Badge>
                          ) : (
                            <Badge variant="warning">Shortage</Badge>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          {row.latestDipReading && !row.latestDipReading.isAdjustmentApplied && (
                            <button
                              onClick={() => setReconcileReading(row.latestDipReading!)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md border border-sky-200 transition-colors"
                            >
                              Reconcile
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PHYSICAL TANK DIP READINGS */}
      {activeTab === 'dip' && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Tank DIP Physical Calibration Audit History
            </h3>
            <button
              onClick={() => setDipModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New DIP Reading
            </button>
          </div>

          {dipReadings.length === 0 ? (
            <EmptyState
              icon={Calculator}
              title="No DIP readings recorded yet"
              description="Record daily tank DIP measurements to audit physical volume against the stock ledger."
              actionText="Record Today's DIP"
              onAction={() => setDipModalOpen(true)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Tank</th>
                    <th className="py-3 px-4">DIP (mm)</th>
                    <th className="py-3 px-4 text-right">Physical Volume</th>
                    <th className="py-3 px-4 text-right">Book Expected</th>
                    <th className="py-3 px-4 text-right">Variance</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Auditor</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {dipReadings.map((reading) => {
                    const variance = Number(reading.varianceLiters);
                    return (
                      <tr key={reading.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono text-slate-500">
                          {new Date(reading.readingDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric'
                          })}
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900">{reading.tank?.identifier}</span>
                          <span className="text-[11px] text-slate-500 block">
                            {reading.tank?.fuelType?.name}
                          </span>
                        </td>

                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          {reading.dipMm} mm
                          {reading.waterDipMm ? (
                            <span className="text-[10px] text-sky-600 block">
                              Water: {reading.waterDipMm} mm
                            </span>
                          ) : null}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-sky-700">
                          {Number(reading.actualPhysicalStock).toLocaleString('en-IN', {
                            minimumFractionDigits: 2
                          })}{' '}
                          L
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {Number(reading.expectedClosingStock).toLocaleString('en-IN', {
                            minimumFractionDigits: 2
                          })}{' '}
                          L
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold">
                          <span className={variance >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {variance >= 0 ? `+${variance.toFixed(2)}` : variance.toFixed(2)} L
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {reading.readingSource}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-slate-600">
                          {reading.enteredBy?.fullName || 'Attendant'}
                        </td>

                        <td className="py-3 px-4">
                          {reading.isAdjustmentApplied ? (
                            <Badge variant="success">Reconciled</Badge>
                          ) : (
                            <Badge variant="warning">Audit Recorded</Badge>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          {!reading.isAdjustmentApplied && (
                            <button
                              onClick={() => setReconcileReading(reading)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors"
                            >
                              Reconcile
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STOCK MOVEMENT LEDGER (SOURCE OF TRUTH) */}
      {activeTab === 'ledger' && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Stock Movements Ledger
              </h3>
              <p className="text-[11px] text-slate-400">
                Single source of truth recording every drop of fuel decanted, dispensed, or audited
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={ledgerFilterTank}
                onChange={(e) => setLedgerFilterTank(e.target.value)}
                className="text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50/50 text-slate-700"
              >
                <option value="">All Fuel Tanks</option>
                {tanks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.identifier} ({t.name})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Date / Time</th>
                  <th className="py-3 px-4">Tank</th>
                  <th className="py-3 px-4">Movement Type</th>
                  <th className="py-3 px-4 text-right">Quantity In (+)</th>
                  <th className="py-3 px-4 text-right">Quantity Out (−)</th>
                  <th className="py-3 px-4 text-right">Balance After</th>
                  <th className="py-3 px-4">Description / Reference</th>
                  <th className="py-3 px-4">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                      {new Date(entry.transactionDate).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800">{entry.tank?.identifier}</span>
                      <span className="text-[10px] text-slate-400 block">{entry.fuelType?.name}</span>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                          entry.transactionType === 'PURCHASE_RECEIPT'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : entry.transactionType === 'SALES_DISPENSED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : entry.transactionType === 'DIP_RECONCILIATION'
                            ? 'bg-sky-50 text-sky-700 border border-sky-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {entry.transactionType}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-right font-mono text-emerald-600 font-semibold">
                      {Number(entry.quantityIn) > 0
                        ? `+${Number(entry.quantityIn).toLocaleString('en-IN', {
                            minimumFractionDigits: 2
                          })} L`
                        : '—'}
                    </td>

                    <td className="py-3 px-4 text-right font-mono text-rose-600 font-semibold">
                      {Number(entry.quantityOut) > 0
                        ? `−${Number(entry.quantityOut).toLocaleString('en-IN', {
                            minimumFractionDigits: 2
                          })} L`
                        : '—'}
                    </td>

                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {Number(entry.balanceAfter).toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {entry.description}
                    </td>

                    <td className="py-3 px-4 text-slate-500 text-[11px]">
                      {entry.recordedBy?.fullName || 'System'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: APPROVED ADJUSTMENTS */}
      {activeTab === 'adjustments' && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Stock Correction & Calibration Adjustments
            </h3>
            <button
              onClick={() => setAdjModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New Adjustment Request
            </button>
          </div>

          {adjustments.length === 0 ? (
            <EmptyState
              icon={Sliders}
              title="No adjustments requested"
              description="Submit requests for evaporation, calibration test returns, or density corrections."
              actionText="Request Adjustment"
              onAction={() => setAdjModalOpen(true)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Tank</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Volume</th>
                    <th className="py-3 px-4">Reason / Justification</th>
                    <th className="py-3 px-4">Requested By</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {adjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-mono text-slate-500">
                        {new Date(adj.createdAt).toLocaleDateString('en-IN')}
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-900">
                        {adj.tank?.identifier}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            adj.adjustmentType === 'GAIN'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {adj.adjustmentType}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {Number(adj.volumeLiters).toFixed(2)} L
                      </td>

                      <td className="py-3 px-4 text-slate-600 max-w-sm truncate">
                        {adj.reason}
                      </td>

                      <td className="py-3 px-4 text-slate-500">
                        {adj.requestedBy?.fullName}
                      </td>

                      <td className="py-3 px-4">
                        {adj.status === 'APPROVED' ? (
                          <Badge variant="success">Approved</Badge>
                        ) : adj.status === 'REJECTED' ? (
                          <Badge variant="danger">Rejected</Badge>
                        ) : (
                          <Badge variant="warning">Pending Approval</Badge>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {adj.status === 'PENDING_APPROVAL' && (
                          <button
                            onClick={() => handleApproveAdjustment(adj.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md border border-emerald-200 transition-colors"
                          >
                            Approve
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: RECORD DIP MEASUREMENT */}
      <Modal
        isOpen={dipModalOpen}
        onClose={() => setDipModalOpen(false)}
        title="Record Daily Tank DIP Measurement"
      >
        <form onSubmit={handleRecordDip} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Fuel Tank *
              </label>
              <select
                value={selectedTankId}
                onChange={(e) => setSelectedTankId(e.target.value)}
                required
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                {tanks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.identifier} – {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Audit Date *
              </label>
              <input
                type="date"
                value={readingDate}
                onChange={(e) => setReadingDate(e.target.value)}
                required
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                DIP Level (mm) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="e.g. 1500"
                value={dipMm}
                onChange={(e) => setDipMm(e.target.value)}
                required
                className="w-full text-sm font-mono font-bold px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Water Paste Dip (mm)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="0"
                value={waterDipMm}
                onChange={(e) => setWaterDipMm(e.target.value)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Live Calibration Calculation Preview */}
          {dipPreview && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl space-y-1 text-xs">
              <div className="flex items-center justify-between text-sky-900 font-semibold">
                <span>Calculated Physical Volume:</span>
                <span className="font-mono text-base font-bold text-sky-700">
                  {dipPreview.convertedVolumeLiters.toLocaleString('en-IN')} L
                </span>
              </div>
              <p className="text-[11px] text-sky-700">
                {dipPreview.hasCalibrationChart
                  ? '✓ Converted via non-linear piecewise DIP calibration chart'
                  : '⚠ Standard linear fallback (calibration chart pending)'}
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Measurement Source
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center gap-2 p-2.5 border rounded-lg cursor-pointer hover:bg-slate-50 border-sky-600 bg-sky-50/30">
                <input
                  type="radio"
                  name="readingSource"
                  checked={readingSource === 'MANUAL_DIP'}
                  onChange={() => setReadingSource('MANUAL_DIP')}
                />
                <span className="font-semibold text-slate-800">Manual Tape Dip</span>
              </label>

              <label className="flex items-center gap-2 p-2.5 border rounded-lg cursor-pointer hover:bg-slate-50 border-slate-200">
                <input
                  type="radio"
                  name="readingSource"
                  checked={readingSource === 'ATG_AUTOMATED'}
                  onChange={() => setReadingSource('ATG_AUTOMATED')}
                />
                <span className="font-medium text-slate-700">ATG Sensor (Probe)</span>
              </label>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              ATG architecture ready for future electronic tank probe integration.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Remarks / Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Routine morning dip check before tanker decantation"
              value={dipRemarks}
              onChange={(e) => setDipRemarks(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setDipModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={dipSubmitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
            >
              {dipSubmitting ? 'Saving...' : 'Save DIP Reading'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: RECONCILE CONFIRMATION */}
      <Modal
        isOpen={Boolean(reconcileReading)}
        onClose={() => setReconcileReading(null)}
        title="Confirm Stock Reconciliation"
      >
        {reconcileReading && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600">
              Applying this reconciliation will update the physical tank inventory to match the DIP measurement and record a permanent reconciliation entry in the stock ledger.
            </p>

            <div className="p-3 bg-slate-50 rounded-xl space-y-2 border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Tank:</span>
                <span className="font-bold text-slate-800">{reconcileReading.tank?.identifier} ({reconcileReading.tank?.fuelType?.name})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">DIP Measurement:</span>
                <span className="font-mono font-bold text-slate-800">{reconcileReading.dipMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Converted Physical Volume:</span>
                <span className="font-mono font-bold text-sky-700">{Number(reconcileReading.actualPhysicalStock).toLocaleString('en-IN')} L</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Book Expected Stock:</span>
                <span className="font-mono font-bold text-slate-800">{Number(reconcileReading.expectedClosingStock).toLocaleString('en-IN')} L</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="font-semibold text-slate-700">Variance to be Adjusted:</span>
                <span className={`font-mono font-bold ${Number(reconcileReading.varianceLiters) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {Number(reconcileReading.varianceLiters) >= 0 ? `+${reconcileReading.varianceLiters}` : reconcileReading.varianceLiters} L
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReconcileReading(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyReconciliation}
                disabled={reconciling}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
              >
                {reconciling ? 'Reconciling...' : 'Confirm & Apply'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: REQUEST STOCK ADJUSTMENT */}
      <Modal
        isOpen={adjModalOpen}
        onClose={() => setAdjModalOpen(false)}
        title="Request Stock Correction / Adjustment"
      >
        <form onSubmit={handleCreateAdjustment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Select Tank *
            </label>
            <select
              value={adjTankId}
              onChange={(e) => setAdjTankId(e.target.value)}
              required
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
            >
              {tanks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.identifier} ({t.name})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Adjustment Type *
              </label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as any)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                <option value="LOSS">LOSS (− Decrease stock)</option>
                <option value="GAIN">GAIN (+ Increase stock)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Volume in Litres *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="e.g. 15.00"
                value={adjVolume}
                onChange={(e) => setAdjVolume(e.target.value)}
                required
                className="w-full text-xs font-mono font-bold px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Detailed Reason / Justification *
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Evaporation loss / density temperature compensation / nozzle calibration test return"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              required
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAdjModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjSubmitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
            >
              {adjSubmitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StockPage;

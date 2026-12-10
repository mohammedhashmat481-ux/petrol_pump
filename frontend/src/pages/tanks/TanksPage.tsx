import React, { useState, useEffect } from 'react';
import { Database, Plus, Edit2, RefreshCw, AlertCircle, Droplet, Calculator } from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { Tank, FuelType, TankDipCalibration } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

export const TanksPage: React.FC = () => {
  const [tanks, setTanks] = useState<Tank[]>([]);
  const [fuels, setFuels] = useState<FuelType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tank Modal State
  const [tankModalOpen, setTankModalOpen] = useState(false);
  const [editingTank, setEditingTank] = useState<Tank | null>(null);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [fuelTypeId, setFuelTypeId] = useState('');
  const [capacityLiters, setCapacityLiters] = useState('');
  const [minimumStockLiters, setMinimumStockLiters] = useState('');
  const [currentStockLiters, setCurrentStockLiters] = useState('');
  const [dipChartRows, setDipChartRows] = useState<TankDipCalibration[]>([
    { dipMm: 100, volumeLiters: 800 },
    { dipMm: 500, volumeLiters: 5000 },
    { dipMm: 1000, volumeLiters: 11000 },
    { dipMm: 1500, volumeLiters: 17000 },
    { dipMm: 1900, volumeLiters: 20000 }
  ]);

  // DIP Calculator State
  const [calcModalOpen, setCalcModalOpen] = useState(false);
  const [calcTank, setCalcTank] = useState<Tank | null>(null);
  const [inputDipMm, setInputDipMm] = useState('');
  const [computedVolume, setComputedVolume] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const fetchData = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [tankData, fuelData] = await Promise.all([
        api.get<Tank[]>('/tanks', { force, signal }),
        api.get<FuelType[]>('/fuels', { force, signal })
      ]);
      if (signal?.aborted) return;
      setTanks(tankData);
      setFuels(fuelData);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load tanks.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchData(false, controller.signal);
    return () => controller.abort();
  }, []);

  const openAddTankModal = () => {
    setEditingTank(null);
    setName(`Underground Tank ${tanks.length + 1}`);
    setIdentifier(`T-0${tanks.length + 1}`);
    setFuelTypeId(fuels[0]?.id || '');
    setCapacityLiters('20000');
    setMinimumStockLiters('1500');
    setCurrentStockLiters('15000');
    setTankModalOpen(true);
  };

  const openEditTankModal = (t: Tank) => {
    setEditingTank(t);
    setName(t.name);
    setIdentifier(t.identifier);
    setFuelTypeId(t.fuelTypeId);
    setCapacityLiters(t.capacityLiters.toString());
    setMinimumStockLiters(t.minimumStockLiters.toString());
    setCurrentStockLiters(t.currentStockLiters.toString());
    if (t.dipCalibrationChart && Array.isArray(t.dipCalibrationChart)) {
      setDipChartRows(t.dipCalibrationChart);
    }
    setTankModalOpen(true);
  };

  const handleSaveTank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name,
        identifier,
        fuelTypeId,
        capacityLiters: parseFloat(capacityLiters),
        minimumStockLiters: parseFloat(minimumStockLiters),
        currentStockLiters: parseFloat(currentStockLiters || '0'),
        status: 'ACTIVE',
        dipCalibrationChart: dipChartRows
      };

      if (editingTank) {
        await api.put(`/tanks/${editingTank.id}`, payload);
      } else {
        await api.post('/tanks', payload);
      }
      setTankModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to save tank');
    } finally {
      setSubmitting(false);
    }
  };

  // DIP Calibration Interpolation Calculation
  const calculateDipVolume = (dipMm: number, chart: TankDipCalibration[]): number => {
    if (!chart || chart.length === 0) return 0;
    const sorted = [...chart].sort((a, b) => a.dipMm - b.dipMm);
    if (dipMm <= sorted[0].dipMm) return sorted[0].volumeLiters;
    if (dipMm >= sorted[sorted.length - 1].dipMm) return sorted[sorted.length - 1].volumeLiters;

    for (let i = 0; i < sorted.length - 1; i++) {
      const p1 = sorted[i];
      const p2 = sorted[i + 1];
      if (dipMm >= p1.dipMm && dipMm <= p2.dipMm) {
        const ratio = (dipMm - p1.dipMm) / (p2.dipMm - p1.dipMm);
        return p1.volumeLiters + ratio * (p2.volumeLiters - p1.volumeLiters);
      }
    }
    return 0;
  };

  const handleCalculateDip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcTank || !inputDipMm) return;
    const dip = parseFloat(inputDipMm);
    const chart = (calcTank.dipCalibrationChart as TankDipCalibration[]) || [];
    const vol = calculateDipVolume(dip, chart);
    setComputedVolume(vol);
  };

  if (loading && tanks.length === 0) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Underground Fuel Tanks</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage petrol & diesel tanks, low-fuel alerts, and DIP stick chart
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchData(true)}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
          <button
            onClick={openAddTankModal}
            className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Storage Tank</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* TANKS GRID */}
      {tanks.length === 0 ? (
        <EmptyState
          icon={Database}
          title="No Storage Tanks Found"
          description="Click above to add a dynamic underground fuel storage tank."
          actionText="Add Tank"
          onAction={openAddTankModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {tanks.map((tank) => {
            const cap = Number(tank.capacityLiters);
            const cur = Number(tank.currentStockLiters);
            const min = Number(tank.minimumStockLiters);
            const fillPct = cap > 0 ? (cur / cap) * 100 : 0;
            const isLowStock = cur <= min;

            return (
              <div
                key={tank.id}
                className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between"
              >
                <div className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900 font-mono">
                          {tank.identifier}
                        </span>
                        <h3 className="text-sm font-bold text-slate-800">{tank.name}</h3>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: tank.fuelType?.colorHex || '#0284c7' }}
                        />
                        <span className="text-xs font-semibold text-slate-600">
                          {tank.fuelType?.name || 'Fuel Product'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Badge variant={isLowStock ? 'danger' : 'success'}>
                        {isLowStock ? 'Low Stock Warning' : tank.status}
                      </Badge>
                      <button
                        onClick={() => openEditTankModal(tank)}
                        className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                        title="Edit Tank Details"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Stock Level Bar */}
                  <div className="mt-5">
                    <div className="flex items-baseline justify-between mb-1.5">
                      <div>
                        <span className="text-2xl font-black text-slate-800">
                          {cur.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </span>
                        <span className="text-xs text-slate-500 ml-1">Liters</span>
                      </div>
                      <span className="text-xs font-bold text-slate-700">
                        {fillPct.toFixed(1)}% Fill
                      </span>
                    </div>

                    <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden p-0.5 border border-slate-200/60">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLowStock
                            ? 'bg-rose-500'
                            : tank.fuelType?.code === 'MS'
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(fillPct, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Stock Metrics */}
                  <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-3 rounded-lg border border-slate-100">
                    <div>
                      <span className="text-slate-400">Total Tank Capacity:</span>
                      <div className="font-bold text-slate-700 font-mono">
                        {cap.toLocaleString('en-IN')} L
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400">Deadstock / Minimum:</span>
                      <div className="font-bold text-rose-600 font-mono">
                        {min.toLocaleString('en-IN')} L
                      </div>
                    </div>
                  </div>

                  {/* Connected Nozzles */}
                  <div className="mt-4">
                    <div className="text-[10px] font-semibold uppercase text-slate-400 tracking-wider mb-1.5">
                      Supplied Nozzles ({tank.nozzles?.length || 0})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {tank.nozzles?.map((n: any) => (
                        <span
                          key={n.id}
                          className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[11px] font-medium rounded-md border border-slate-200"
                        >
                          {n.dispenser?.machineNumber}: {n.nozzleNumber}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Card Footer with DIP Calculator button */}
                <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Calibration Points: {Array.isArray(tank.dipCalibrationChart) ? tank.dipCalibrationChart.length : 0}
                  </span>
                  <button
                    onClick={() => {
                      setCalcTank(tank);
                      setInputDipMm('');
                      setComputedVolume(null);
                      setCalcModalOpen(true);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 flex items-center gap-1 transition-colors"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>DIP Volume Tool</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TANK CREATE / EDIT MODAL */}
      <Modal
        isOpen={tankModalOpen}
        onClose={() => setTankModalOpen(false)}
        title={editingTank ? 'Edit Storage Tank' : 'Create New Fuel Storage Tank'}
        subtitle="Specify underground reservoir parameters and calibration curves"
        maxWidth="xl"
      >
        <form onSubmit={handleSaveTank} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tank Identifier *
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. T-01, T-02"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fuel Product *
              </label>
              <select
                required
                value={fuelTypeId}
                onChange={(e) => setFuelTypeId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                {fuels.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tank Name / Description *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Underground Petrol Tank 1"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Total Capacity (L) *
              </label>
              <input
                type="number"
                required
                value={capacityLiters}
                onChange={(e) => setCapacityLiters(e.target.value)}
                placeholder="20000"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Deadstock Level (L) *
              </label>
              <input
                type="number"
                required
                value={minimumStockLiters}
                onChange={(e) => setMinimumStockLiters(e.target.value)}
                placeholder="1500"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Current Stock (L) *
              </label>
              <input
                type="number"
                required
                value={currentStockLiters}
                onChange={(e) => setCurrentStockLiters(e.target.value)}
                placeholder="15000"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          {/* Optional DIP Calibration Rows */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                DIP Calibration Chart (mm to Liters)
              </label>
              <button
                type="button"
                onClick={() => setDipChartRows([...dipChartRows, { dipMm: 0, volumeLiters: 0 }])}
                className="text-[11px] text-sky-600 hover:text-sky-700 font-medium"
              >
                + Add Calibration Point
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1.5 border border-slate-200 rounded-lg p-2 bg-slate-50">
              {dipChartRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400 w-4">{idx + 1}.</span>
                  <input
                    type="number"
                    placeholder="Dip (mm)"
                    value={row.dipMm}
                    onChange={(e) => {
                      const updated = [...dipChartRows];
                      updated[idx].dipMm = parseFloat(e.target.value) || 0;
                      setDipChartRows(updated);
                    }}
                    className="w-1/2 px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
                  />
                  <input
                    type="number"
                    placeholder="Volume (L)"
                    value={row.volumeLiters}
                    onChange={(e) => {
                      const updated = [...dipChartRows];
                      updated[idx].volumeLiters = parseFloat(e.target.value) || 0;
                      setDipChartRows(updated);
                    }}
                    className="w-1/2 px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setDipChartRows(dipChartRows.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700 px-1 text-xs"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setTankModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingTank ? 'Update Tank' : 'Create Tank'}
            </button>
          </div>
        </form>
      </Modal>

      {/* DIP VOLUME INTERPOLATION MODAL */}
      <Modal
        isOpen={calcModalOpen}
        onClose={() => setCalcModalOpen(false)}
        title={`DIP Level Calculator: ${calcTank?.identifier}`}
        subtitle="Interpolates physical dip rod measurement (mm) into volume in liters"
      >
        <form onSubmit={handleCalculateDip} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Physical Dip Measurement (mm) *
            </label>
            <input
              type="number"
              step="1"
              required
              value={inputDipMm}
              onChange={(e) => setInputDipMm(e.target.value)}
              placeholder="e.g. 1250"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-medium shadow-xs"
          >
            Compute Interpolated Volume
          </button>

          {computedVolume !== null && (
            <div className="p-4 bg-sky-50 border border-sky-200 rounded-xl text-center">
              <span className="text-[11px] text-sky-700 uppercase font-semibold">
                Interpolated Physical Stock
              </span>
              <div className="text-2xl font-black text-sky-900 mt-1 font-mono">
                {computedVolume.toFixed(2)} Liters
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Book Stock: {Number(calcTank?.currentStockLiters).toFixed(2)} L | Variance:{' '}
                {(computedVolume - Number(calcTank?.currentStockLiters)).toFixed(2)} L
              </div>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
};

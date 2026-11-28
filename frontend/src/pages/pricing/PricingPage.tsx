import React, { useState, useEffect } from 'react';
import { IndianRupee, RefreshCw, AlertCircle, History, Edit3 } from 'lucide-react';
import { api } from '../../api/client.js';
import { FuelType, FuelPriceHistory } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';

export const PricingPage: React.FC = () => {
  const [fuels, setFuels] = useState<FuelType[]>([]);
  const [history, setHistory] = useState<FuelPriceHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Price Modal State
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [selectedFuel, setSelectedFuel] = useState<FuelType | null>(null);
  const [newPrice, setNewPrice] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [fuelData, historyData] = await Promise.all([
        api.get<FuelType[]>('/fuels'),
        api.get<FuelPriceHistory[]>('/fuels/prices/history')
      ]);
      setFuels(fuelData);
      setHistory(historyData);
    } catch (err: any) {
      setError(err.message || 'Failed to load pricing data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openPriceModal = (fuel: FuelType) => {
    setSelectedFuel(fuel);
    setNewPrice(fuel.currentPrice.toString());
    setReason('');
    setPriceModalOpen(true);
  };

  const handleUpdatePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFuel) return;
    setSubmitting(true);
    try {
      await api.post(`/fuels/${selectedFuel.id}/price`, {
        newPrice: parseFloat(newPrice),
        reason
      });
      setPriceModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to update rate');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-sky-600" />
        <span className="text-xs font-medium">Fetching active fuel rates and history...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Fuel Price Management & History</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administer retail pump pricing for Petrol and Diesel with statutory historical audit tracking
          </p>
        </div>

        <button
          onClick={fetchData}
          className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-xs self-start"
        >
          <RefreshCw className="w-4 h-4 text-slate-400" />
        </button>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* ACTIVE PRODUCT RATES GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {fuels.map((fuel) => (
          <div
            key={fuel.id}
            className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 relative overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full"
                    style={{ backgroundColor: fuel.colorHex }}
                  />
                  <h3 className="text-sm font-bold text-slate-800">{fuel.name}</h3>
                </div>
                <Badge variant={fuel.status === 'ACTIVE' ? 'success' : 'neutral'}>
                  {fuel.code}
                </Badge>
              </div>

              <div className="mt-5">
                <span className="text-[11px] text-slate-400 uppercase font-semibold">
                  Current Retail Rate
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-3xl font-extrabold text-slate-900 font-mono">
                    ₹{Number(fuel.currentPrice).toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">/ Liter</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                <div className="flex justify-between">
                  <span>Permissible Density:</span>
                  <span className="font-mono text-slate-700 font-medium">
                    {Number(fuel.densityMin).toFixed(0)} - {Number(fuel.densityMax).toFixed(0)} kg/m³
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Active Tanks:</span>
                  <span className="font-semibold text-slate-700">{fuel._count?.tanks || 0}</span>
                </div>
              </div>
            </div>

            <div className="mt-5">
              <button
                onClick={() => openPriceModal(fuel)}
                className="w-full py-2 bg-slate-50 hover:bg-sky-50 text-sky-700 hover:text-sky-800 rounded-lg text-xs font-semibold border border-slate-200 hover:border-sky-300 transition-colors flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Adjust Selling Rate</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* PRICE HISTORY AUDIT TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-bold text-slate-800">Historical Price Audit Log</h2>
          </div>
          <span className="text-xs text-slate-400">
            Total Price Actions: {history.length}
          </span>
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={History}
            title="No Price History Available"
            description="Price change records will appear here as soon as rates are updated."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Effective Date/Time</th>
                  <th className="py-3 px-4">Fuel Product</th>
                  <th className="py-3 px-4">Old Price</th>
                  <th className="py-3 px-4">New Price</th>
                  <th className="py-3 px-4">Price Delta</th>
                  <th className="py-3 px-4">Changed By</th>
                  <th className="py-3 px-4">Reason / Authority Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {history.map((record) => {
                  const delta = Number(record.newPrice) - Number(record.oldPrice);
                  return (
                    <tr key={record.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {new Date(record.effectiveTime || record.effectiveAt || record.createdAt).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: record.fuelType?.colorHex || '#0284c7' }}
                          />
                          {record.fuelType?.name} ({record.fuelType?.code})
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        ₹{Number(record.oldPrice).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        ₹{Number(record.newPrice).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            delta > 0
                              ? 'bg-rose-50 text-rose-700'
                              : delta < 0
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {delta > 0 ? `+₹${delta.toFixed(2)}` : delta < 0 ? `-₹${Math.abs(delta).toFixed(2)}` : '₹0.00'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {record.updatedBy?.fullName || 'Station Admin'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 truncate max-w-sm">
                        {record.reason || 'Routine OMC price update'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* RATE ADJUSTMENT MODAL */}
      <Modal
        isOpen={priceModalOpen}
        onClose={() => setPriceModalOpen(false)}
        title={`Adjust Selling Price: ${selectedFuel?.name}`}
        subtitle="This price will instantly apply to all connected nozzles and shift billing"
      >
        <form onSubmit={handleUpdatePrice} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Pump Rate
            </label>
            <input
              type="text"
              disabled
              value={`₹${selectedFuel ? Number(selectedFuel.currentPrice).toFixed(2) : '--'} / Liter`}
              className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Pump Rate (₹/L) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="e.g. 106.50"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-[#E3E8EF] rounded-lg text-base sm:text-sm font-mono font-bold text-[#243447] focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason / Circular Reference *
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. State VAT revision circular ref: 2026/FIN/4102"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPriceModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Updating...' : 'Publish Rate Change'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

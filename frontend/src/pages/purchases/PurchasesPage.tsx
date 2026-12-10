import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  Plus,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  FileText,
  IndianRupee,
  Layers,
  Clock,
  Eye,
  AlertTriangle,
  Trash2,
  Check
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import {
  PurchaseOrder,
  Supplier,
  FuelType,
  Tank,
  PurchaseStatus
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { TableSkeleton } from '../../components/common/Skeleton.js';

interface ItemFormState {
  fuelTypeId: string;
  tankId: string;
  invoiceQuantity: string;
  actualReceivedQuantity: string;
  purchaseRate: string;
  densityObserved: string;
  temperatureObserved: string;
  chamberNumber: string;
  tankDipBeforeMm: string;
  tankDipAfterMm: string;
  remarks: string;
}

export const PurchasesPage: React.FC = () => {
  const [purchases, setPurchases] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [fuelTypes, setFuelTypes] = useState<FuelType[]>([]);
  const [tanks, setTanks] = useState<Tank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Status Filter
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Create Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().split('T')[0]);
  const [indentNumber, setIndentNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [tankerNumber, setTankerNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [deliveryTime, setDeliveryTime] = useState('');
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState<ItemFormState[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Detail / Approval Cockpit Modal State
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const loadReferences = useCallback(async (signal?: AbortSignal) => {
    try {
      const [suppliersRes, fuelsRes, tanksRes] = await Promise.all([
        api.get<Supplier[]>('/suppliers', { signal }),
        api.get<FuelType[]>('/fuels', { signal }),
        api.get<Tank[]>('/tanks', { signal })
      ]);
      if (signal?.aborted) return;
      setSuppliers(suppliersRes || []);
      if (suppliersRes && suppliersRes.length > 0 && !supplierId) {
        setSupplierId(suppliersRes[0].id);
      }
      setFuelTypes(fuelsRes || []);
      setTanks(tanksRes || []);
    } catch (err) {
      if (isAbortError(err)) return;
      console.error('Failed to load purchase references:', err);
    }
  }, [supplierId]);

  const loadData = useCallback(async (force = false, signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError(null);
      const purchasesRes = await api.get<PurchaseOrder[]>(
        `/purchases${statusFilter ? `?status=${statusFilter}` : ''}`,
        { force, signal }
      );
      if (!signal?.aborted) setPurchases(purchasesRes || []);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load purchase records');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadReferences(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadData(false, controller.signal);
    return () => controller.abort();
  }, [statusFilter]);

  const openCreateModal = () => {
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setIndentNumber(`IND-${Date.now().toString().slice(-4)}`);
    setInvoiceNumber(`INV-OMC-${Date.now().toString().slice(-5)}`);
    setTankerNumber('');
    setDriverName('');
    setDriverPhone('');
    setRemarks('');

    if (fuelTypes.length > 0 && tanks.length > 0) {
      setItems([
        {
          fuelTypeId: fuelTypes[0].id,
          tankId: tanks[0].id,
          invoiceQuantity: '5000',
          actualReceivedQuantity: '4990',
          purchaseRate: fuelTypes[0].currentPrice ? (Number(fuelTypes[0].currentPrice) * 0.94).toFixed(2) : '95.00',
          densityObserved: '740.0',
          temperatureObserved: '28.0',
          chamberNumber: 'Chamber 1',
          tankDipBeforeMm: '1100',
          tankDipAfterMm: '1500',
          remarks: ''
        }
      ]);
    } else {
      setItems([]);
    }

    setCreateModalOpen(true);
  };

  const addItemRow = () => {
    if (fuelTypes.length === 0 || tanks.length === 0) return;
    setItems((prev) => [
      ...prev,
      {
        fuelTypeId: fuelTypes[0].id,
        tankId: tanks[0].id,
        invoiceQuantity: '5000',
        actualReceivedQuantity: '5000',
        purchaseRate: '90.00',
        densityObserved: '830.0',
        temperatureObserved: '28.0',
        chamberNumber: `Chamber ${prev.length + 1}`,
        tankDipBeforeMm: '',
        tankDipAfterMm: '',
        remarks: ''
      }
    ]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateItemRow = (index: number, field: keyof ItemFormState, value: string) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };

      // If fuel type changes, auto-select a matching tank if available
      if (field === 'fuelTypeId') {
        const matchingTank = tanks.find((t) => t.fuelTypeId === value);
        if (matchingTank) {
          copy[index].tankId = matchingTank.id;
        }
      }
      return copy;
    });
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || !invoiceNumber || items.length === 0) return;

    try {
      setSubmitting(true);
      const payload = {
        supplierId,
        purchaseDate,
        indentNumber,
        invoiceNumber,
        tankerNumber,
        driverName: driverName || undefined,
        driverPhone: driverPhone || undefined,
        deliveryTime: deliveryTime ? new Date(deliveryTime).toISOString() : undefined,
        remarks: remarks || undefined,
        status: 'SUBMITTED',
        items: items.map((item) => ({
          fuelTypeId: item.fuelTypeId,
          tankId: item.tankId,
          invoiceQuantity: parseFloat(item.invoiceQuantity),
          actualReceivedQuantity: parseFloat(item.actualReceivedQuantity),
          purchaseRate: parseFloat(item.purchaseRate),
          densityObserved: item.densityObserved ? parseFloat(item.densityObserved) : undefined,
          temperatureObserved: item.temperatureObserved ? parseFloat(item.temperatureObserved) : undefined,
          chamberNumber: item.chamberNumber || undefined,
          tankDipBeforeMm: item.tankDipBeforeMm ? parseFloat(item.tankDipBeforeMm) : undefined,
          tankDipAfterMm: item.tankDipAfterMm ? parseFloat(item.tankDipAfterMm) : undefined,
          remarks: item.remarks || undefined
        }))
      };

      await api.post('/purchases', payload);
      setCreateModalOpen(false);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to record purchase entry');
    } finally {
      setSubmitting(false);
    }
  };

  // Inspect detail
  const handleOpenDetail = async (id: string) => {
    try {
      setDetailLoading(true);
      const data = await api.get<PurchaseOrder>(`/purchases/${id}`);
      setSelectedPurchase(data);
    } catch (err: any) {
      alert(err.message || 'Failed to load purchase details');
    } finally {
      setDetailLoading(false);
    }
  };

  // Verify decantation
  const handleVerify = async (id: string) => {
    try {
      setActionLoading(true);
      await api.post(`/purchases/${id}/verify`);
      handleOpenDetail(id);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to verify decantation');
    } finally {
      setActionLoading(false);
    }
  };

  // Approve purchase & update inventory
  const handleApprove = async (id: string) => {
    if (
      !confirm(
        'Confirming this approval will immediately increment physical fuel tank inventories and create permanent stock ledger receipts. This operation is idempotent and locks the purchase. Proceed?'
      )
    ) {
      return;
    }

    try {
      setActionLoading(true);
      await api.post(`/purchases/${id}/approve`);
      handleOpenDetail(id);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to approve purchase');
    } finally {
      setActionLoading(false);
    }
  };

  // Reject purchase
  const handleReject = async () => {
    if (!selectedPurchase || !rejectionReason) return;

    try {
      setActionLoading(true);
      await api.post(`/purchases/${selectedPurchase.id}/reject`, {
        rejectionReason
      });
      setRejectModalOpen(false);
      setRejectionReason('');
      handleOpenDetail(selectedPurchase.id);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to reject purchase');
    } finally {
      setActionLoading(false);
    }
  };

  // Summary of items in modal
  const totalModalInvoiceQty = items.reduce((acc, i) => acc + (parseFloat(i.invoiceQuantity) || 0), 0);
  const totalModalReceivedQty = items.reduce((acc, i) => acc + (parseFloat(i.actualReceivedQuantity) || 0), 0);
  const totalModalShortage = Math.max(0, totalModalInvoiceQty - totalModalReceivedQty);
  const totalModalAmount = items.reduce(
    (acc, i) => acc + (parseFloat(i.invoiceQuantity) || 0) * (parseFloat(i.purchaseRate) || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-sky-600" />
            Tanker Fuel Bills
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Record fuel tanker deliveries, check DIP & density, and add fuel to tanks
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 shadow-2xs"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="VERIFIED">Verified</option>
            <option value="APPROVED">Approved (Stock Updated)</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <button
            onClick={() => loadData(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Tanker Bill
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Purchases List Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
        {loading && purchases.length === 0 ? (
          <div className="p-4">
            <TableSkeleton rows={5} />
          </div>
        ) : purchases.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No tanker bills found"
            description="Record a tanker bill when fuel arrives at the pump."
            actionText="Add Tanker Bill"
            onAction={openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Date / Invoice</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Tanker / Driver</th>
                  <th className="py-3 px-4 text-right">Invoice Qty</th>
                  <th className="py-3 px-4 text-right">Received Qty</th>
                  <th className="py-3 px-4 text-right">Transit Shortage</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {purchases.map((p) => {
                  const shortage = Number(p.totalShortageQuantity);
                  const isStockDone = p.isStockUpdated;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{p.invoiceNumber}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {new Date(p.purchaseDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric'
                          })}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{p.supplier?.name}</div>
                        <div className="text-[10px] text-slate-400">{p.supplier?.supplierCode}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono font-medium text-slate-800">{p.tankerNumber}</div>
                        <div className="text-[11px] text-slate-500">{p.driverName || 'Driver unassigned'}</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {Number(p.totalInvoiceQuantity).toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {Number(p.totalReceivedQuantity).toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold">
                        {shortage > 0 ? (
                          <span className="text-rose-600">−{shortage.toFixed(2)} L</span>
                        ) : (
                          <span className="text-slate-400">0.00 L</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        ₹{Number(p.totalInvoiceAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-3 px-4 text-center">
                        {p.status === 'APPROVED' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <Check className="w-3 h-3" />
                            Stock Updated
                          </span>
                        ) : p.status === 'VERIFIED' ? (
                          <Badge variant="info">Verified</Badge>
                        ) : p.status === 'SUBMITTED' ? (
                          <Badge variant="warning">Submitted</Badge>
                        ) : p.status === 'REJECTED' ? (
                          <Badge variant="danger">Rejected</Badge>
                        ) : (
                          <Badge variant="neutral">Draft</Badge>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleOpenDetail(p.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md border border-sky-200 transition-colors"
                        >
                          View & Audit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: NEW TANKER DECANTATION ENTRY */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Record OMC Fuel Tanker Decantation"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                OMC / Supplier *
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                required
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Invoice Number *
              </label>
              <input
                type="text"
                placeholder="e.g. INV-IOCL-987654"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                required
                className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Indent / Delivery Note # *
              </label>
              <input
                type="text"
                placeholder="e.g. IND-2026-11-001"
                value={indentNumber}
                onChange={(e) => setIndentNumber(e.target.value)}
                required
                className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanker Registration Number *
              </label>
              <input
                type="text"
                placeholder="e.g. WB-19-JK-4455"
                value={tankerNumber}
                onChange={(e) => setTankerNumber(e.target.value.toUpperCase())}
                required
                className="w-full text-xs font-mono font-bold px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Driver Name
              </label>
              <input
                type="text"
                placeholder="Driver full name"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Driver Phone
              </label>
              <input
                type="text"
                placeholder="+91..."
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* MULTI-COMPARTMENT DECANTATION SECTION */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-600" />
                Decantation Compartments / Products ({items.length})
              </h4>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md border border-sky-200 transition-colors"
              >
                <Plus className="w-3 h-3" />
                Add Compartment
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {items.map((item, idx) => {
                const inv = parseFloat(item.invoiceQuantity) || 0;
                const rec = parseFloat(item.actualReceivedQuantity) || 0;
                const shortage = Math.max(0, inv - rec);
                return (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2 relative"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700">
                        {item.chamberNumber || `Compartment #${idx + 1}`}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Fuel Product *</label>
                        <select
                          value={item.fuelTypeId}
                          onChange={(e) => updateItemRow(idx, 'fuelTypeId', e.target.value)}
                          className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          {fuelTypes.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Target Tank *</label>
                        <select
                          value={item.tankId}
                          onChange={(e) => updateItemRow(idx, 'tankId', e.target.value)}
                          className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          {tanks.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.identifier} – {t.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Invoice Qty (L) *</label>
                        <input
                          type="number"
                          step="0.1"
                          value={item.invoiceQuantity}
                          onChange={(e) => updateItemRow(idx, 'invoiceQuantity', e.target.value)}
                          required
                          className="w-full text-xs font-mono font-bold px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Received Qty (L) *</label>
                        <input
                          type="number"
                          step="0.1"
                          value={item.actualReceivedQuantity}
                          onChange={(e) => updateItemRow(idx, 'actualReceivedQuantity', e.target.value)}
                          required
                          className="w-full text-xs font-mono font-bold px-2 py-1.5 border border-slate-300 rounded text-emerald-700"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      <div>
                        <label className="block text-[10px] text-slate-500">Rate / Litre (₹) *</label>
                        <input
                          type="number"
                          step="0.01"
                          value={item.purchaseRate}
                          onChange={(e) => updateItemRow(idx, 'purchaseRate', e.target.value)}
                          required
                          className="w-full text-xs font-mono px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Observed Density (kg/m³)</label>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="e.g. 742.5"
                          value={item.densityObserved}
                          onChange={(e) => updateItemRow(idx, 'densityObserved', e.target.value)}
                          className="w-full text-xs font-mono px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Temperature (°C)</label>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="e.g. 28.0"
                          value={item.temperatureObserved}
                          onChange={(e) => updateItemRow(idx, 'temperatureObserved', e.target.value)}
                          className="w-full text-xs font-mono px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500">Transit Shortage</label>
                        <div
                          className={`text-xs font-mono font-bold py-1.5 ${
                            shortage > 0 ? 'text-rose-600' : 'text-slate-400'
                          }`}
                        >
                          {shortage > 0 ? `−${shortage.toFixed(2)} L` : '0.00 L'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* TOTALS SUMMARY BANNER */}
          <div className="p-3 bg-slate-100 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <span className="text-slate-500 text-[10px]">Total Billed:</span>
              <p className="font-mono font-bold text-slate-900">
                {totalModalInvoiceQty.toLocaleString('en-IN')} L
              </p>
            </div>
            <div>
              <span className="text-slate-500 text-[10px]">Total Received:</span>
              <p className="font-mono font-bold text-emerald-700">
                {totalModalReceivedQty.toLocaleString('en-IN')} L
              </p>
            </div>
            <div>
              <span className="text-slate-500 text-[10px]">Total Shortage:</span>
              <p className={`font-mono font-bold ${totalModalShortage > 0 ? 'text-rose-600' : 'text-slate-500'}`}>
                {totalModalShortage > 0 ? `−${totalModalShortage.toFixed(2)} L` : '0.00 L'}
              </p>
            </div>
            <div>
              <span className="text-slate-500 text-[10px]">Invoice Amount:</span>
              <p className="font-mono font-bold text-slate-900">
                ₹{totalModalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              General Remarks / Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Morning decantation completed smoothly, hydrometer checked"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
            >
              {submitting ? 'Saving Decantation...' : 'Submit Decantation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: PURCHASE AUDIT & APPROVAL COCKPIT */}
      <Modal
        isOpen={Boolean(selectedPurchase)}
        onClose={() => setSelectedPurchase(null)}
        title="Purchase & Decantation Audit Cockpit"
      >
        {selectedPurchase && (
          <div className="space-y-4 text-xs">
            {/* Header info */}
            <div className="p-3 bg-slate-50 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-3 border border-slate-200">
              <div>
                <span className="text-slate-400 text-[10px]">Invoice & Indent</span>
                <p className="font-bold text-slate-900">{selectedPurchase.invoiceNumber}</p>
                <p className="text-[10px] font-mono text-slate-500">{selectedPurchase.indentNumber}</p>
              </div>

              <div>
                <span className="text-slate-400 text-[10px]">Supplier (OMC)</span>
                <p className="font-bold text-slate-900">{selectedPurchase.supplier?.name}</p>
                <p className="text-[10px] text-slate-500">{selectedPurchase.supplier?.supplierCode}</p>
              </div>

              <div>
                <span className="text-slate-400 text-[10px]">Tanker & Driver</span>
                <p className="font-mono font-bold text-slate-900">{selectedPurchase.tankerNumber}</p>
                <p className="text-[10px] text-slate-500">{selectedPurchase.driverName || 'Driver N/A'}</p>
              </div>

              <div>
                <span className="text-slate-400 text-[10px]">Status</span>
                <div className="mt-0.5">
                  <Badge
                    variant={
                      selectedPurchase.status === 'APPROVED'
                        ? 'success'
                        : selectedPurchase.status === 'VERIFIED'
                        ? 'info'
                        : selectedPurchase.status === 'REJECTED'
                        ? 'danger'
                        : 'warning'
                    }
                  >
                    {selectedPurchase.status}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Compartments Breakdown */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                Decanted Compartments & Shortage Audit
              </h4>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Chamber</th>
                      <th className="py-2.5 px-3">Fuel / Tank</th>
                      <th className="py-2.5 px-3 text-right">Invoice Qty</th>
                      <th className="py-2.5 px-3 text-right">Received Qty</th>
                      <th className="py-2.5 px-3 text-right">Shortage</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3">Density / Temp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPurchase.items?.map((item) => {
                      const shortage = Number(item.shortageQuantity);
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 px-3 font-semibold text-slate-700">
                            {item.chamberNumber || 'Chamber'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-900">{item.fuelType?.name}</span>
                            <span className="text-[10px] text-slate-400 block">
                              Tank: {item.tank?.identifier}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                            {Number(item.invoiceQuantity).toLocaleString('en-IN')} L
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                            {Number(item.actualReceivedQuantity).toLocaleString('en-IN')} L
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">
                            {shortage > 0 ? (
                              <span className="text-rose-600">−{shortage.toFixed(2)} L</span>
                            ) : (
                              <span className="text-slate-400">0.00 L</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{Number(item.purchaseRate).toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 text-[11px]">
                            {item.densityObserved ? `${item.densityObserved} kg/m³` : '—'}
                            {item.temperatureObserved ? ` / ${item.temperatureObserved}°C` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Total Audit Summary Banner */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-slate-400 text-[10px]">Total Billed Qty:</span>
                <p className="font-mono font-bold text-slate-900">
                  {Number(selectedPurchase.totalInvoiceQuantity).toLocaleString('en-IN')} L
                </p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px]">Total Decanted:</span>
                <p className="font-mono font-bold text-emerald-700">
                  {Number(selectedPurchase.totalReceivedQuantity).toLocaleString('en-IN')} L
                </p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px]">Net Transit Loss:</span>
                <p
                  className={`font-mono font-bold ${
                    Number(selectedPurchase.totalShortageQuantity) > 0 ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  {Number(selectedPurchase.totalShortageQuantity) > 0
                    ? `−${Number(selectedPurchase.totalShortageQuantity).toFixed(2)} L`
                    : '0.00 L'}
                </p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px]">Gross Invoice Amount:</span>
                <p className="font-mono font-bold text-slate-900">
                  ₹{Number(selectedPurchase.totalInvoiceAmount).toLocaleString('en-IN', {
                    minimumFractionDigits: 2
                  })}
                </p>
              </div>
            </div>

            {/* Approval / Verification Actions */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500">
                {selectedPurchase.status === 'APPROVED' ? (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Stock credited to tanks by {selectedPurchase.approvedBy?.fullName || 'Manager'}
                  </span>
                ) : (
                  <span>Decantation awaiting official management review & stock commit</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedPurchase.status === 'SUBMITTED' && (
                  <button
                    onClick={() => handleVerify(selectedPurchase.id)}
                    disabled={actionLoading}
                    className="px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 transition-colors disabled:opacity-50"
                  >
                    Verify Decantation
                  </button>
                )}

                {(selectedPurchase.status === 'VERIFIED' || selectedPurchase.status === 'SUBMITTED') && (
                  <>
                    <button
                      onClick={() => setRejectModalOpen(true)}
                      disabled={actionLoading}
                      className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 transition-colors disabled:opacity-50"
                    >
                      Reject
                    </button>

                    <button
                      onClick={() => handleApprove(selectedPurchase.id)}
                      disabled={actionLoading}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                    >
                      Approve & Credit Stock
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: REJECTION REASON */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject Fuel Decantation"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600">
            Please provide explicit reasons for rejecting this tanker decantation (e.g. excessive transit shortage beyond OMC allowance, density out of spec, hydrometer discrepancy).
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Rejection Remarks *
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Excessive shortage of 150L exceeds allowable OMC evaporation tolerance"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReject}
              disabled={actionLoading || !rejectionReason}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
            >
              Confirm Rejection
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default PurchasesPage;

import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  RefreshCw,
  AlertCircle,
  Truck,
  Phone,
  Mail,
  MapPin,
  Edit2,
  Trash2
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { Supplier } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

export const SuppliersPage: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSuppliers = async (force = false, signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get<Supplier[]>('/suppliers', { force, signal });
      if (!signal?.aborted) setSuppliers(data || []);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load suppliers');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadSuppliers(false, controller.signal);
    return () => controller.abort();
  }, []);

  const openCreateModal = () => {
    setEditingSupplier(null);
    setName('');
    setSupplierCode(`SUP-${Date.now().toString().slice(-4)}`);
    setContactPerson('');
    setPhone('');
    setEmail('');
    setGstin('');
    setAddress('');
    setModalOpen(true);
  };

  const openEditModal = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setName(supplier.name);
    setSupplierCode(supplier.supplierCode);
    setContactPerson(supplier.contactPerson || '');
    setPhone(supplier.phone || '');
    setEmail(supplier.email || '');
    setGstin(supplier.gstin || '');
    setAddress(supplier.address || '');
    setModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !supplierCode) return;

    try {
      setSubmitting(true);
      const payload = {
        name,
        supplierCode,
        contactPerson: contactPerson || undefined,
        phone: phone || undefined,
        email: email || undefined,
        gstin: gstin || undefined,
        address: address || undefined
      };

      if (editingSupplier) {
        await api.put(`/suppliers/${editingSupplier.id}`, payload);
      } else {
        await api.post('/suppliers', payload);
      }
      setModalOpen(false);
      loadSuppliers();
    } catch (err: any) {
      alert(err.message || 'Failed to save supplier details');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async (id: string) => {
    if (!confirm('Are you sure you want to deactivate this supplier?')) return;

    try {
      await api.delete(`/suppliers/${id}`);
      loadSuppliers();
    } catch (err: any) {
      alert(err.message || 'Failed to deactivate supplier');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-sky-600" />
            Fuel Suppliers
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage BPCL, IOCL, HPCL and other fuel suppliers
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => loadSuppliers(true)}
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
            Add Supplier
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Grid of Supplier Cards */}
      {loading && suppliers.length === 0 ? (
        <CardSkeleton count={3} />
      ) : suppliers.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No suppliers registered"
          description="Register your primary Oil Marketing Company (e.g. IOCL, BPCL, HPCL) or private supplier."
          actionText="Register Supplier"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((supplier) => (
            <div
              key={supplier.id}
              className="p-4 rounded-xl border border-slate-200/80 bg-white shadow-xs hover:border-slate-300 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase text-sky-600 bg-sky-50 px-2 py-0.5 rounded">
                      {supplier.supplierCode}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5 leading-snug">
                      {supplier.name}
                    </h3>
                  </div>

                  <Badge variant={supplier.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {supplier.status}
                  </Badge>
                </div>

                <div className="mt-3.5 space-y-2 text-xs text-slate-600">
                  {supplier.contactPerson && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 font-medium w-16">Contact:</span>
                      <span className="font-semibold text-slate-800">{supplier.contactPerson}</span>
                    </div>
                  )}

                  {supplier.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{supplier.phone}</span>
                    </div>
                  )}

                  {supplier.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{supplier.email}</span>
                    </div>
                  )}

                  {supplier.gstin && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 font-medium w-16">GSTIN:</span>
                      <span className="font-mono text-slate-700">{supplier.gstin}</span>
                    </div>
                  )}

                  {supplier.address && (
                    <div className="flex items-start gap-2 pt-1 text-[11px] text-slate-500">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{supplier.address}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  {supplier._count?.purchases || 0} decantations
                </span>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(supplier)}
                    className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => handleDeactivate(supplier.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CREATE / EDIT SUPPLIER MODAL */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSupplier ? 'Edit Supplier' : 'Register New OMC / Supplier'}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Supplier / OMC Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Indian Oil Corporation Ltd (IOCL)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supplier Code *
              </label>
              <input
                type="text"
                placeholder="e.g. SUP-IOCL-01"
                value={supplierCode}
                onChange={(e) => setSupplierCode(e.target.value)}
                required
                className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN / Tax ID
              </label>
              <input
                type="text"
                placeholder="19AAACI1681G1ZM"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Person
              </label>
              <input
                type="text"
                placeholder="Supply Officer / Terminal Manager"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                placeholder="+91..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address
            </label>
            <input
              type="email"
              placeholder="sales.terminal@indianoil.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Terminal / Depot Address
            </label>
            <textarea
              rows={2}
              placeholder="Depot address, terminal code, city, pin code"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingSupplier ? 'Update Supplier' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default SuppliersPage;

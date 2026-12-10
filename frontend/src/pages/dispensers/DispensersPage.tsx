import React, { useState, useEffect } from 'react';
import { Fuel, Plus, Edit2, CheckCircle2, XCircle, RefreshCw, AlertCircle } from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { DispenserUnit, Nozzle, FuelType, Tank } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

export const DispensersPage: React.FC = () => {
  const [dispensers, setDispensers] = useState<DispenserUnit[]>([]);
  const [fuels, setFuels] = useState<FuelType[]>([]);
  const [tanks, setTanks] = useState<Tank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Machine Modal State
  const [machineModalOpen, setMachineModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<DispenserUnit | null>(null);
  const [machineNumber, setMachineNumber] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  // Nozzle Modal State
  const [nozzleModalOpen, setNozzleModalOpen] = useState(false);
  const [editingNozzle, setEditingNozzle] = useState<Nozzle | null>(null);
  const [selectedDispenserId, setSelectedDispenserId] = useState('');
  const [nozzleNumber, setNozzleNumber] = useState('');
  const [fuelTypeId, setFuelTypeId] = useState('');
  const [tankId, setTankId] = useState('');
  const [meterReading, setMeterReading] = useState('0');

  const [submitting, setSubmitting] = useState(false);

  const fetchData = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [dispenserData, fuelData, tankData] = await Promise.all([
        api.get<DispenserUnit[]>('/dispensers', { force, signal }),
        api.get<FuelType[]>('/fuels', { force, signal }),
        api.get<Tank[]>('/tanks', { force, signal })
      ]);
      if (signal?.aborted) return;
      setDispensers(dispenserData);
      setFuels(fuelData);
      setTanks(tankData);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load dispenser data.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchData(false, controller.signal);
    return () => controller.abort();
  }, []);

  // Save Machine
  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingMachine) {
        await api.put(`/dispensers/${editingMachine.id}`, {
          machineNumber,
          makeModel,
          serialNumber
        });
      } else {
        await api.post('/dispensers', {
          machineNumber,
          makeModel,
          serialNumber,
          status: 'ACTIVE'
        });
      }
      setMachineModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle Machine Status
  const handleToggleMachineStatus = async (id: string) => {
    try {
      await api.patch(`/dispensers/${id}/status`);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle status');
    }
  };

  // Save Nozzle
  const handleSaveNozzle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingNozzle) {
        await api.put(`/dispensers/nozzles/${editingNozzle.id}`, {
          nozzleNumber,
          fuelTypeId,
          tankId,
          currentMeterReading: parseFloat(meterReading)
        });
      } else {
        await api.post('/dispensers/nozzles', {
          dispenserId: selectedDispenserId,
          nozzleNumber,
          fuelTypeId,
          tankId,
          currentMeterReading: parseFloat(meterReading),
          status: 'ACTIVE'
        });
      }
      setNozzleModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to save nozzle');
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle Nozzle Status
  const handleToggleNozzleStatus = async (id: string) => {
    try {
      await api.patch(`/dispensers/nozzles/${id}/status`);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle nozzle status');
    }
  };

  const openAddMachineModal = () => {
    setEditingMachine(null);
    setMachineNumber(`Machine ${dispensers.length + 1}`);
    setMakeModel('Gilbarco Veeder-Root Horizon');
    setSerialNumber('');
    setMachineModalOpen(true);
  };

  const openEditMachineModal = (m: DispenserUnit) => {
    setEditingMachine(m);
    setMachineNumber(m.machineNumber);
    setMakeModel(m.makeModel || '');
    setSerialNumber(m.serialNumber || '');
    setMachineModalOpen(true);
  };

  const openAddNozzleModal = (dispenserId: string) => {
    setEditingNozzle(null);
    setSelectedDispenserId(dispenserId);
    setNozzleNumber('Nozzle 1');
    setFuelTypeId(fuels[0]?.id || '');
    setTankId(tanks[0]?.id || '');
    setMeterReading('0.000');
    setNozzleModalOpen(true);
  };

  const openEditNozzleModal = (n: Nozzle) => {
    setEditingNozzle(n);
    setSelectedDispenserId(n.dispenserId);
    setNozzleNumber(n.nozzleNumber);
    setFuelTypeId(n.fuelTypeId);
    setTankId(n.tankId);
    setMeterReading(n.currentMeterReading.toString());
    setNozzleModalOpen(true);
  };

  if (loading && dispensers.length === 0) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Machines & Nozzles</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Add or edit pump machines, attach nozzles to tanks, and check meter numbers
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
            onClick={openAddMachineModal}
            className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Machine</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* DISPENSERS LIST */}
      {dispensers.length === 0 ? (
        <EmptyState
          icon={Fuel}
          title="No Dispenser Machines Created"
          description="Click the button above to add your first fuel dispensing unit."
          actionText="Add Machine"
          onAction={openAddMachineModal}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {dispensers.map((dispenser) => (
            <div
              key={dispenser.id}
              className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between"
            >
              {/* Card Header */}
              <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-800">{dispenser.machineNumber}</h3>
                    <Badge variant={dispenser.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {dispenser.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {dispenser.makeModel || 'Dispensing Unit'} • S/N:{' '}
                    {dispenser.serialNumber || 'N/A'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleToggleMachineStatus(dispenser.id)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                    title={dispenser.status === 'ACTIVE' ? 'Deactivate Machine' : 'Activate Machine'}
                  >
                    {dispenser.status === 'ACTIVE' ? (
                      <XCircle className="w-4 h-4 text-amber-500" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                  </button>
                  <button
                    onClick={() => openEditMachineModal(dispenser)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                    title="Edit Machine Details"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openAddNozzleModal(dispenser.id)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-sky-600 bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Nozzle</span>
                  </button>
                </div>
              </div>

              {/* Nozzles Grid */}
              <div className="p-5">
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Configured Nozzles ({dispenser.nozzles?.length || 0})
                </div>

                {dispenser.nozzles?.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                    No nozzles configured for this machine yet. Click "Add Nozzle" above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {dispenser.nozzles?.map((nozzle) => (
                      <div
                        key={nozzle.id}
                        className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-white hover:shadow-xs transition-all relative group"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: nozzle.fuelType?.colorHex || '#0284c7' }}
                              />
                              <h4 className="text-xs font-bold text-slate-800">{nozzle.nozzleNumber}</h4>
                            </div>
                            <span className="text-[11px] font-medium text-slate-500">
                              {nozzle.fuelType?.name || 'Fuel'}
                            </span>
                          </div>

                          <Badge variant={nozzle.status === 'ACTIVE' ? 'success' : 'neutral'}>
                            {nozzle.status}
                          </Badge>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-slate-200/60 space-y-1 text-[11px]">
                          <div className="flex items-center justify-between text-slate-500">
                            <span>Connected Tank:</span>
                            <span className="font-semibold text-slate-700">
                              {nozzle.tank?.identifier} ({nozzle.tank?.name})
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-slate-500">
                            <span>Cumulative Meter:</span>
                            <span className="font-mono font-bold text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                              {Number(nozzle.currentMeterReading).toFixed(3)} L
                            </span>
                          </div>
                        </div>

                        {/* Hover Actions */}
                        <div className="mt-2.5 pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                          <button
                            onClick={() => handleToggleNozzleStatus(nozzle.id)}
                            className="text-[10px] text-slate-500 hover:text-slate-800"
                          >
                            {nozzle.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            onClick={() => openEditNozzleModal(nozzle)}
                            className="text-[10px] text-sky-600 hover:text-sky-800 font-medium"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* DISPENSER MACHINE MODAL */}
      <Modal
        isOpen={machineModalOpen}
        onClose={() => setMachineModalOpen(false)}
        title={editingMachine ? 'Edit Dispensing Machine' : 'Add New Dispensing Machine'}
        subtitle="Physical Fuel Dispenser Unit (DU) installed on the forecourt island"
      >
        <form onSubmit={handleSaveMachine} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Machine Number / Name *
            </label>
            <input
              type="text"
              required
              value={machineNumber}
              onChange={(e) => setMachineNumber(e.target.value)}
              placeholder="e.g. Machine 1, DU-01"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Make & Model
            </label>
            <input
              type="text"
              value={makeModel}
              onChange={(e) => setMakeModel(e.target.value)}
              placeholder="e.g. Gilbarco Veeder-Root Horizon 2-Product"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Serial Number (PESO Registered)
            </label>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="e.g. GVR-2026-H1-0981"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setMachineModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingMachine ? 'Update Machine' : 'Create Machine'}
            </button>
          </div>
        </form>
      </Modal>

      {/* NOZZLE MODAL */}
      <Modal
        isOpen={nozzleModalOpen}
        onClose={() => setNozzleModalOpen(false)}
        title={editingNozzle ? 'Edit Nozzle Configuration' : 'Add Nozzle to Machine'}
        subtitle="Dynamic linkage between Dispenser Unit, Fuel Type, and Supply Tank"
      >
        <form onSubmit={handleSaveNozzle} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nozzle Number / Identifier *
            </label>
            <input
              type="text"
              required
              value={nozzleNumber}
              onChange={(e) => setNozzleNumber(e.target.value)}
              placeholder="e.g. Petrol Nozzle 1, Diesel Nozzle 1"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fuel Product *
              </label>
              <select
                required
                value={fuelTypeId}
                onChange={(e) => {
                  setFuelTypeId(e.target.value);
                  // Auto-suggest first matching tank
                  const matchingTank = tanks.find((t) => t.fuelTypeId === e.target.value);
                  if (matchingTank) setTankId(matchingTank.id);
                }}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                {fuels.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Underground Tank *
              </label>
              <select
                required
                value={tankId}
                onChange={(e) => setTankId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              >
                {tanks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.identifier} - {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Initial Cumulative Meter Reading (Liters) *
            </label>
            <input
              type="number"
              step="0.001"
              required
              value={meterReading}
              onChange={(e) => setMeterReading(e.target.value)}
              placeholder="e.g. 12450.350"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Enter the totalizer volume from the mechanical or digital display counter.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setNozzleModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingNozzle ? 'Update Nozzle' : 'Create Nozzle'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

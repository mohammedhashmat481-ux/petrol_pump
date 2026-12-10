import React, { useState, useEffect } from 'react';
import { Clock, Plus, Edit2, RefreshCw, AlertCircle, Moon, Sun, Users } from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { ShiftMaster, User } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';

export const ShiftsPage: React.FC = () => {
  const [shifts, setShifts] = useState<ShiftMaster[]>([]);
  const [employees, setEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Shift Modal State
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftMaster | null>(null);
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('06:00');
  const [endTime, setEndTime] = useState('14:00');
  const [gracePeriod, setGracePeriod] = useState('15');
  const [breakDuration, setBreakDuration] = useState('30');
  const [isOvernight, setIsOvernight] = useState(false);
  const [assignedEmployeeIds, setAssignedEmployeeIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);

  const fetchData = async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [shiftData, userData] = await Promise.all([
        api.get<ShiftMaster[]>('/shifts', { force, signal }),
        api.get<User[]>('/users', { force, signal })
      ]);
      if (signal?.aborted) return;
      setShifts(shiftData);
      setEmployees(userData);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load shifts.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchData(false, controller.signal);
    return () => controller.abort();
  }, []);

  const openAddShiftModal = () => {
    setEditingShift(null);
    setName('');
    setStartTime('06:00');
    setEndTime('14:00');
    setGracePeriod('15');
    setBreakDuration('30');
    setIsOvernight(false);
    setAssignedEmployeeIds([]);
    setShiftModalOpen(true);
  };

  const openEditShiftModal = (shift: ShiftMaster) => {
    setEditingShift(shift);
    setName(shift.name);
    setStartTime(shift.startTime);
    setEndTime(shift.endTime);
    setGracePeriod(shift.gracePeriodMinutes.toString());
    setBreakDuration(shift.breakDurationMinutes.toString());
    setIsOvernight(shift.isOvernight);
    setAssignedEmployeeIds(shift.assignedEmployees?.map((a: any) => a.employee.id) || []);
    setShiftModalOpen(true);
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name,
        startTime,
        endTime,
        gracePeriodMinutes: parseInt(gracePeriod, 10),
        breakDurationMinutes: parseInt(breakDuration, 10),
        isOvernight,
        status: 'ACTIVE',
        assignedEmployeeIds
      };

      if (editingShift) {
        await api.put(`/shifts/${editingShift.id}`, payload);
      } else {
        await api.post('/shifts', payload);
      }

      setShiftModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to save shift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleShiftStatus = async (id: string) => {
    try {
      await api.patch(`/shifts/${id}/status`);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle status');
    }
  };

  const toggleEmployeeSelection = (empId: string) => {
    if (assignedEmployeeIds.includes(empId)) {
      setAssignedEmployeeIds(assignedEmployeeIds.filter((id) => id !== empId));
    } else {
      setAssignedEmployeeIds([...assignedEmployeeIds, empId]);
    }
  };

  if (loading && shifts.length === 0) {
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
          <h1 className="text-xl font-bold text-slate-800">Shifts & Timing</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Set shift hours, night shifts, late allowance, and assign pump workers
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
            onClick={openAddShiftModal}
            className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create Shift</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* SHIFTS GRID */}
      {shifts.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No Shifts Configured"
          description="Click the button above to configure your first operational shift."
          actionText="Create Shift"
          onAction={openAddShiftModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {shifts.map((shift) => (
            <div
              key={shift.id}
              className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between"
            >
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        shift.isOvernight
                          ? 'bg-indigo-50 text-indigo-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {shift.isOvernight ? (
                        <Moon className="w-4 h-4" />
                      ) : (
                        <Sun className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">{shift.name}</h3>
                      {shift.isOvernight && (
                        <span className="text-[10px] text-indigo-600 font-medium">Overnight Shift</span>
                      )}
                    </div>
                  </div>

                  <Badge variant={shift.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {shift.status}
                  </Badge>
                </div>

                {/* Shift Hours */}
                <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-between font-mono">
                  <div>
                    <span className="text-[10px] text-slate-400 block">START TIME</span>
                    <span className="text-sm font-bold text-slate-800">{shift.startTime} IST</span>
                  </div>
                  <span className="text-slate-300">⟶</span>
                  <div>
                    <span className="text-[10px] text-slate-400 block">END TIME</span>
                    <span className="text-sm font-bold text-slate-800">{shift.endTime} IST</span>
                  </div>
                </div>

                {/* Parameters */}
                <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                  <div className="bg-slate-50 p-2 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">Grace Period:</span>
                    <span className="font-semibold text-slate-800">{shift.gracePeriodMinutes} mins</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">Break Duration:</span>
                    <span className="font-semibold text-slate-800">{shift.breakDurationMinutes} mins</span>
                  </div>
                </div>

                {/* Assigned Staff */}
                <div className="mt-4">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span>Assigned Staff ({shift.assignedEmployees?.length || 0})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {shift.assignedEmployees?.length === 0 ? (
                      <span className="text-xs text-slate-400">No staff assigned</span>
                    ) : (
                      shift.assignedEmployees?.map((a: any) => (
                        <span
                          key={a.id}
                          className="px-2 py-0.5 bg-sky-50 text-sky-700 text-[11px] font-medium rounded border border-sky-100"
                        >
                          {a.employee.fullName}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <button
                  onClick={() => handleToggleShiftStatus(shift.id)}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  {shift.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  onClick={() => openEditShiftModal(shift)}
                  className="px-2.5 py-1 text-xs font-medium text-sky-600 hover:text-sky-800 hover:bg-sky-50 rounded-lg transition-colors flex items-center gap-1"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Shift</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SHIFT MODAL */}
      <Modal
        isOpen={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title={editingShift ? 'Edit Shift Schedule' : 'Create Flexible Shift'}
        subtitle="Specify shift hours, overnight parameters, and assign forecourt staff"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveShift} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shift Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning Shift, Night Shift"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Time (24h) *
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                End Time (24h) *
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="isOvernight"
              checked={isOvernight}
              onChange={(e) => setIsOvernight(e.target.checked)}
              className="w-4 h-4 rounded text-sky-600 border-slate-300 focus:ring-sky-500"
            />
            <label htmlFor="isOvernight" className="text-xs font-semibold text-slate-700">
              Overnight Shift (crosses midnight into next calendar day)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Grace Period (Minutes)
              </label>
              <input
                type="number"
                value={gracePeriod}
                onChange={(e) => setGracePeriod(e.target.value)}
                placeholder="15"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Break Duration (Minutes)
              </label>
              <input
                type="number"
                value={breakDuration}
                onChange={(e) => setBreakDuration(e.target.value)}
                placeholder="30"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          {/* Assigned Staff Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Assign Employees to Shift
            </label>
            <div className="max-h-40 overflow-y-auto space-y-1.5 border border-slate-200 rounded-lg p-2.5 bg-slate-50">
              {employees.map((emp) => {
                const isSelected = assignedEmployeeIds.includes(emp.id);
                return (
                  <div
                    key={emp.id}
                    onClick={() => toggleEmployeeSelection(emp.id)}
                    className={`p-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div>
                      <span>{emp.fullName}</span>
                      <span className="text-[10px] text-slate-400 ml-1.5 font-normal">
                        ({emp.role} • {emp.designation})
                      </span>
                    </div>
                    <span className="text-xs">{isSelected ? '✓' : '+'}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShiftModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingShift ? 'Update Shift' : 'Create Shift'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import {
  History,
  Search,
  Filter,
  RefreshCw,
  AlertCircle,
  Eye,
  User,
  Clock,
  Shield,
  FileText
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { AuditLogEntry, AuditLogResponse } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';
import { Pagination } from '../../components/common/Pagination.js';
import { TableSkeleton } from '../../components/common/Skeleton.js';

export const HistoryPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modal inspection
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const loadLogs = useCallback(async (force = false, signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError(null);
      let q = `page=${page}&limit=50`;
      if (search) q += `&search=${encodeURIComponent(search)}`;
      if (entityFilter) q += `&entityName=${encodeURIComponent(entityFilter)}`;
      if (actionFilter) q += `&action=${encodeURIComponent(actionFilter)}`;

      const data = await api.get<AuditLogResponse>(`/reports/history?${q}`, { force, signal });
      if (!signal?.aborted) {
        setLogs(data.logs || []);
        setTotalPages(data.pagination.totalPages || 1);
        setTotalCount(data.pagination.total || 0);
      }
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load historical audit logs');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page, search, entityFilter, actionFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadLogs(false, controller.signal);
    return () => controller.abort();
  }, [page, entityFilter, actionFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (page !== 1) {
      setPage(1);
    } else {
      loadLogs(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <History className="w-6 h-6 text-sky-600" />
            Activity Log
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Search all pump changes, shift approvals, meter edits, and money entries
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => loadLogs(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="p-3 bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs shadow-2xs"
      >
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search action, actor or entity..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <select
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Entities</option>
            <option value="ShiftSession">Shift Session</option>
            <option value="PurchaseOrder">Purchase Order (Decantation)</option>
            <option value="NozzleShiftReading">Nozzle Reading</option>
            <option value="Tank">Tank Inventory</option>
            <option value="FuelPriceHistory">Fuel Price Change</option>
            <option value="Expense">Expense</option>
            <option value="CreditSaleTransaction">Credit Indent</option>
          </select>
        </div>

        <div>
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Actions</option>
            <option value="OPENING_CONFIRMED">Opening Confirmed</option>
            <option value="SHIFT_SUBMIT">Shift Submitted</option>
            <option value="SHIFT_APPROVE">Shift Approved</option>
            <option value="SHIFT_REJECT">Shift Rejected</option>
            <option value="PURCHASE_APPROVED">Purchase Approved</option>
            <option value="PRICE_CHANGE">Price Changed</option>
            <option value="CREATE">Create</option>
            <option value="UPDATE">Update</option>
          </select>
        </div>

        <button
          type="submit"
          className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg text-xs transition-colors shadow-xs"
        >
          Search History
        </button>
      </form>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Audit Log Table */}
      <div className="space-y-0">
        {loading && logs.length === 0 ? (
          <TableSkeleton rows={6} />
        ) : logs.length === 0 ? (
          <div className="bg-white border border-[#E3E8EF] rounded-xl overflow-hidden shadow-xs">
            <EmptyState
              icon={History}
              title="No audit events matched"
              description="Try clearing your search query or changing entity and action filters."
            />
          </div>
        ) : (
          <ResponsiveTable
            data={logs}
            keyExtractor={(log) => log.id}
            columns={[
              {
                key: 'timestamp',
                header: 'Timestamp (IST)',
                render: (log) => (
                  <span className="font-mono text-[11px] text-[#718096] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </span>
                )
              },
              {
                key: 'user',
                header: 'Actor / User',
                render: (log) => (
                  <span className="font-semibold text-[#243447]">
                    {log.user?.fullName || 'System Automated'}
                  </span>
                )
              },
              {
                key: 'role',
                header: 'Role',
                hideOnTablet: true,
                render: (log) => (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-[#243447]">
                    {log.user?.role || 'SYSTEM'}
                  </span>
                )
              },
              {
                key: 'entity',
                header: 'Target Entity',
                render: (log) => <span className="font-mono text-xs text-[#243447]">{log.entityName}</span>
              },
              {
                key: 'action',
                header: 'Action',
                render: (log) => (
                  <span className="font-bold text-[#193653] bg-[#eef3f8] px-2 py-0.5 rounded text-[10px]">
                    {log.action}
                  </span>
                )
              },
              {
                key: 'ip',
                header: 'IP Address',
                hideOnTablet: true,
                render: (log) => (
                  <span className="font-mono text-[11px] text-[#718096]">{log.ipAddress || '127.0.0.1'}</span>
                )
              },
              {
                key: 'details',
                header: 'Details',
                align: 'right',
                render: (log) => (
                  <button
                    type="button"
                    onClick={() => setSelectedLog(log)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#193653] bg-[#eef3f8] hover:bg-[#d5e1ed] rounded-lg border border-[#d5e1ed] transition-colors"
                  >
                    Inspect
                  </button>
                )
              }
            ]}
            renderMobileCard={(log) => (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#243447]">
                      {log.user?.fullName || 'System Automated'}
                    </div>
                    <div className="text-[11px] font-mono text-[#718096] mt-0.5">
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </div>
                  </div>
                  <span className="font-bold text-[#193653] bg-[#eef3f8] px-2 py-0.5 rounded text-[10px] shrink-0">
                    {log.action}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E3E8EF]">
                  <span className="font-mono text-xs text-[#718096]">{log.entityName}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedLog(log)}
                    className="px-3 py-2 min-h-[40px] text-xs font-semibold text-[#193653] bg-[#eef3f8] hover:bg-[#d5e1ed] rounded-lg border border-[#d5e1ed]"
                  >
                    Inspect Details
                  </button>
                </div>
              </div>
            )}
          />
        )}

        {totalCount > 0 && (
          <div className="rounded-b-xl overflow-hidden border border-t-0 border-[#E3E8EF]">
            <Pagination
              page={page}
              pageSize={50}
              total={totalCount}
              onPageChange={(p) => setPage(p)}
            />
          </div>
        )}
      </div>

      {/* INSPECT LOG MODAL */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Audit Trail Entry Inspection"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Timestamp:</span>
                <span className="font-mono font-bold text-slate-800">
                  {new Date(selectedLog.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Actor:</span>
                <span className="font-semibold text-slate-800">
                  {selectedLog.user?.fullName} ({selectedLog.user?.role})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Entity:</span>
                <span className="font-mono text-slate-800">{selectedLog.entityName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Entity ID:</span>
                <span className="font-mono text-[11px] text-slate-600">{selectedLog.entityId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Action:</span>
                <span className="font-bold text-sky-700">{selectedLog.action}</span>
              </div>
            </div>

            {selectedLog.previousData && (
              <div>
                <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Previous Data State
                </h4>
                <pre className="p-3 bg-slate-100 rounded-lg text-[11px] font-mono text-slate-700 overflow-x-auto max-h-40">
                  {JSON.stringify(selectedLog.previousData, null, 2)}
                </pre>
              </div>
            )}

            {selectedLog.newData && (
              <div>
                <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Committed Changes / New Data
                </h4>
                <pre className="p-3 bg-slate-100 rounded-lg text-[11px] font-mono text-slate-700 overflow-x-auto max-h-40">
                  {JSON.stringify(selectedLog.newData, null, 2)}
                </pre>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 rounded font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default HistoryPage;

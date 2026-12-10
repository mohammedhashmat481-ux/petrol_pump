import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Fuel,
  Database,
  Users,
  Clock,
  ArrowUpRight,
  Droplet,
  IndianRupee,
  RefreshCw,
  AlertTriangle,
  Plus,
  Gauge,
  Receipt,
  FileText,
  UserCheck,
  ArrowRight
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.js';
import { DashboardStats, FuelPriceHistory } from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { CardSkeleton } from '../../components/common/Skeleton.js';
import { ResponsiveTable } from '../../components/common/ResponsiveTable.js';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const canManagePricing = user?.role === 'OWNER' || user?.role === 'MANAGER';
  const isOwner = user?.role === 'OWNER';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Price Update Modal State
  const [selectedFuel, setSelectedFuel] = useState<{ id: string; name: string; currentPrice: number } | null>(null);
  const [newPrice, setNewPrice] = useState<string>('');
  const [priceReason, setPriceReason] = useState<string>('');
  const [priceSubmitting, setPriceSubmitting] = useState(false);

  const fetchStats = useCallback(async (force = false, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<DashboardStats>('/dashboard/stats', { force, signal });
      if (!signal?.aborted) setStats(data);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load dashboard statistics.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchStats(false, controller.signal);
    return () => controller.abort();
  }, [fetchStats]);

  const handlePriceUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFuel || !newPrice) return;
    setPriceSubmitting(true);
    try {
      await api.post(`/fuels/${selectedFuel.id}/price`, {
        newPrice: parseFloat(newPrice),
        reason: priceReason || 'Daily OMC price revision'
      });
      setSelectedFuel(null);
      setNewPrice('');
      setPriceReason('');
      fetchStats(true);
    } catch (err: any) {
      alert(err.message || 'Failed to update price');
    } finally {
      setPriceSubmitting(false);
    }
  };

  const tankMetrics = useMemo(() => {
    if (!stats) {
      return {
        petrolStockLiters: 0,
        petrolCapacityLiters: 0,
        petrolFillPct: 0,
        petrolLowStock: false,
        dieselStockLiters: 0,
        dieselCapacityLiters: 0,
        dieselFillPct: 0,
        dieselLowStock: false
      };
    }
    const pTanks = stats.tanks.items.filter((t) => t.fuelType?.code === 'MS');
    const dTanks = stats.tanks.items.filter((t) => t.fuelType?.code === 'HSD');
    const pStock = pTanks.reduce((sum, t) => sum + Number(t.currentStockLiters || 0), 0);
    const pCap = pTanks.reduce((sum, t) => sum + Number(t.capacityLiters || 0), 0);
    const dStock = dTanks.reduce((sum, t) => sum + Number(t.currentStockLiters || 0), 0);
    const dCap = dTanks.reduce((sum, t) => sum + Number(t.capacityLiters || 0), 0);
    return {
      petrolStockLiters: pStock,
      petrolCapacityLiters: pCap,
      petrolFillPct: pCap > 0 ? (pStock / pCap) * 100 : 0,
      petrolLowStock: pTanks.some((t) => t.isLowStock),
      dieselStockLiters: dStock,
      dieselCapacityLiters: dCap,
      dieselFillPct: dCap > 0 ? (dStock / dCap) * 100 : 0,
      dieselLowStock: dTanks.some((t) => t.isLowStock)
    };
  }, [stats]);

  if (loading && !stats) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={4} />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Failed to Load Operational Data"
        description={error || 'An error occurred while connecting to the database.'}
        actionText="Retry Connection"
        onAction={() => fetchStats(true)}
      />
    );
  }

  const petrol = stats.fuels.find((f) => f.code === 'MS');
  const diesel = stats.fuels.find((f) => f.code === 'HSD');
  const firstName = user?.fullName?.split(' ')[0] || 'Worker';
  const {
    petrolStockLiters,
    petrolCapacityLiters,
    petrolFillPct,
    petrolLowStock,
    dieselStockLiters,
    dieselCapacityLiters,
    dieselFillPct,
    dieselLowStock
  } = tankMetrics;

  // Simple, compact Worker Home screen with big tap targets and easy English
  if (user?.role === 'WORKER') {
    const workerActions = [
      {
        title: '1. Meter & Sales',
        description: 'Start/end meter, UPI, card & cash count',
        buttonText: 'Open Meter & Sales',
        path: '/daily-sales',
        icon: Gauge,
        accent: 'bg-[#16865B] hover:bg-emerald-700 text-white',
        cardBorder: 'border-emerald-200 bg-emerald-50/30'
      },
      {
        title: '2. Credit (Udhaar)',
        description: 'Customer balance & collect payment',
        buttonText: 'Open Credit List',
        path: '/credit',
        icon: Receipt,
        accent: 'bg-[#193653] hover:bg-[#315B80] text-white',
        cardBorder: 'border-[#E3E8EF] bg-white'
      },
      {
        title: '3. Expenses',
        description: 'Tea, cleaning or repair money spent',
        buttonText: 'Add Expense',
        path: '/expenses',
        icon: FileText,
        accent: 'bg-[#193653] hover:bg-[#315B80] text-white',
        cardBorder: 'border-[#E3E8EF] bg-white'
      },
      {
        title: '4. Attendance',
        description: 'Check in, check out or ask for leave',
        buttonText: 'Mark Attendance',
        path: '/attendance',
        icon: UserCheck,
        accent: 'bg-[#193653] hover:bg-[#315B80] text-white',
        cardBorder: 'border-[#E3E8EF] bg-white'
      }
    ];

    return (
      <div className="space-y-3 max-w-4xl mx-auto">
        {/* Compact Greeting + Shift Strip */}
        <div className="bg-white rounded-xl border border-[#E3E8EF] px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-[#243447]">Hello, {firstName}!</h1>
            <p className="text-xs text-[#718096]">Tap what you want to do today</p>
          </div>
          <div className="flex items-center gap-1.5 bg-[#eef3f8] border border-[#d5e1ed] px-3 py-1.5 rounded-lg text-xs">
            <Clock className="w-3.5 h-3.5 text-[#193653] shrink-0" />
            <strong className="text-[#193653]">
              {stats.shifts.currentActiveShift?.name || 'Active Shift'}
            </strong>
            <span className="text-[#718096] font-mono">
              ({stats.shifts.currentActiveShift?.startTime || '06:00'}–{stats.shifts.currentActiveShift?.endTime || '14:00'})
            </span>
          </div>
        </div>

        {/* Petrol & Diesel: Rate + Underground Litres Together */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Petrol */}
          <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#16865B] text-white text-xs font-bold">
                  Petrol
                </span>
                {petrolLowStock && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-[#DC4545] text-[10px] font-bold">
                    <AlertTriangle className="w-3 h-3" /> Low
                  </span>
                )}
              </div>
              <div className="font-mono font-extrabold text-lg text-[#243447]">
                ₹{petrol ? petrol.price.toFixed(2) : '--'}
                <span className="text-[11px] font-normal text-[#718096]"> / L</span>
              </div>
            </div>

            <div className="pt-2 border-t border-emerald-100">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-[#718096]">Underground Tank:</span>
                <span className="font-mono font-bold text-[#16865B] text-sm">
                  {petrolStockLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
                  <span className="text-[11px] font-normal text-[#718096]">
                    {' '}/ {petrolCapacityLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
                  </span>
                </span>
              </div>
              <div className="w-full bg-emerald-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${petrolLowStock ? 'bg-[#DC4545]' : 'bg-[#16865B]'}`}
                  style={{ width: `${Math.min(petrolFillPct, 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Diesel */}
          <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#C18428] text-white text-xs font-bold">
                  Diesel
                </span>
                {dieselLowStock && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-[#DC4545] text-[10px] font-bold">
                    <AlertTriangle className="w-3 h-3" /> Low
                  </span>
                )}
              </div>
              <div className="font-mono font-extrabold text-lg text-[#243447]">
                ₹{diesel ? diesel.price.toFixed(2) : '--'}
                <span className="text-[11px] font-normal text-[#718096]"> / L</span>
              </div>
            </div>

            <div className="pt-2 border-t border-amber-100">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-[#718096]">Underground Tank:</span>
                <span className="font-mono font-bold text-[#C18428] text-sm">
                  {dieselStockLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
                  <span className="text-[11px] font-normal text-[#718096]">
                    {' '}/ {dieselCapacityLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
                  </span>
                </span>
              </div>
              <div className="w-full bg-amber-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${dieselLowStock ? 'bg-[#DC4545]' : 'bg-[#C18428]'}`}
                  style={{ width: `${Math.min(dieselFillPct, 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Compact Action Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {workerActions.map((act) => {
            const Icon = act.icon;
            return (
              <Link
                key={act.path}
                to={act.path}
                className={`rounded-xl border p-3.5 shadow-xs flex flex-col justify-between gap-3 hover:shadow-md transition-all ${act.cardBorder}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-[#E3E8EF] text-[#193653] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#243447]">{act.title}</h2>
                    <p className="text-xs text-[#718096] truncate">{act.description}</p>
                  </div>
                </div>
                <div
                  className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${act.accent}`}
                >
                  <span>{act.buttonText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Pump Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live status of pumps, underground fuel tanks, shifts, and staff
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchStats(true)}
            className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            <span>Refresh</span>
          </button>
          {canManagePricing && (
            <Link
              to={isOwner ? '/settings?tab=pricing' : '/pricing'}
              className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 shadow-sm shadow-sky-600/20 flex items-center gap-1.5 transition-colors"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span>Update Rates</span>
            </Link>
          )}
        </div>
      </div>

      {/* TOP METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Fuel Tanks Stock */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Underground Tanks</span>
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-800">
              {stats.tanks.totalCurrentStockLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
            </div>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-[#16865B]">
                Petrol: {petrolStockLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
              </span>
              <span>•</span>
              <span className="font-semibold text-[#C18428]">
                Diesel: {dieselStockLiters.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
              </span>
            </div>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-3 overflow-hidden">
            <div
              className="bg-sky-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(stats.tanks.overallFillPercentage, 100)}%` }}
            />
          </div>
        </div>

        {/* Dispensers & Nozzles */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Fuel Pumps</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Fuel className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-800">
              {stats.machines.active} / {stats.machines.total} <span className="text-sm font-normal text-slate-400">Machines</span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <Badge variant="success">
                {stats.nozzles.active} Active Nozzles
              </Badge>
              <span>{stats.nozzles.total} Total</span>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-400 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> All pumps operational
          </div>
        </div>

        {/* Active Shift */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Current Shift</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-lg font-bold text-slate-800 truncate">
              {stats.shifts.currentActiveShift?.name || 'Shift Active'}
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <span className="font-mono text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                {stats.shifts.currentActiveShift?.startTime || '06:00'} - {stats.shifts.currentActiveShift?.endTime || '14:00'}
              </span>
              {stats.shifts.currentActiveShift?.isOvernight && (
                <Badge variant="warning">Overnight</Badge>
              )}
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-500">
            {stats.shifts.currentActiveShift?.assignedEmployees?.length || 2} assigned operators
          </div>
        </div>

        {/* Staff & Roles */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Staff</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-800">
              {stats.staff.active} <span className="text-sm font-normal text-slate-400">/ {stats.staff.total} Total</span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
              <span>{stats.staff.owners} Owner</span>
              <span>•</span>
              <span>{stats.staff.managers} Mgr</span>
              <span>•</span>
              <span>{stats.staff.workers} Workers</span>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-400">
            Staff accounts active
          </div>
        </div>
      </div>

      {/* FUEL RATES ROW */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Petrol Card */}
        <div className="bg-gradient-to-br from-emerald-50/50 via-white to-white p-5 rounded-xl border border-emerald-100 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                MS
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800">Petrol (Motor Spirit)</h3>
                <p className="text-[11px] text-slate-500">Standard Retail Density 720-775 kg/m³</p>
              </div>
            </div>
            {canManagePricing && (
              <button
                onClick={() => {
                  if (petrol) {
                    setSelectedFuel({ id: petrol.id, name: petrol.name, currentPrice: petrol.price });
                    setNewPrice(petrol.price.toString());
                  }
                }}
                className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors"
              >
                Update Price
              </button>
            )}
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-800">
              ₹{petrol ? petrol.price.toFixed(2) : '--'}
            </span>
            <span className="text-xs text-slate-500">per liter</span>
          </div>
        </div>

        {/* Diesel Card */}
        <div className="bg-gradient-to-br from-amber-50/50 via-white to-white p-5 rounded-xl border border-amber-100 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                HSD
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800">Diesel (High Speed Diesel)</h3>
                <p className="text-[11px] text-slate-500">Standard Retail Density 820-860 kg/m³</p>
              </div>
            </div>
            {canManagePricing && (
              <button
                onClick={() => {
                  if (diesel) {
                    setSelectedFuel({ id: diesel.id, name: diesel.name, currentPrice: diesel.price });
                    setNewPrice(diesel.price.toString());
                  }
                }}
                className="px-2.5 py-1 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors"
              >
                Update Price
              </button>
            )}
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-800">
              ₹{diesel ? diesel.price.toFixed(2) : '--'}
            </span>
            <span className="text-xs text-slate-500">per liter</span>
          </div>
        </div>
      </div>

      {/* TWO COLUMN SECTION: UNDERGROUND TANKS & DISPENSER UNITS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* TANK STOCK STATUS */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-600" />
              <h2 className="text-sm font-bold text-slate-800">Underground Fuel Tanks</h2>
            </div>
            {isOwner && (
              <Link
                to="/settings?tab=tanks"
                className="text-xs font-medium text-sky-600 hover:text-sky-700 flex items-center gap-1"
              >
                <span>Manage Tanks</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          <div className="divide-y divide-slate-100 mt-2">
            {stats.tanks.items.map((tank) => (
              <div key={tank.id} className="py-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">{tank.identifier}</span>
                      <span className="text-xs text-slate-600">{tank.name}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono">
                      Capacity: {Number(tank.capacityLiters).toLocaleString('en-IN')} L | Deadstock:{' '}
                      {Number(tank.minimumStockLiters).toLocaleString('en-IN')} L
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-slate-800">
                      {Number(tank.currentStockLiters).toLocaleString('en-IN', { maximumFractionDigits: 0 })} L
                    </span>
                    <div className="text-[10px] text-slate-500">
                      {tank.fillPercentage?.toFixed(1)}% Fill
                    </div>
                  </div>
                </div>

                <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      tank.isLowStock
                        ? 'bg-rose-500'
                        : tank.fuelType?.code === 'MS'
                        ? 'bg-emerald-500'
                        : 'bg-amber-500'
                    }`}
                    style={{ width: `${Math.min(tank.fillPercentage || 0, 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* DISPENSING MACHINES & NOZZLES */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Fuel className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-800">Pump Machines & Nozzles</h2>
            </div>
            {isOwner && (
              <Link
                to="/settings?tab=dispensers"
                className="text-xs font-medium text-sky-600 hover:text-sky-700 flex items-center gap-1"
              >
                <span>Manage Machines</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          <div className="space-y-3.5 mt-3">
            {stats.machines.list.map((m) => (
              <div key={m.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/70">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">{m.machineNumber}</span>
                    <Badge variant={m.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {m.status}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {m.makeModel || 'Dispenser Unit'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-2">
                  {m.nozzles?.map((n) => (
                    <div
                      key={n.id}
                      className="p-2 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700 truncate">
                          {n.nozzleNumber}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                            n.fuelType?.code === 'MS'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {n.fuelType?.code || 'FUEL'}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500">
                        Meter: {Number(n.currentMeterReading).toFixed(3)} L
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RECENT FUEL PRICE AUDIT LOG TABLE */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-bold text-slate-800">Recent Fuel Price Changes</h2>
          </div>
          {canManagePricing && (
            <Link
              to={isOwner ? '/settings?tab=pricing' : '/pricing'}
              className="text-xs font-medium text-sky-600 hover:text-sky-700 flex items-center gap-1"
            >
              <span>View Full History</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {stats.recentPriceChanges.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No historical price changes recorded yet.
          </div>
        ) : (
          <div className="mt-3">
            <ResponsiveTable
              data={stats.recentPriceChanges}
              keyExtractor={(log) => log.id}
              columns={[
                {
                  key: 'time',
                  header: 'Effective Date/Time',
                  render: (log) => (
                    <span className="font-mono text-xs text-[#718096]">
                      {new Date(log.effectiveTime).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  )
                },
                {
                  key: 'fuel',
                  header: 'Fuel',
                  render: (log) => (
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: log.fuelType?.colorHex || '#193653' }}
                      />
                      {log.fuelType?.name}
                    </span>
                  )
                },
                {
                  key: 'oldPrice',
                  header: 'Old Rate',
                  render: (log) => <span className="font-mono">₹{Number(log.oldPrice).toFixed(2)}</span>
                },
                {
                  key: 'newPrice',
                  header: 'New Rate',
                  render: (log) => (
                    <span className="font-mono font-bold text-[#243447]">
                      ₹{Number(log.newPrice).toFixed(2)}
                    </span>
                  )
                },
                {
                  key: 'variance',
                  header: 'Variance',
                  render: (log) => {
                    const diff = Number(log.newPrice) - Number(log.oldPrice);
                    return (
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold ${
                          diff > 0
                            ? 'bg-rose-50 text-[#DC4545]'
                            : diff < 0
                            ? 'bg-emerald-50 text-[#16865B]'
                            : 'bg-slate-100 text-[#718096]'
                        }`}
                      >
                        {diff > 0 ? `+₹${diff.toFixed(2)}` : diff < 0 ? `-₹${Math.abs(diff).toFixed(2)}` : '₹0.00'}
                      </span>
                    );
                  }
                },
                {
                  key: 'updatedBy',
                  header: 'Updated By',
                  hideOnTablet: true,
                  render: (log) => <span>{log.updatedBy?.fullName || 'Administrator'}</span>
                },
                {
                  key: 'reason',
                  header: 'Audit Reason',
                  hideOnTablet: true,
                  render: (log) => (
                    <span className="text-[#718096] truncate max-w-xs block">{log.reason || 'N/A'}</span>
                  )
                }
              ]}
              renderMobileCard={(log) => {
                const diff = Number(log.newPrice) - Number(log.oldPrice);
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-bold text-[#243447]">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: log.fuelType?.colorHex || '#193653' }}
                        />
                        {log.fuelType?.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-mono font-semibold ${
                          diff > 0
                            ? 'bg-rose-50 text-[#DC4545]'
                            : diff < 0
                            ? 'bg-emerald-50 text-[#16865B]'
                            : 'bg-slate-100 text-[#718096]'
                        }`}
                      >
                        {diff > 0 ? `+₹${diff.toFixed(2)}` : diff < 0 ? `-₹${Math.abs(diff).toFixed(2)}` : '₹0.00'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#718096]">
                        Old: <span className="font-mono">₹{Number(log.oldPrice).toFixed(2)}</span>
                      </span>
                      <span className="font-bold text-[#243447]">
                        New: <span className="font-mono">₹{Number(log.newPrice).toFixed(2)}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#718096] pt-1 border-t border-[#E3E8EF]">
                      <span>{log.updatedBy?.fullName || 'Administrator'}</span>
                      <span className="font-mono">
                        {new Date(log.effectiveTime).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
          </div>
        )}
      </div>

      {/* QUICK PRICE UPDATE MODAL */}
      <Modal
        isOpen={!!selectedFuel}
        onClose={() => setSelectedFuel(null)}
        title={`Change Fuel Rate: ${selectedFuel?.name}`}
        subtitle="New rate starts immediately and is saved in price history"
      >
        <form onSubmit={handlePriceUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Rate (₹/L)
            </label>
            <input
              type="text"
              disabled
              value={`₹${selectedFuel?.currentPrice.toFixed(2)}`}
              className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Rate (₹/L) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="e.g. 105.50"
              className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-[#E3E8EF] rounded-lg text-base sm:text-sm font-mono font-bold text-[#243447] focus:outline-none focus:ring-2 focus:ring-[#315B80]/25 focus:border-[#193653]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason for Price Change *
            </label>
            <textarea
              required
              rows={3}
              value={priceReason}
              onChange={(e) => setPriceReason(e.target.value)}
              placeholder="e.g. Daily OMC revision, State VAT adjustment"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedFuel(null)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={priceSubmitting}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm transition-colors disabled:opacity-50"
            >
              {priceSubmitting ? 'Saving...' : 'Save New Price'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

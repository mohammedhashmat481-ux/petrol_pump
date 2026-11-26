import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Fuel,
  Database,
  IndianRupee,
  Clock,
  Users,
  Settings,
  LogOut,
  ChevronRight,
  Shield,
  Activity,
  Droplet,
  Gauge,
  ClipboardCheck,
  Receipt,
  FileText,
  Layers,
  Truck,
  Building2,
  BarChart3,
  History,
  ShieldAlert,
  UserCheck,
  Briefcase
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../api/client.js';
import { DashboardStats, DiscrepancyStats } from '../../types/index.js';
import { Badge } from '../common/Badge.js';

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [discrepancyStats, setDiscrepancyStats] = useState<DiscrepancyStats | null>(null);
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const fetchQuickStats = async () => {
      try {
        const canViewDiscrepancies = user?.role === 'OWNER' || user?.role === 'MANAGER';
        const [dashData, discData] = await Promise.all([
          api.get<DashboardStats>('/dashboard/stats'),
          canViewDiscrepancies
            ? api.get<DiscrepancyStats>('/discrepancies/stats').catch(() => null)
            : Promise.resolve(null)
        ]);
        setStats(dashData);
        if (discData) setDiscrepancyStats(discData);
      } catch (e) {
        console.error('Failed to load quick layout stats:', e);
      }
    };
    fetchQuickStats();

    const interval = setInterval(() => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  type Role = 'OWNER' | 'MANAGER' | 'WORKER';
  const navItems: {
    label: string;
    path: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: Role[];
    highlight?: boolean;
    count?: number;
  }[] = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard, roles: ['OWNER', 'MANAGER', 'WORKER'] },
    { label: 'Owner Summary', path: '/owner-summary', icon: Briefcase, roles: ['OWNER'], highlight: true },
    { label: 'Daily Sales Console', path: '/daily-sales', icon: Gauge, roles: ['OWNER', 'MANAGER', 'WORKER'], highlight: true },
    { label: 'Shift Verification', path: '/shift-sessions', icon: ClipboardCheck, roles: ['OWNER', 'MANAGER'] },
    { label: 'Credit & Fleet Khata', path: '/credit', icon: Receipt, roles: ['OWNER', 'MANAGER', 'WORKER'] },
    { label: 'Shift Expenses', path: '/expenses', icon: FileText, roles: ['OWNER', 'MANAGER', 'WORKER'] },
    { label: 'Stock & DIP Audit', path: '/stock', icon: Layers, roles: ['OWNER', 'MANAGER'], highlight: true },
    { label: 'Purchases / Decantation', path: '/purchases', icon: Truck, roles: ['OWNER', 'MANAGER'] },
    { label: 'OMC Suppliers', path: '/suppliers', icon: Building2, roles: ['OWNER', 'MANAGER'] },
    { label: 'Discrepancy Radar', path: '/discrepancies', icon: ShieldAlert, roles: ['OWNER', 'MANAGER'], highlight: true, count: discrepancyStats?.totalOpen },
    { label: 'Staff Attendance', path: '/attendance', icon: UserCheck, roles: ['OWNER', 'MANAGER', 'WORKER'], highlight: true },
    { label: 'Reports & Analytics', path: '/reports', icon: BarChart3, roles: ['OWNER', 'MANAGER'], highlight: true },
    { label: 'Audit History', path: '/history', icon: History, roles: ['OWNER', 'MANAGER'] },
    { label: 'Machines & Nozzles', path: '/dispensers', icon: Fuel, roles: ['OWNER'] },
    { label: 'Fuel Tanks', path: '/tanks', icon: Database, roles: ['OWNER'] },
    { label: 'Fuel Pricing', path: '/pricing', icon: IndianRupee, roles: ['OWNER', 'MANAGER'] },
    { label: 'Shifts & Timing', path: '/shifts', icon: Clock, roles: ['OWNER'] },
    { label: 'Staff & Roles', path: '/employees', icon: Users, roles: ['OWNER', 'MANAGER'] },
    { label: 'Station Settings', path: '/settings', icon: Settings, roles: ['OWNER'] }
  ];

  const visibleNavItems = navItems.filter((item) => user?.role && item.roles.includes(user.role));

  const petrol = stats?.fuels.find((f) => f.code === 'MS');
  const diesel = stats?.fuels.find((f) => f.code === 'HSD');

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans">
      {/* SIDEBAR */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 shadow-sm z-20">
        <div className="overflow-y-auto">
          {/* Station Branding */}
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 flex items-center justify-center text-white shadow-sm shadow-sky-600/30">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-800 leading-tight">
                {stats?.station?.pumpName || 'Petrol Pump MS'}
              </h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] font-semibold uppercase px-1.5 py-0.2 bg-amber-50 text-amber-700 rounded border border-amber-200">
                  {stats?.station?.companyName || 'BPCL'}
                </span>
                <span className="text-[10px] text-slate-400">
                  {stats?.station?.dealerCode || 'DEALER'}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Rates Ticker */}
          <div className="mx-3 mt-3 p-3 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center justify-between">
              <span>Live Fuel Rates</span>
              <span className="text-[10px] text-emerald-600 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> IST
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-white p-2 rounded-lg border border-slate-200/60 shadow-xs">
                <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                  <Droplet className="w-3 h-3 text-emerald-600 fill-emerald-100" />
                  <span>Petrol</span>
                </div>
                <div className="text-base font-bold text-slate-800 mt-0.5">
                  ₹{petrol ? petrol.price.toFixed(2) : '--'}
                </div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200/60 shadow-xs">
                <div className="flex items-center gap-1 text-[11px] font-medium text-amber-700">
                  <Droplet className="w-3 h-3 text-amber-600 fill-amber-100" />
                  <span>Diesel</span>
                </div>
                <div className="text-base font-bold text-slate-800 mt-0.5">
                  ₹{diesel ? diesel.price.toFixed(2) : '--'}
                </div>
              </div>
            </div>
          </div>

          {/* Active Shift Indicator */}
          <div className="mx-3 mt-2.5 px-3 py-2 bg-sky-50/60 rounded-lg border border-sky-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-sky-600 animate-pulse" />
              <div className="text-xs">
                <span className="text-slate-500">Active: </span>
                <span className="font-semibold text-sky-900">
                  {stats?.shifts.currentActiveShift?.name || 'Shift Active'}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-medium text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded">
              {stats?.shifts.currentActiveShift?.startTime || '06:00'} - {stats?.shifts.currentActiveShift?.endTime || '14:00'}
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="mt-4 px-2 space-y-1">
            {visibleNavItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                      : item.highlight
                      ? 'bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/80 border border-emerald-200/60'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-2.5">
                      <item.icon
                        className={`w-4 h-4 ${
                          isActive
                            ? 'text-white'
                            : item.highlight
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>{item.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(item as any).count !== undefined && (item as any).count > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                          {(item as any).count}
                        </span>
                      )}
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-sky-200" />}
                    </div>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* User Info & Logout */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/50">
          <div className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200/70 shadow-xs mb-2">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0 border border-slate-200">
                {user?.fullName.charAt(0) || 'U'}
              </div>
              <div className="truncate">
                <div className="text-xs font-semibold text-slate-800 truncate">
                  {user?.fullName}
                </div>
                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                  <Shield className="w-2.5 h-2.5 text-sky-600" />
                  <span>{user?.role}</span>
                </div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
          <div className="text-[10px] text-center text-slate-400">
            Kolkata Standard Time (UTC+05:30)
          </div>
        </div>
      </aside>

      {/* MAIN VIEW AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* TOPBAR */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0 z-10">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Location:</span>
            <span className="text-xs font-semibold text-slate-800">
              {stats?.station?.city || 'Kolkata'}, {stats?.station?.state || 'West Bengal'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-xs text-slate-500">GSTIN:</span>
            <span className="text-xs font-mono font-medium text-slate-700">
              {stats?.station?.gstin || '19AAACB1234F1Z8'}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs font-mono bg-slate-100 px-2.5 py-1 rounded-md text-slate-700 border border-slate-200">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{currentTime || '12:30:00 PM'}</span>
            </div>

            <Badge variant="info">
              {user?.role === 'OWNER' ? 'Owner / Admin' : user?.role === 'MANAGER' ? 'Manager' : 'Staff Worker'}
            </Badge>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

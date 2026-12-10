import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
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
  ChevronLeft,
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
  Briefcase,
  Menu,
  X,
  WifiOff,
  Download
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { api, isAbortError } from '../../api/client.js';
import { DashboardStats, DiscrepancyStats } from '../../types/index.js';
import { Badge } from '../common/Badge.js';

const LiveClock: React.FC = React.memo(() => {
  const [time, setTime] = useState<string>(() =>
    new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    })
  );

  useEffect(() => {
    const updateClock = () => {
      setTime(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    };
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="hidden md:flex items-center gap-1.5 text-xs font-mono bg-[#F5F7FA] px-2.5 py-1.5 rounded-md text-[#243447] border border-[#E3E8EF]">
      <Clock className="w-3.5 h-3.5 text-[#718096]" />
      <span>{time}</span>
    </div>
  );
});
LiveClock.displayName = 'LiveClock';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [discrepancyStats, setDiscrepancyStats] = useState<DiscrepancyStats | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    const fetchQuickStats = async (force = false) => {
      try {
        const canViewDiscrepancies = user?.role === 'OWNER' || user?.role === 'MANAGER';
        const [dashData, discData] = await Promise.all([
          api.get<DashboardStats>('/dashboard/stats', { signal: controller.signal, force }),
          canViewDiscrepancies
            ? api
                .get<DiscrepancyStats>('/discrepancies/stats', { signal: controller.signal, force })
                .catch((err) => {
                  if (isAbortError(err)) throw err;
                  return null;
                })
            : Promise.resolve(null)
        ]);
        if (!controller.signal.aborted) {
          setStats(dashData);
          if (discData) setDiscrepancyStats(discData);
        }
      } catch (e) {
        if (isAbortError(e)) return;
        console.error('Failed to load quick layout stats:', e);
      }
    };

    fetchQuickStats(false);

    const handleStatsUpdated = () => {
      fetchQuickStats(true);
    };
    window.addEventListener('ppms:stats-updated', handleStatsUpdated);

    return () => {
      controller.abort();
      window.removeEventListener('ppms:stats-updated', handleStatsUpdated);
    };
  }, [user?.role]);

  const handleLogout = useCallback(() => {
    logout();
    navigate('/login');
  }, [logout, navigate]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  type Role = 'OWNER' | 'MANAGER' | 'WORKER';
  const isWorker = user?.role === 'WORKER';
  const isManager = user?.role === 'MANAGER';
  const openAlertsCount = discrepancyStats?.totalOpen;

  const visibleNavItems = useMemo(() => {
    const navItems: {
      label: string;
      path: string;
      icon: React.ComponentType<{ className?: string }>;
      roles: Role[];
      highlight?: boolean;
      count?: number;
    }[] = [
      { label: 'Home', path: '/', icon: LayoutDashboard, roles: ['OWNER', 'MANAGER', 'WORKER'] },
      { label: "Today's Business", path: '/owner-summary', icon: Briefcase, roles: ['OWNER'], highlight: true },
      { label: 'Meter & Sales', path: '/daily-sales', icon: Gauge, roles: ['WORKER'], highlight: true },
      { label: 'Shifts & Sales', path: '/shift-sessions', icon: ClipboardCheck, roles: ['OWNER', 'MANAGER'], highlight: isManager },
      { label: 'Credit (Udhaar)', path: '/credit', icon: Receipt, roles: ['OWNER', 'MANAGER', 'WORKER'] },
      { label: 'Expenses', path: '/expenses', icon: FileText, roles: ['OWNER', 'MANAGER', 'WORKER'] },
      { label: 'Stock & Tankers', path: '/stock', icon: Layers, roles: ['OWNER', 'MANAGER'] },
      { label: isWorker ? 'Attendance' : 'Staff & Attendance', path: '/attendance', icon: UserCheck, roles: ['OWNER', 'MANAGER', 'WORKER'], highlight: isWorker },
      { label: 'Alerts', path: '/discrepancies', icon: ShieldAlert, roles: ['OWNER', 'MANAGER'], highlight: true, count: openAlertsCount },
      { label: 'Reports & History', path: '/reports', icon: BarChart3, roles: ['OWNER', 'MANAGER'] },
      { label: 'Pump Setup', path: '/settings', icon: Settings, roles: ['OWNER'] }
    ];
    return navItems.filter((item) => user?.role && item.roles.includes(user.role));
  }, [user?.role, isWorker, isManager, openAlertsCount]);

  const mobileQuickTabs = useMemo(
    () =>
      isWorker
        ? [
            { label: 'Home', path: '/', icon: LayoutDashboard },
            { label: 'Meter', path: '/daily-sales', icon: Gauge },
            { label: 'Udhaar', path: '/credit', icon: Receipt },
            { label: 'Expense', path: '/expenses', icon: FileText },
            { label: 'Attendance', path: '/attendance', icon: UserCheck }
          ]
        : isManager
        ? [
            { label: 'Home', path: '/', icon: LayoutDashboard },
            { label: 'Shifts', path: '/shift-sessions', icon: ClipboardCheck },
            { label: 'Stock', path: '/stock', icon: Layers },
            { label: 'Alerts', path: '/discrepancies', icon: ShieldAlert },
            { label: 'Reports', path: '/reports', icon: BarChart3 }
          ]
        : [
            { label: 'Home', path: '/', icon: LayoutDashboard },
            { label: 'Business', path: '/owner-summary', icon: Briefcase },
            { label: 'Shifts', path: '/shift-sessions', icon: ClipboardCheck },
            { label: 'Stock', path: '/stock', icon: Layers },
            { label: 'Setup', path: '/settings', icon: Settings }
          ],
    [isWorker, isManager]
  );

  const petrol = useMemo(() => stats?.fuels.find((f) => f.code === 'MS'), [stats]);
  const diesel = useMemo(() => stats?.fuels.find((f) => f.code === 'HSD'), [stats]);

  const renderSidebarContent = (isDrawer: boolean) => (
    <div className="flex flex-col h-full justify-between bg-white">
      <div className="overflow-y-auto scroll-touch flex-1">
        {/* Station Branding */}
        <div className={`${isDrawer ? 'p-4' : 'p-3'} border-b border-[#E3E8EF] flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#193653] flex items-center justify-center text-white shadow-sm shrink-0">
              <Fuel className="w-5 h-5" />
            </div>
            {(!sidebarCollapsed || isDrawer) && (
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-[#243447] leading-tight truncate">
                  {stats?.station?.pumpName || 'Petrol Pump MS'}
                </h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 bg-amber-50 text-[#C18428] rounded border border-amber-200">
                    {stats?.station?.companyName || 'BPCL'}
                  </span>
                  <span className="text-[10px] text-[#718096] truncate">
                    {stats?.station?.dealerCode || 'DEALER'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#718096] hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex p-1.5 rounded-lg text-[#718096] hover:bg-slate-100 hover:text-[#193653] transition-colors"
            >
              {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Quick Rates Ticker */}
        {(!sidebarCollapsed || isDrawer) && (
          <div className={`mx-3 ${isDrawer ? 'mt-3 p-3' : 'mt-2 p-2.5'} bg-[#F5F7FA] rounded-xl border border-[#E3E8EF]`}>
            <div className="text-[11px] font-semibold text-[#718096] uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>Live Fuel Rates</span>
              <span className="text-[10px] text-[#16865B] flex items-center gap-1 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16865B] animate-pulse" /> IST
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-white p-2 rounded-lg border border-[#E3E8EF]">
                <div className="flex items-center gap-1 text-[11px] font-medium text-[#16865B]">
                  <Droplet className="w-3 h-3 text-[#16865B] fill-emerald-100" />
                  <span>Petrol</span>
                </div>
                <div className="text-sm sm:text-base font-bold text-[#243447] mt-0.5">
                  ₹{petrol ? petrol.price.toFixed(2) : '--'}
                </div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-[#E3E8EF]">
                <div className="flex items-center gap-1 text-[11px] font-medium text-[#C18428]">
                  <Droplet className="w-3 h-3 text-[#C18428] fill-amber-100" />
                  <span>Diesel</span>
                </div>
                <div className="text-sm sm:text-base font-bold text-[#243447] mt-0.5">
                  ₹{diesel ? diesel.price.toFixed(2) : '--'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Shift Indicator */}
        {(!sidebarCollapsed || isDrawer) && (
          <div className={`mx-3 mt-2 px-3 ${isDrawer ? 'py-2' : 'py-1.5'} bg-[#eef3f8] rounded-lg border border-[#d5e1ed] flex items-center justify-between gap-2`}>
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="w-3.5 h-3.5 text-[#315B80] shrink-0" />
              <div className="text-xs truncate">
                <span className="text-[#718096]">Shift: </span>
                <span className="font-semibold text-[#193653]">
                  {stats?.shifts.currentActiveShift?.name || 'Active'}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-medium text-[#193653] bg-white px-1.5 py-0.5 rounded border border-[#d5e1ed] shrink-0">
              {stats?.shifts.currentActiveShift?.startTime || '06:00'}-{stats?.shifts.currentActiveShift?.endTime || '14:00'}
            </span>
          </div>
        )}

        {/* Navigation Links */}
        <nav className={`mt-2 px-2 pb-2 ${isDrawer ? 'space-y-1' : 'space-y-0.5'}`} aria-label="Main navigation">
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              title={sidebarCollapsed && !isDrawer ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center ${
                  sidebarCollapsed && !isDrawer ? 'justify-center px-2' : 'justify-between px-3'
                } ${isDrawer ? 'py-2.5 min-h-[44px]' : 'py-2 min-h-[40px]'} rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-[#193653] text-white shadow-xs'
                    : item.highlight
                    ? 'bg-emerald-50/70 text-[#16865B] hover:bg-emerald-100/70 border border-emerald-200/60'
                    : 'text-[#243447] hover:bg-[#F5F7FA] hover:text-[#193653]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <item.icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-white'
                          : item.highlight
                          ? 'text-[#16865B]'
                          : 'text-[#718096]'
                      }`}
                    />
                    {(!sidebarCollapsed || isDrawer) && <span className="truncate">{item.label}</span>}
                  </div>
                  {(!sidebarCollapsed || isDrawer) && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.count !== undefined && item.count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#DC4545] text-white">
                          {item.count}
                        </span>
                      )}
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-slate-300" />}
                    </div>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* User Info & Logout */}
      <div className="p-3 border-t border-[#E3E8EF] bg-[#F5F7FA]/80 pb-safe shrink-0">
        {installPrompt && (!sidebarCollapsed || isDrawer) && (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="w-full mb-2 flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg bg-[#315B80] text-white text-xs font-medium hover:bg-[#193653] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install App</span>
          </button>
        )}

        <div className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#E3E8EF]">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-[#eef3f8] text-[#193653] flex items-center justify-center font-bold text-xs shrink-0 border border-[#d5e1ed]">
              {user?.fullName.charAt(0) || 'U'}
            </div>
            {(!sidebarCollapsed || isDrawer) && (
              <div className="truncate">
                <div className="text-xs font-semibold text-[#243447] truncate">
                  {user?.fullName}
                </div>
                <div className="text-[10px] text-[#718096] flex items-center gap-1">
                  <Shield className="w-2.5 h-2.5 text-[#315B80]" />
                  <span>{user?.role}</span>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            aria-label="Logout"
            className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[#718096] hover:text-[#DC4545] hover:bg-rose-50 rounded-lg transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh h-dvh bg-[#F5F7FA] overflow-hidden font-sans">
      {/* DESKTOP SIDEBAR (lg+) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-[#E3E8EF] shadow-xs z-20 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* MOBILE / TABLET SLIDE-OUT DRAWER (< lg) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#193653]/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[84vw] max-w-[300px] h-full bg-white shadow-2xl border-r border-[#E3E8EF] z-10 pt-safe">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* MAIN VIEW AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* TOPBAR */}
        <header className="min-h-[56px] pt-safe bg-white border-b border-[#E3E8EF] px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 shrink-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-lg text-[#193653] hover:bg-[#F5F7FA] transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile brand + quick rates */}
            <div className="flex lg:hidden items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-[#193653] truncate">
                {stats?.station?.pumpName || 'PPMS'}
              </span>
            </div>

            {/* Desktop station metadata */}
            {isWorker ? (
              <div className="hidden lg:flex items-center gap-2 text-xs">
                <span className="font-semibold text-[#193653]">
                  {stats?.station?.pumpName || 'Petrol Pump'}
                </span>
                <span className="text-[#E3E8EF]">|</span>
                <span className="text-[#718096]">
                  Shift: <strong className="text-[#243447]">{stats?.shifts.currentActiveShift?.name || 'Active'}</strong>
                </span>
              </div>
            ) : (
              <div className="hidden lg:flex items-center gap-2 text-xs">
                <span className="font-medium text-[#718096]">Location:</span>
                <span className="font-semibold text-[#243447]">
                  {stats?.station?.city || 'Kolkata'}, {stats?.station?.state || 'West Bengal'}
                </span>
                <span className="text-[#E3E8EF]">|</span>
                <span className="text-[#718096]">GSTIN:</span>
                <span className="font-mono font-medium text-[#243447]">
                  {stats?.station?.gstin || '19AAACB1234F1Z8'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Compact live fuel prices on mobile/tablet */}
            <div className="hidden sm:flex lg:hidden items-center gap-1.5 text-[11px] font-semibold">
              <span className="px-2 py-1 rounded-md bg-emerald-50 text-[#16865B] border border-emerald-200/70">
                Petrol ₹{petrol ? petrol.price.toFixed(2) : '--'}
              </span>
              <span className="px-2 py-1 rounded-md bg-amber-50 text-[#C18428] border border-amber-200/70">
                Diesel ₹{diesel ? diesel.price.toFixed(2) : '--'}
              </span>
            </div>

            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 text-[#DC4545] border border-rose-200 text-[11px] font-semibold">
                <WifiOff className="w-3 h-3" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            <LiveClock />

            <Badge variant="info">
              {user?.role === 'OWNER' ? 'Owner' : user?.role === 'MANAGER' ? 'Manager' : 'Worker'}
            </Badge>
          </div>
        </header>

        {/* OFFLINE BANNER */}
        {!isOnline && (
          <div className="bg-[#D97706] text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>No internet connection. Your work is saved on this phone until internet comes back.</span>
          </div>
        )}

        {/* PAGE CONTENT */}
        <main className="flex-1 overflow-y-auto scroll-touch p-3 sm:p-5 lg:p-6 pb-24 md:pb-6">
          <div className="max-w-[1600px] mx-auto w-full">
            <Outlet />
          </div>
        </main>

        {/* MOBILE BOTTOM QUICK-ACTION BAR (< md) */}
        <nav
          aria-label="Mobile quick navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E3E8EF] pb-safe shadow-lg"
        >
          <div className="grid grid-cols-5 h-16">
            {mobileQuickTabs.map((tab) => (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.path === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors min-h-[44px] ${
                    isActive ? 'text-[#193653] font-semibold' : 'text-[#718096]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <tab.icon className={`w-5 h-5 ${isActive ? 'text-[#193653]' : 'text-[#718096]'}`} />
                    <span className="truncate max-w-[60px]">{tab.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
};

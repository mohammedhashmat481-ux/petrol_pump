import React, { useState, useEffect, Suspense, lazy } from 'react';
import {
  CalendarCheck,
  Clock,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Calendar,
  Filter,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  ChevronRight,
  Eye,
  FileText,
  UserPlus,
  ArrowRight,
  Building2,
  Layers,
  BarChart3,
  TrendingUp,
  Percent,
  Check,
  X,
  Users
} from 'lucide-react';
import { api, isAbortError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.js';
import {
  EmployeeAttendanceRecord,
  AttendanceStatus,
  AttendanceDailyResponse,
  AttendanceMonthlyResponse,
  EmployeeScheduleRecord,
  LeaveRequestRecord,
  LeaveType,
  LeaveStatus,
  ShiftMaster,
  User
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { Modal } from '../../components/common/Modal.js';
import { EmptyState } from '../../components/common/EmptyState.js';
import { TableSkeleton } from '../../components/common/Skeleton.js';

const EmployeesPage = lazy(() =>
  import('../employees/EmployeesPage.js').then((m) => ({ default: m.EmployeesPage }))
);

export const AttendancePage: React.FC = () => {
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === 'OWNER' || user?.role === 'MANAGER';

  // Active Tab
  const [activeTab, setActiveTab] = useState<
    'daily' | 'monthly' | 'schedules' | 'leaves' | 'employees' | 'reports'
  >('daily');

  // Loading & State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Daily State
  const [dailyData, setDailyData] = useState<AttendanceDailyResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [selectedShift, setSelectedShift] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Monthly Matrix State
  const [monthlyData, setMonthlyData] = useState<AttendanceMonthlyResponse | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());

  // Schedules State
  const [schedules, setSchedules] = useState<EmployeeScheduleRecord[]>([]);

  // Leaves State
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<string>('ALL');

  // Reports State
  const [reportType, setReportType] = useState<'SUMMARY' | 'LATE' | 'ABSENT' | 'OVERTIME'>('SUMMARY');
  const [reportData, setReportData] = useState<any>(null);

  // Reference lists
  const [shiftsList, setShiftsList] = useState<ShiftMaster[]>([]);
  const [employeesList, setEmployeesList] = useState<User[]>([]);

  // Modals state
  const [isClockInModalOpen, setIsClockInModalOpen] = useState(false);
  const [isClockOutModalOpen, setIsClockOutModalOpen] = useState(false);
  const [clockRemarks, setClockRemarks] = useState('');
  const [selectedShiftForClockIn, setSelectedShiftForClockIn] = useState('');

  // Correction Modal
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [targetAttendance, setTargetAttendance] = useState<EmployeeAttendanceRecord | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('PRESENT');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionOvertime, setCorrectionOvertime] = useState<number>(0);

  // Overtime Modal
  const [isOvertimeModalOpen, setIsOvertimeModalOpen] = useState(false);
  const [otMinutes, setOtMinutes] = useState<number>(30);
  const [otRemarks, setOtRemarks] = useState('');

  // Schedule Modal
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [scheduleEmployeeId, setScheduleEmployeeId] = useState('');
  const [scheduleShiftId, setScheduleShiftId] = useState('');
  const [scheduleEffectiveDate, setScheduleEffectiveDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [scheduleIsRotational, setScheduleIsRotational] = useState(false);
  const [scheduleRotationFrequency, setScheduleRotationFrequency] = useState('WEEKLY');

  // Leave Modal
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [leaveEmployeeId, setLeaveEmployeeId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveType>('CASUAL');
  const [leaveStartDate, setLeaveStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveEndDate, setLeaveEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Initial load
  useEffect(() => {
    fetchReferences();
  }, []);

  const fetchReferences = async () => {
    try {
      const [shifts, users] = await Promise.all([
        api.get<ShiftMaster[]>('/shifts'),
        isManagerOrAdmin ? api.get<User[]>('/users').catch(() => []) : Promise.resolve([])
      ]);
      setShiftsList(shifts);
      setEmployeesList(users.filter((u) => u.status === 'ACTIVE'));
      if (shifts.length > 0) {
        setSelectedShiftForClockIn(shifts[0].id);
        setScheduleShiftId(shifts[0].id);
      }
      if (users.length > 0) {
        setScheduleEmployeeId(users[0].id);
        setLeaveEmployeeId(users[0].id);
      }
    } catch (e) {
      console.error('Failed to load references', e);
    }
  };

  // Fetch data per tab with debounced search & cancellation
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        if (activeTab === 'daily') fetchDailyAttendance(controller.signal);
        else if (activeTab === 'monthly') fetchMonthlyAttendance(controller.signal);
        else if (activeTab === 'schedules') fetchSchedules(controller.signal);
        else if (activeTab === 'leaves') fetchLeaves(controller.signal);
        else if (activeTab === 'reports') fetchReports(controller.signal);
      },
      activeTab === 'daily' && searchQuery ? 300 : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeTab,
    selectedDate,
    selectedShift,
    selectedStatus,
    searchQuery,
    selectedMonth,
    selectedYear,
    leaveStatusFilter,
    reportType
  ]);

  const fetchDailyAttendance = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedDate) params.append('date', selectedDate);
      if (selectedShift !== 'ALL') params.append('shiftMasterId', selectedShift);
      if (selectedStatus !== 'ALL') params.append('status', selectedStatus);
      if (searchQuery) params.append('search', searchQuery);

      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get<AttendanceDailyResponse>(`/attendance${qs}`, { signal });
      if (!signal?.aborted) setDailyData(res);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load daily attendance');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const fetchMonthlyAttendance = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AttendanceMonthlyResponse>(
        `/attendance/monthly?month=${selectedMonth}&year=${selectedYear}`,
        { signal }
      );
      if (!signal?.aborted) setMonthlyData(res);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load monthly attendance');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const fetchSchedules = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<EmployeeScheduleRecord[]>('/attendance/schedules', { signal });
      if (!signal?.aborted) setSchedules(res);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load employee schedules');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const fetchLeaves = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const qs = leaveStatusFilter !== 'ALL' ? `?status=${leaveStatusFilter}` : '';
      const res = await api.get<LeaveRequestRecord[]>(`/attendance/leave${qs}`, { signal });
      if (!signal?.aborted) setLeaves(res);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to load leaves');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const fetchReports = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<any>(`/attendance/reports?type=${reportType}`, { signal });
      if (!signal?.aborted) setReportData(res);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setError(err.message || 'Failed to generate report');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  // Handlers
  const handleClockIn = async () => {
    try {
      await api.post('/attendance/check-in', {
        shiftMasterId: selectedShiftForClockIn || undefined,
        remarks: clockRemarks || undefined
      });
      setIsClockInModalOpen(false);
      setClockRemarks('');
      showToast('Clocked in successfully! Working attendance recorded.');
      fetchDailyAttendance();
    } catch (err: any) {
      alert(err.message || 'Clock in failed');
    }
  };

  const handleClockOut = async () => {
    try {
      await api.post('/attendance/check-out', {
        remarks: clockRemarks || undefined
      });
      setIsClockOutModalOpen(false);
      setClockRemarks('');
      showToast('Clocked out successfully! Total working duration calculated.');
      fetchDailyAttendance();
    } catch (err: any) {
      alert(err.message || 'Clock out failed');
    }
  };

  const handleCorrectionSubmit = async () => {
    if (!targetAttendance) return;
    if (!correctionReason.trim()) {
      alert('Correction reason is mandatory for forecourt audit trail');
      return;
    }
    try {
      await api.post(`/attendance/${targetAttendance.id}/correct`, {
        status: correctionStatus,
        overtimeMinutes: Number(correctionOvertime),
        reason: correctionReason
      });
      setIsCorrectionModalOpen(false);
      setTargetAttendance(null);
      setCorrectionReason('');
      showToast('Attendance corrected & audited successfully.');
      fetchDailyAttendance();
    } catch (err: any) {
      alert(err.message || 'Failed to save attendance correction');
    }
  };

  const handleApproveOvertimeSubmit = async () => {
    if (!targetAttendance) return;
    try {
      await api.post(`/attendance/${targetAttendance.id}/approve-overtime`, {
        approvedMinutes: Number(otMinutes),
        remarks: otRemarks
      });
      setIsOvertimeModalOpen(false);
      setTargetAttendance(null);
      setOtRemarks('');
      showToast('Overtime approved successfully.');
      fetchDailyAttendance();
    } catch (err: any) {
      alert(err.message || 'Failed to approve overtime');
    }
  };

  const handleCreateSchedule = async () => {
    try {
      await api.post('/attendance/schedules', {
        employeeId: scheduleEmployeeId,
        shiftMasterId: scheduleShiftId,
        effectiveDate: scheduleEffectiveDate,
        isRotational: scheduleIsRotational,
        rotationFrequency: scheduleRotationFrequency
      });
      setIsScheduleModalOpen(false);
      showToast('Employee schedule configured successfully.');
      fetchSchedules();
    } catch (err: any) {
      alert(err.message || 'Failed to create schedule');
    }
  };

  const handleDeactivateSchedule = async (id: string) => {
    if (!confirm('Are you sure you want to deactivate this schedule?')) return;
    try {
      await api.delete(`/attendance/schedules/${id}`);
      showToast('Schedule deactivated.');
      fetchSchedules();
    } catch (err: any) {
      alert(err.message || 'Failed to deactivate schedule');
    }
  };

  const handleApplyLeave = async () => {
    try {
      await api.post('/attendance/leave/apply', {
        employeeId: isManagerOrAdmin ? leaveEmployeeId : undefined,
        leaveType,
        startDate: leaveStartDate,
        endDate: leaveEndDate,
        reason: leaveReason
      });
      setIsLeaveModalOpen(false);
      setLeaveReason('');
      showToast('Leave request submitted successfully.');
      fetchLeaves();
    } catch (err: any) {
      alert(err.message || 'Failed to apply leave');
    }
  };

  const handleProcessLeave = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const rejectionReason = status === 'REJECTED' ? prompt('Enter reason for rejection:') : undefined;
    if (status === 'REJECTED' && rejectionReason === null) return;

    try {
      await api.post(`/attendance/leave/${id}/process`, {
        status,
        rejectionReason: rejectionReason || undefined
      });
      showToast(`Leave request ${status.toLowerCase()} successfully.`);
      fetchLeaves();
    } catch (err: any) {
      alert(err.message || 'Failed to process leave request');
    }
  };

  // Helper status color
  const getStatusBadge = (status: AttendanceStatus) => {
    switch (status) {
      case 'PRESENT':
        return <Badge variant="success">Present</Badge>;
      case 'LATE':
        return <Badge variant="warning">Late Arrival</Badge>;
      case 'ABSENT':
        return <Badge variant="danger">Absent</Badge>;
      case 'HALF_DAY':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">Half Day</span>;
      case 'LEAVE':
      case 'ON_LEAVE':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-sky-50 text-sky-700 border border-sky-200">On Leave</span>;
      case 'WEEKLY_OFF':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-700 border border-slate-300">Weekly Off</span>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  // Format minutes to hours & mins
  const formatDuration = (mins?: number | null) => {
    if (!mins && mins !== 0) return '--';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  };

  // Check current worker today record
  const currentWorkerRecord = dailyData?.records.find((r) => r.employeeId === user?.id);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* SUCCESS TOAST */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="w-5 h-5" />
          <span className="text-sm font-medium">{successToast}</span>
        </div>
      )}

      {/* HEADER & QUICK WORKER CONSOLE */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#193653] text-white flex items-center justify-center shadow-sm shrink-0">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight flex flex-wrap items-center gap-2">
                  {isManagerOrAdmin ? 'Staff & Attendance' : 'My Attendance'}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isManagerOrAdmin
                    ? 'Track daily staff attendance, monthly sheets, shift roster, leaves, and staff accounts'
                    : 'Tap Check In when you start work, Check Out when you finish'}
                </p>
              </div>
            </div>
          </div>

          {/* WORKER QUICK CLOCK-IN/OUT CONSOLE */}
          <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <div className="px-2 py-1 min-w-[130px]">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Today Status</div>
              <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5 mt-0.5">
                {currentWorkerRecord ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-[#16865B] animate-pulse" />
                    <span>{currentWorkerRecord.status === 'PRESENT' ? 'Checked In' : currentWorkerRecord.status}</span>
                    <span className="text-slate-400 font-normal">
                      ({formatDuration(currentWorkerRecord.workingDurationMinutes)})
                    </span>
                  </>
                ) : (
                  <span className="text-slate-500">Not Checked In</span>
                )}
              </div>
            </div>

            {!currentWorkerRecord?.checkInTime ? (
              <button
                onClick={() => setIsClockInModalOpen(true)}
                className="px-4 py-2.5 min-h-[44px] bg-[#16865B] hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Clock className="w-4 h-4" />
                <span>Check In Now</span>
              </button>
            ) : !currentWorkerRecord.checkOutTime ? (
              <button
                onClick={() => setIsClockOutModalOpen(true)}
                className="px-4 py-2.5 min-h-[44px] bg-[#DC4545] hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Clock className="w-4 h-4" />
                <span>Check Out Now</span>
              </button>
            ) : (
              <span className="px-3 py-2 min-h-[44px] flex items-center bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold">
                Done for Today
              </span>
            )}

            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-3.5 py-2.5 min-h-[44px] bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Calendar className="w-4 h-4 text-slate-500" />
              <span>Ask Leave</span>
            </button>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div
          className={`mt-4 border-t border-slate-100 pt-4 ${
            isManagerOrAdmin
              ? 'flex items-center gap-2 overflow-x-auto'
              : 'grid grid-cols-2 gap-2'
          }`}
        >
          {(isManagerOrAdmin
            ? [
                { id: 'daily', label: "Today's Attendance", icon: UserCheck },
                { id: 'monthly', label: 'Monthly Sheet', icon: Calendar },
                { id: 'schedules', label: 'Shift Roster', icon: Layers },
                { id: 'leaves', label: 'Leave Requests', icon: FileText },
                { id: 'employees', label: 'Staff List', icon: Users },
                { id: 'reports', label: 'Attendance Report', icon: BarChart3 }
              ]
            : [
                { id: 'daily', label: 'My Attendance', icon: UserCheck },
                { id: 'leaves', label: 'My Leaves', icon: FileText }
              ]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold transition-all ${
                  isManagerOrAdmin ? 'shrink-0' : 'w-full'
                } ${
                  active
                    ? 'bg-[#193653] text-white shadow-xs'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ERROR BANNER */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-3 text-rose-700 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: DAILY ATTENDANCE (SIMPLE WORKER VIEW VS ADMIN ROSTER) */}
      {/* ============================================================== */}
      {activeTab === 'daily' && !isManagerOrAdmin && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3 shadow-xs">
            <span className="text-xs font-bold text-slate-700">Check Date:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-2 min-h-[42px] bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800"
            />
          </div>

          {loading ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
              Loading your attendance...
            </div>
          ) : !currentWorkerRecord ? (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center space-y-3">
              <EmptyState
                icon={CalendarCheck}
                title="No Check-In on This Date"
                description="Tap 'Check In Now' above when you arrive at the pump."
              />
            </div>
          ) : (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-800">{currentWorkerRecord.employee.fullName}</h3>
                  <p className="text-xs text-slate-500">
                    {currentWorkerRecord.shiftMaster ? currentWorkerRecord.shiftMaster.name : 'Pump Duty'}
                  </p>
                </div>
                {getStatusBadge(currentWorkerRecord.status)}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-[11px] text-slate-500 block">Check-In Time</span>
                  <span className="text-base font-mono font-bold text-slate-800">
                    {new Date(currentWorkerRecord.checkInTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true
                    })}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-[11px] text-slate-500 block">Check-Out Time</span>
                  <span className="text-base font-mono font-bold text-slate-800">
                    {currentWorkerRecord.checkOutTime
                      ? new Date(currentWorkerRecord.checkOutTime).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true
                        })
                      : 'Still On Duty'}
                  </span>
                </div>
                <div className="p-3 bg-emerald-50/70 rounded-xl">
                  <span className="text-[11px] text-[#16865B] block">Total Time Worked</span>
                  <span className="text-base font-mono font-bold text-[#16865B]">
                    {formatDuration(currentWorkerRecord.workingDurationMinutes)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'daily' && isManagerOrAdmin && (
        <div className="space-y-4">
          {/* STATS TILES */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Present
              </span>
              <div className="text-xl font-black font-mono text-emerald-600 mt-1">
                {dailyData?.stats.present || 0}
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Late Arrivals
              </span>
              <div className="text-xl font-black font-mono text-amber-600 mt-1">
                {dailyData?.stats.late || 0}
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Half Day
              </span>
              <div className="text-xl font-black font-mono text-indigo-600 mt-1">
                {dailyData?.stats.halfDay || 0}
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                On Leave
              </span>
              <div className="text-xl font-black font-mono text-sky-600 mt-1">
                {dailyData?.stats.leave || 0}
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Absent
              </span>
              <div className="text-xl font-black font-mono text-rose-600 mt-1">
                {dailyData?.stats.absent || 0}
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Working Hours
              </span>
              <div className="text-xl font-black font-mono text-slate-800 mt-1">
                {dailyData?.stats.totalWorkingHours || 0}h
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Overtime Hours
              </span>
              <div className="text-xl font-black font-mono text-purple-600 mt-1">
                {dailyData?.stats.totalOvertimeHours || 0}h
              </div>
            </div>
          </div>

          {/* FILTER BAR */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Date */}
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-indigo-600"
                />
              </div>

              {/* Shift Filter */}
              <select
                value={selectedShift}
                onChange={(e) => setSelectedShift(e.target.value)}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-indigo-600"
              >
                <option value="ALL">All Forecourt Shifts</option>
                {shiftsList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime} - {s.endTime})
                  </option>
                ))}
              </select>

              {/* Status Filter */}
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-indigo-600"
              >
                <option value="ALL">All Statuses</option>
                <option value="PRESENT">Present</option>
                <option value="LATE">Late Arrival</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="LEAVE">Leave</option>
                <option value="ABSENT">Absent</option>
                <option value="WEEKLY_OFF">Weekly Off</option>
              </select>
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-auto sm:min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search staff name / phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-indigo-600"
              />
            </div>
          </div>

          {/* ATTENDANCE TABLE */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Assigned Shift</th>
                    <th className="py-3 px-4">Login Time & Late</th>
                    <th className="py-3 px-4">Logout Time</th>
                    <th className="py-3 px-4">Working Duration</th>
                    <th className="py-3 px-4">Overtime</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Financial Shift</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="p-4">
                        <TableSkeleton rows={5} />
                      </td>
                    </tr>
                  ) : dailyData?.records.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center">
                        <EmptyState
                          icon={CalendarCheck}
                          title="No attendance entries recorded"
                          description="No employee attendance logged for the selected date and filters."
                        />
                      </td>
                    </tr>
                  ) : (
                    dailyData?.records.map((record) => {
                      const checkIn = new Date(record.checkInTime);
                      const checkOut = record.checkOutTime ? new Date(record.checkOutTime) : null;
                      return (
                        <tr key={record.id} className="hover:bg-slate-50/60 transition-colors">
                          {/* Employee */}
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">{record.employee.fullName}</div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <span>{record.employee.role}</span>
                              <span>•</span>
                              <span>{record.employee.phone}</span>
                            </div>
                          </td>

                          {/* Shift */}
                          <td className="py-3.5 px-4 font-medium text-slate-700">
                            {record.shiftMaster ? (
                              <div>
                                <span className="font-semibold text-slate-800">
                                  {record.shiftMaster.name}
                                </span>
                                <div className="text-[10px] text-slate-400">
                                  {record.shiftMaster.startTime} - {record.shiftMaster.endTime}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">Unassigned / General</span>
                            )}
                          </td>

                          {/* Login */}
                          <td className="py-3.5 px-4">
                            <div className="font-mono font-semibold text-slate-800">
                              {checkIn.toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: true
                              })}
                            </div>
                            {record.isLate && (
                              <span className="text-[10px] font-bold text-amber-600 mt-0.5 block">
                                +{record.lateMinutes} mins late
                              </span>
                            )}
                          </td>

                          {/* Logout */}
                          <td className="py-3.5 px-4">
                            {checkOut ? (
                              <div className="font-mono font-semibold text-slate-800">
                                {checkOut.toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true
                                })}
                              </div>
                            ) : (
                              <span className="text-emerald-600 font-semibold text-[11px] flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                Currently On Forecourt
                              </span>
                            )}
                          </td>

                          {/* Duration */}
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-700">
                            {formatDuration(record.workingDurationMinutes)}
                          </td>

                          {/* Overtime */}
                          <td className="py-3.5 px-4">
                            {record.overtimeMinutes > 0 ? (
                              <div>
                                <span className="font-mono font-semibold text-purple-700">
                                  {record.overtimeMinutes}m OT
                                </span>
                                {record.approvedOvertimeMinutes > 0 ? (
                                  <span className="text-[10px] text-emerald-600 font-bold block">
                                    ✓ {record.approvedOvertimeMinutes}m approved
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-amber-600 font-bold block">
                                    Pending Approval
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">--</span>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-4">{getStatusBadge(record.status)}</td>

                          {/* Linked Financial Shift */}
                          <td className="py-3.5 px-4">
                            {record.shiftSessionId ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                Session Connected
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Non-dispensing</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right">
                            {isManagerOrAdmin && (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setTargetAttendance(record);
                                    setCorrectionStatus(record.status);
                                    setCorrectionOvertime(record.overtimeMinutes);
                                    setIsCorrectionModalOpen(true);
                                  }}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-md text-[10px] transition-colors"
                                >
                                  Audit/Correct
                                </button>
                                {record.overtimeMinutes > 0 && record.approvedOvertimeMinutes === 0 && (
                                  <button
                                    onClick={() => {
                                      setTargetAttendance(record);
                                      setOtMinutes(record.overtimeMinutes);
                                      setIsOvertimeModalOpen(true);
                                    }}
                                    className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-md text-[10px] border border-purple-200 transition-colors"
                                  >
                                    Approve OT
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: MONTHLY ATTENDANCE MATRIX & % */}
      {/* ============================================================== */}
      {activeTab === 'monthly' && (
        <div className="space-y-4">
          {/* Month/Year selector */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-600">Select Month & Year:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
              >
                {[
                  'January', 'February', 'March', 'April', 'May', 'June',
                  'July', 'August', 'September', 'October', 'November', 'December'
                ].map((m, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
              >
                {[2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-600">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> P = Present
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> L = Late
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span> HD = Half Day
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span> LV = Leave
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span> WO = Weekly Off
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> A = Absent
              </span>
            </div>
          </div>

          {/* MATRIX GRID TABLE */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3 text-left sticky left-0 bg-slate-50 z-10 min-w-[150px]">
                      Employee
                    </th>
                    {Array.from({ length: monthlyData?.daysInMonth || 30 }, (_, i) => i + 1).map((d) => (
                      <th key={d} className="py-2 px-1 text-center min-w-[28px]">
                        {d}
                      </th>
                    ))}
                    <th className="py-3 px-2 bg-emerald-50/60 text-emerald-800">Pres</th>
                    <th className="py-3 px-2 bg-amber-50/60 text-amber-800">Late</th>
                    <th className="py-3 px-2 bg-indigo-50/60 text-indigo-800">HD</th>
                    <th className="py-3 px-2 bg-rose-50/60 text-rose-800">Abs</th>
                    <th className="py-3 px-2 bg-purple-50/60 text-purple-800">Hours</th>
                    <th className="py-3 px-3 bg-indigo-100/60 text-indigo-900 font-black">Attn %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyData?.employees.map((empSummary) => (
                    <tr key={empSummary.employee.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 text-left font-bold text-slate-800 sticky left-0 bg-white z-10 border-r border-slate-100 shadow-xs">
                        <div className="truncate max-w-[140px]">{empSummary.employee.fullName}</div>
                        <div className="text-[10px] text-slate-400 font-normal">{empSummary.employee.role}</div>
                      </td>
                      {Array.from({ length: monthlyData?.daysInMonth || 30 }, (_, i) => i + 1).map((d) => {
                        const dayInfo = empSummary.days[d];
                        let code = '-';
                        let pillClass = 'text-slate-300';
                        if (dayInfo) {
                          if (dayInfo.status === 'PRESENT') {
                            code = 'P';
                            pillClass = 'bg-emerald-50 text-emerald-700 font-bold';
                          } else if (dayInfo.status === 'LATE') {
                            code = 'L';
                            pillClass = 'bg-amber-50 text-amber-700 font-bold';
                          } else if (dayInfo.status === 'HALF_DAY') {
                            code = 'HD';
                            pillClass = 'bg-indigo-50 text-indigo-700 font-bold';
                          } else if (dayInfo.status === 'LEAVE' || dayInfo.status === 'ON_LEAVE') {
                            code = 'LV';
                            pillClass = 'bg-sky-50 text-sky-700 font-bold';
                          } else if (dayInfo.status === 'WEEKLY_OFF') {
                            code = 'WO';
                            pillClass = 'bg-slate-100 text-slate-500 font-semibold';
                          } else if (dayInfo.status === 'ABSENT') {
                            code = 'A';
                            pillClass = 'bg-rose-50 text-rose-700 font-bold';
                          }
                        }
                        return (
                          <td key={d} className="p-1 text-center">
                            <span className={`inline-block w-6 h-6 leading-6 text-[10px] rounded-md ${pillClass}`}>
                              {code}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-2 px-1 font-mono font-bold text-emerald-700 bg-emerald-50/30">
                        {empSummary.metrics.presentDays}
                      </td>
                      <td className="py-2 px-1 font-mono font-bold text-amber-700 bg-amber-50/30">
                        {empSummary.metrics.lateDays}
                      </td>
                      <td className="py-2 px-1 font-mono font-bold text-indigo-700 bg-indigo-50/30">
                        {empSummary.metrics.halfDays}
                      </td>
                      <td className="py-2 px-1 font-mono font-bold text-rose-700 bg-rose-50/30">
                        {empSummary.metrics.absentDays}
                      </td>
                      <td className="py-2 px-1 font-mono font-bold text-purple-700 bg-purple-50/30">
                        {empSummary.metrics.totalWorkingHours}h
                      </td>
                      <td className="py-2 px-3 font-mono font-black text-indigo-900 bg-indigo-50/50">
                        {empSummary.metrics.attendancePercentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: ROTATIONAL SCHEDULES & ROSTERS */}
      {/* ============================================================== */}
      {activeTab === 'schedules' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-800">Active Shift Rosters & Rotations</h2>
              <p className="text-xs text-slate-500">
                Configure employee schedules, rotational intervals (weekly/bi-weekly), and assigned shifts.
              </p>
            </div>
            {isManagerOrAdmin && (
              <button
                onClick={() => setIsScheduleModalOpen(true)}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Rotational Shift</span>
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Assigned Shift</th>
                  <th className="py-3 px-4">Effective Date</th>
                  <th className="py-3 px-4">Rotation Type</th>
                  <th className="py-3 px-4">Frequency</th>
                  <th className="py-3 px-4">Configured By</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      No active schedules configured. Workers follow default station shifts.
                    </td>
                  </tr>
                ) : (
                  schedules.map((sch) => (
                    <tr key={sch.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 font-bold text-slate-800">
                        {sch.employee.fullName}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-slate-800">{sch.shiftMaster.name}</span>
                        <div className="text-[10px] text-slate-400">
                          {sch.shiftMaster.startTime} - {sch.shiftMaster.endTime}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-700">
                        {new Date(sch.effectiveDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4">
                        {sch.isRotational ? (
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-bold text-[10px]">
                            Rotational
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[10px]">
                            Fixed
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-700">
                        {sch.rotationFrequency || 'Fixed'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {sch.assignedBy.fullName}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {isManagerOrAdmin && (
                          <button
                            onClick={() => handleDeactivateSchedule(sch.id)}
                            className="px-2.5 py-1 text-rose-600 hover:bg-rose-50 rounded-md font-bold text-[11px]"
                          >
                            Deactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: LEAVE MANAGEMENT */}
      {/* ============================================================== */}
      {activeTab === 'leaves' && !isManagerOrAdmin && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-4 py-2.5 min-h-[44px] bg-[#193653] hover:bg-[#315B80] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Ask for Leave</span>
            </button>
          </div>
          {leaves.filter((l) => l.employeeId === user?.id).length === 0 ? (
            <div className="bg-white p-6 rounded-2xl border border-slate-200">
              <EmptyState
                icon={FileText}
                title="No Leave Requests"
                description="Tap 'Ask for Leave' if you need a day off."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {leaves
                .filter((l) => l.employeeId === user?.id)
                .map((leave) => (
                  <div
                    key={leave.id}
                    className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-800">{leave.leaveType} Leave</span>
                      {leave.status === 'APPROVED' ? (
                        <Badge variant="success">Approved</Badge>
                      ) : leave.status === 'REJECTED' ? (
                        <Badge variant="danger">Rejected</Badge>
                      ) : (
                        <Badge variant="warning">Waiting</Badge>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-600">
                      {new Date(leave.startDate).toLocaleDateString('en-IN')} –{' '}
                      {new Date(leave.endDate).toLocaleDateString('en-IN')} ({leave.totalDays} day)
                    </div>
                    <p className="text-xs text-slate-600">{leave.reason}</p>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'leaves' && isManagerOrAdmin && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-600">Filter Status:</span>
              <select
                value={leaveStatusFilter}
                onChange={(e) => setLeaveStatusFilter(e.target.value)}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Leave Requests</option>
                <option value="PENDING">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Submit Leave Request</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Duration & Dates</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Reviewed By</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      No leave requests found.
                    </td>
                  </tr>
                ) : (
                  leaves.map((leave) => (
                    <tr key={leave.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 font-bold text-slate-800">
                        {leave.employee.fullName}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700">
                        {leave.leaveType}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-slate-800">
                          {new Date(leave.startDate).toLocaleDateString('en-IN')} -{' '}
                          {new Date(leave.endDate).toLocaleDateString('en-IN')}
                        </div>
                        <span className="text-[10px] text-slate-400 font-semibold block">
                          Total: {leave.totalDays} day(s)
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                        {leave.reason}
                      </td>
                      <td className="py-3.5 px-4">
                        {leave.status === 'APPROVED' ? (
                          <Badge variant="success">Approved</Badge>
                        ) : leave.status === 'REJECTED' ? (
                          <Badge variant="danger">Rejected</Badge>
                        ) : (
                          <Badge variant="warning">Pending Approval</Badge>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {leave.approvedBy ? leave.approvedBy.fullName : '--'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {isManagerOrAdmin && leave.status === 'PENDING' && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleProcessLeave(leave.id, 'APPROVED')}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-md text-[10px] flex items-center gap-1 transition-colors"
                            >
                              <Check className="w-3 h-3" /> Approve
                            </button>
                            <button
                              onClick={() => handleProcessLeave(leave.id, 'REJECTED')}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-md text-[10px] flex items-center gap-1 transition-colors"
                            >
                              <X className="w-3 h-3" /> Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 5: ATTENDANCE REPORTS */}
      {/* ============================================================== */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Report Category:</span>
              {(['SUMMARY', 'LATE', 'ABSENT', 'OVERTIME'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setReportType(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    reportType === t
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-500 font-semibold">
              Total Found: <span className="font-mono font-bold text-slate-800">{reportData?.totalCount || 0}</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Shift</th>
                  <th className="py-3 px-4">Actual Times</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Metrics Detail</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData?.records?.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      No records found for {reportType} report.
                    </td>
                  </tr>
                ) : (
                  reportData?.records?.map((r: EmployeeAttendanceRecord) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                        {new Date(r.attendanceDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {r.employee.fullName}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {r.shiftMaster ? r.shiftMaster.name : 'Forecourt Shift'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                        {new Date(r.checkInTime).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                        {' -> '}
                        {r.checkOutTime
                          ? new Date(r.checkOutTime).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit'
                            })
                          : 'In Progress'}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-800">
                        {formatDuration(r.workingDurationMinutes)}
                      </td>
                      <td className="py-3 px-4">
                        {reportType === 'LATE' && (
                          <span className="text-amber-600 font-bold">
                            Late by {r.lateMinutes} mins
                          </span>
                        )}
                        {reportType === 'OVERTIME' && (
                          <span className="text-purple-600 font-bold font-mono">
                            {r.overtimeMinutes}m OT ({r.approvedOvertimeMinutes}m approved)
                          </span>
                        )}
                        {reportType === 'ABSENT' && (
                          <span className="text-rose-600 font-bold">Unexcused Absence</span>
                        )}
                        {reportType === 'SUMMARY' && (
                          <span className="text-slate-500">{r.remarks || 'Forecourt attendance'}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">{getStatusBadge(r.status)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'employees' && isManagerOrAdmin && (
        <Suspense
          fallback={
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Loading staff list...
            </div>
          }
        >
          <EmployeesPage />
        </Suspense>
      )}

      {/* ============================================================== */}
      {/* MODAL: WORKER CLOCK IN */}
      {/* ============================================================== */}
      <Modal
        isOpen={isClockInModalOpen}
        onClose={() => setIsClockInModalOpen(false)}
        title="Check In for Duty"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Select your shift and tap Check In to mark today’s attendance.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Your Shift</label>
            <select
              value={selectedShiftForClockIn}
              onChange={(e) => setSelectedShiftForClockIn(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-[#193653]"
            >
              {shiftsList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startTime} - {s.endTime})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Note (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Pump 1 Morning Shift"
              value={clockRemarks}
              onChange={(e) => setClockRemarks(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-[#193653]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsClockInModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleClockIn}
              className="px-5 py-2.5 min-h-[44px] bg-[#16865B] hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Check In Now
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: WORKER CLOCK OUT */}
      {/* ============================================================== */}
      <Modal
        isOpen={isClockOutModalOpen}
        onClose={() => setIsClockOutModalOpen(false)}
        title="Check Out (Finish Duty)"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Tap Check Out when you leave the pump.
          </p>

          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs font-semibold">
            Remember: Also enter your end meter and cash count in "Meter & Sales".
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Note (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Duty finished"
              value={clockRemarks}
              onChange={(e) => setClockRemarks(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-[#193653]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsClockOutModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleClockOut}
              className="px-5 py-2.5 min-h-[44px] bg-[#DC4545] hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Check Out Now
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: MANAGER CORRECTION WITH AUDIT REASON */}
      {/* ============================================================== */}
      <Modal
        isOpen={isCorrectionModalOpen}
        onClose={() => setIsCorrectionModalOpen(false)}
        title="Authorized Attendance Correction"
      >
        <div className="space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            <span className="text-slate-500 font-bold uppercase text-[10px]">Employee:</span>
            <div className="font-bold text-slate-900 mt-0.5">{targetAttendance?.employee.fullName}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Current Status: {targetAttendance?.status} | Login: {targetAttendance?.checkInTime ? new Date(targetAttendance.checkInTime).toLocaleTimeString() : '--'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">New Attendance Status</label>
            <select
              value={correctionStatus}
              onChange={(e) => setCorrectionStatus(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            >
              <option value="PRESENT">Present</option>
              <option value="LATE">Late Arrival</option>
              <option value="HALF_DAY">Half Day</option>
              <option value="LEAVE">Leave</option>
              <option value="ABSENT">Absent</option>
              <option value="WEEKLY_OFF">Weekly Off</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Overtime Minutes</label>
            <input
              type="number"
              value={correctionOvertime}
              onChange={(e) => setCorrectionOvertime(Number(e.target.value))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Audit Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={3}
              placeholder="State mandatory reason for manual correction (e.g. biometric failure, manager approved adjustment)"
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsCorrectionModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleCorrectionSubmit}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Save & Audit
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: OVERTIME APPROVAL */}
      {/* ============================================================== */}
      <Modal
        isOpen={isOvertimeModalOpen}
        onClose={() => setIsOvertimeModalOpen(false)}
        title="Approve Forecourt Overtime"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Authorize overtime minutes worked by {targetAttendance?.employee.fullName}.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Approved Minutes</label>
            <input
              type="number"
              value={otMinutes}
              onChange={(e) => setOtMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Approval Remarks</label>
            <input
              type="text"
              placeholder="e.g. Extended duty for rush hour fueling"
              value={otRemarks}
              onChange={(e) => setOtRemarks(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsOvertimeModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleApproveOvertimeSubmit}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Confirm Approval
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: CONFIGURE ROTATIONAL SCHEDULE */}
      {/* ============================================================== */}
      <Modal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        title="Assign Rotational Shift Schedule"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Employee</label>
            <select
              value={scheduleEmployeeId}
              onChange={(e) => setScheduleEmployeeId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            >
              {employeesList.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Assigned Shift Master</label>
            <select
              value={scheduleShiftId}
              onChange={(e) => setScheduleShiftId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            >
              {shiftsList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startTime} - {s.endTime})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Effective Start Date</label>
            <input
              type="date"
              value={scheduleEffectiveDate}
              onChange={(e) => setScheduleEffectiveDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="isRotationalCheck"
              checked={scheduleIsRotational}
              onChange={(e) => setScheduleIsRotational(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <label htmlFor="isRotationalCheck" className="text-xs font-bold text-slate-700">
              Enable Automatic Rotation
            </label>
          </div>

          {scheduleIsRotational && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Rotation Frequency</label>
              <select
                value={scheduleRotationFrequency}
                onChange={(e) => setScheduleRotationFrequency(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              >
                <option value="WEEKLY">Weekly Rotation</option>
                <option value="BIWEEKLY">Bi-Weekly Rotation (Every 14 Days)</option>
                <option value="MONTHLY">Monthly Rotation</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsScheduleModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleCreateSchedule}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Save Schedule
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* MODAL: APPLY LEAVE */}
      {/* ============================================================== */}
      <Modal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        title="Ask for Leave (Holiday)"
      >
        <div className="space-y-4">
          {isManagerOrAdmin && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Employee</label>
              <select
                value={leaveEmployeeId}
                onChange={(e) => setLeaveEmployeeId(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
              >
                {employeesList.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Leave Type</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as any)}
              className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
            >
              <option value="CASUAL">Normal Leave</option>
              <option value="SICK">Sick / Health Leave</option>
              <option value="EARNED">Paid Leave</option>
              <option value="UNPAID">Unpaid Leave</option>
              <option value="OTHER">Emergency Leave</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">From Date</label>
              <input
                type="date"
                value={leaveStartDate}
                onChange={(e) => setLeaveStartDate(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">To Date</label>
              <input
                type="date"
                value={leaveEndDate}
                onChange={(e) => setLeaveEndDate(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Reason for Leave *</label>
            <textarea
              required
              rows={3}
              placeholder="Write why you need leave..."
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setIsLeaveModalOpen(false)}
              className="px-4 py-2.5 min-h-[44px] border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleApplyLeave}
              className="px-5 py-2.5 min-h-[44px] bg-[#193653] hover:bg-[#315B80] text-white rounded-xl text-xs font-bold shadow-sm"
            >
              Send Leave Request
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

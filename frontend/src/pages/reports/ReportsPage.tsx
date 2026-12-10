import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  Printer,
  RefreshCw,
  AlertCircle,
  FileText,
  IndianRupee,
  Layers,
  Users,
  Fuel,
  Truck,
  Receipt,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Filter
} from 'lucide-react';
import { Suspense, lazy } from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { api } from '../../api/client.js';
import {
  DailySalesReportResponse,
  FinancialReportResponse,
  EmployeeReportResponse,
  StockReportResponse
} from '../../types/index.js';
import { Badge } from '../../components/common/Badge.js';
import { EmptyState } from '../../components/common/EmptyState.js';

const HistoryPage = lazy(() => import('../history/HistoryPage.js'));
const PricingPage = lazy(() =>
  import('../pricing/PricingPage.js').then((m) => ({ default: m.PricingPage }))
);

type ReportTab =
  | 'daily-sales'
  | 'financial'
  | 'employees'
  | 'stock'
  | 'machines'
  | 'nozzles'
  | 'suppliers'
  | 'credit'
  | 'expenses'
  | 'attendance'
  | 'pricing'
  | 'history';

export const ReportsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ReportTab>('daily-sales');
  const [period, setPeriod] = useState<string>('daily');
  const [startDate, setStartDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [endDate, setEndDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Report States
  const [dailySalesReport, setDailySalesReport] = useState<DailySalesReportResponse | null>(null);
  const [financialReport, setFinancialReport] = useState<FinancialReportResponse | null>(null);
  const [employeeReport, setEmployeeReport] = useState<EmployeeReportResponse | null>(null);
  const [stockReport, setStockReport] = useState<StockReportResponse | null>(null);
  const [subReportData, setSubReportData] = useState<any>(null);

  const buildQuery = () => {
    let q = `period=${period}`;
    if (period === 'custom' && startDate && endDate) {
      q += `&startDate=${startDate}&endDate=${endDate}`;
    }
    return q;
  };

  const loadReport = async () => {
    try {
      setLoading(true);
      setError(null);
      const q = buildQuery();

      if (activeTab === 'daily-sales') {
        const data = await api.get<DailySalesReportResponse>(`/reports/daily-sales?${q}`);
        setDailySalesReport(data);
      } else if (activeTab === 'financial') {
        const data = await api.get<FinancialReportResponse>(`/reports/financial?${q}`);
        setFinancialReport(data);
      } else if (activeTab === 'employees') {
        const data = await api.get<EmployeeReportResponse>(`/reports/employees?${q}`);
        setEmployeeReport(data);
      } else if (activeTab === 'stock') {
        const data = await api.get<StockReportResponse>(`/reports/stock?${q}`);
        setStockReport(data);
      } else {
        const data = await api.get<any>(`/reports/${activeTab}?${q}`);
        setSubReportData(data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history' || activeTab === 'pricing') return;
    loadReport();
  }, [activeTab, period]);

  const handleApplyCustomDate = (e: React.FormEvent) => {
    e.preventDefault();
    setPeriod('custom');
    loadReport();
  };

  const handleExportCsv = () => {
    const q = buildQuery();
    const token = localStorage.getItem('ppms_token');
    const url = `/api/v1/reports/export?type=${activeTab}&${q}${token ? `&auth=${token}` : ''}`;
    window.open(url, '_blank');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 print:m-0 print:p-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-sky-600" />
            Reports & History
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Daily sales, cash & money, staff performance, fuel stock, price changes, and full pump activity log
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period selector buttons */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs shadow-2xs">
            {['daily', 'weekly', 'monthly', 'yearly', 'custom'].map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 font-semibold rounded-md capitalize transition-colors ${
                  period === p
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            onClick={loadReport}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            Export CSV
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Custom Date Filter Row */}
      {period === 'custom' && (
        <form
          onSubmit={handleApplyCustomDate}
          className="p-3 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center gap-3 text-xs shadow-2xs print:hidden"
        >
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-sky-600" />
            Custom Date Range:
          </span>
          <div className="flex items-center gap-2">
            <label className="text-slate-500 text-[11px]">From:</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-slate-50/50"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-500 text-[11px]">To:</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
              className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-slate-50/50"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1 bg-sky-600 text-white rounded font-semibold text-xs hover:bg-sky-700 transition-colors"
          >
            Apply Filter
          </button>
        </form>
      )}

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Printable Letterhead (Only visible during print) */}
      <div className="hidden print:block mb-6 border-b pb-4">
        <h2 className="text-lg font-bold text-slate-900">PETROL PUMP MANAGEMENT SYSTEM</h2>
        <p className="text-xs text-slate-600">
          Official Station Audit & Performance Report • Generated on: {new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </p>
        <p className="text-xs text-slate-500">
          Reporting Period: <strong className="uppercase">{period}</strong>
        </p>
      </div>

      {/* Report Types Tab Navigation */}
      <div className="border-b border-slate-200 print:hidden overflow-x-auto">
        <nav className="flex space-x-6 min-w-max">
          {[
            { id: 'daily-sales', label: 'Daily Sales', icon: Fuel },
            { id: 'financial', label: 'Cash & Money', icon: IndianRupee },
            { id: 'employees', label: 'Staff Report', icon: Users },
            { id: 'stock', label: 'Tank Stock', icon: Layers },
            { id: 'machines', label: 'Machines', icon: Fuel },
            { id: 'nozzles', label: 'Nozzles', icon: Fuel },
            { id: 'suppliers', label: 'Suppliers', icon: Truck },
            { id: 'credit', label: 'Credit (Udhaar)', icon: Receipt },
            { id: 'expenses', label: 'Expenses', icon: FileText },
            { id: 'attendance', label: 'Attendance', icon: Clock },
            { id: 'pricing', label: 'Fuel Prices', icon: IndianRupee },
            { id: 'history', label: 'Activity Log', icon: HistoryIcon }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as ReportTab)}
                className={`pb-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-sky-600 text-sky-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ---------------------------------------------------- */}
      {/* 1. DAILY SALES REPORT                                */}
      {/* ---------------------------------------------------- */}
      {activeTab === 'daily-sales' && dailySalesReport && (
        <div className="space-y-4">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Net Sold
              </span>
              <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
                {dailySalesReport.summary.totalNetLitresSold.toLocaleString('en-IN', {
                  minimumFractionDigits: 2
                })}{' '}
                L
              </p>
            </div>

            <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Gross Sales Amount
              </span>
              <p className="text-lg font-mono font-bold text-emerald-700 mt-0.5">
                ₹
                {dailySalesReport.summary.totalSalesAmount.toLocaleString('en-IN', {
                  minimumFractionDigits: 2
                })}
              </p>
            </div>

            <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Calibration Testing
              </span>
              <p className="text-lg font-mono font-bold text-amber-700 mt-0.5">
                {dailySalesReport.summary.totalTestingLiters.toLocaleString('en-IN', {
                  minimumFractionDigits: 2
                })}{' '}
                L
              </p>
            </div>

            <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Nozzle Readings
              </span>
              <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
                {dailySalesReport.summary.totalRecords}
              </p>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
            {dailySalesReport.records.length === 0 ? (
              <EmptyState
                icon={Fuel}
                title="No sales readings recorded for this period"
                description="Select a different date range or complete a shift session to review sales."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Date / Shift</th>
                      <th className="py-2.5 px-3">Attendant</th>
                      <th className="py-2.5 px-3">Machine / Nozzle</th>
                      <th className="py-2.5 px-3">Fuel</th>
                      <th className="py-2.5 px-3 text-right">Opening Meter</th>
                      <th className="py-2.5 px-3 text-right">Closing Meter</th>
                      <th className="py-2.5 px-3 text-right">Testing (L)</th>
                      <th className="py-2.5 px-3 text-right">Net Litres Sold</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-right">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {dailySalesReport.records.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3">
                          <div className="font-mono text-[11px] text-slate-500">
                            {new Date(r.date).toLocaleDateString('en-IN')}
                          </div>
                          <div className="font-semibold text-slate-800">{r.shiftName}</div>
                        </td>

                        <td className="py-2.5 px-3 text-slate-800 font-medium">
                          {r.employeeName}
                        </td>

                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900">{r.machineNumber}</span>
                          <span className="text-[11px] text-slate-400 block">{r.nozzleNumber}</span>
                        </td>

                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          {r.fuelType} ({r.fuelCode})
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                          {r.openingReading.toFixed(3)}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-slate-900 font-bold">
                          {r.closingReading.toFixed(3)}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-amber-600">
                          {r.testingLiters > 0 ? `${r.testingLiters.toFixed(3)} L` : '—'}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                          {r.netLitresSold.toFixed(3)} L
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono">
                          ₹{r.fuelRate.toFixed(2)}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{r.salesAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 2. FINANCIAL REPORT & CASH FLOW                      */}
      {/* ---------------------------------------------------- */}
      {activeTab === 'financial' && financialReport && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Fuel Revenue Breakdown Card */}
            <div className="p-4 bg-white border border-slate-200/80 rounded-xl shadow-xs space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Fuel className="w-3.5 h-3.5 text-sky-600" />
                Fuel Revenue Breakdown
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Petrol (MS):</span>
                  <div className="text-right">
                    <span className="font-mono font-bold text-slate-900">
                      ₹{financialReport.revenueByFuel.petrolRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="text-[10px] text-slate-400 block font-mono">
                      {financialReport.revenueByFuel.petrolLitres.toLocaleString('en-IN')} L
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Diesel (HSD):</span>
                  <div className="text-right">
                    <span className="font-mono font-bold text-slate-900">
                      ₹{financialReport.revenueByFuel.dieselRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="text-[10px] text-slate-400 block font-mono">
                      {financialReport.revenueByFuel.dieselLitres.toLocaleString('en-IN')} L
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2 font-bold text-sm text-slate-900">
                  <span>Total Fuel Sales:</span>
                  <span className="font-mono text-emerald-700">
                    ₹{financialReport.revenueByFuel.totalFuelRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Collections Breakdown Card */}
            <div className="p-4 bg-white border border-slate-200/80 rounded-xl shadow-xs space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                Payment Mode Collections
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Cash in Hand:</span>
                  <span className="font-mono font-bold text-slate-900">
                    ₹{financialReport.paymentCollections.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">UPI Digital:</span>
                  <span className="font-mono font-bold text-sky-700">
                    ₹{financialReport.paymentCollections.upi.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Debit / Credit Card:</span>
                  <span className="font-mono font-bold text-slate-900">
                    ₹{financialReport.paymentCollections.card.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Credit Indents (Udhaar):</span>
                  <span className="font-mono font-bold text-amber-700">
                    ₹{financialReport.paymentCollections.creditSales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 font-bold text-sm text-slate-900">
                  <span>Total Drop Collections:</span>
                  <span className="font-mono text-slate-900">
                    ₹{financialReport.paymentCollections.totalCollected.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            {/* Operating Cashflow & PnL Card */}
            <div className="p-4 bg-white border border-slate-200/80 rounded-xl shadow-xs space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                Cashflow & Operating Balances
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">B2B Credit Recovered (+):</span>
                  <span className="font-mono font-bold text-emerald-700">
                    +₹{financialReport.cashFlowAndPnL.totalCreditCollectionsRecovered.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Approved Expenses (−):</span>
                  <span className="font-mono font-bold text-rose-600">
                    −₹{financialReport.cashFlowAndPnL.totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">OMC Purchases Paid (−):</span>
                  <span className="font-mono font-bold text-rose-600">
                    −₹{financialReport.cashFlowAndPnL.totalPurchaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Total Customer Debtors:</span>
                  <span className="font-mono font-bold text-amber-600">
                    ₹{financialReport.cashFlowAndPnL.totalOutstandingCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 font-bold text-sm text-slate-900">
                  <span>Net Cashflow:</span>
                  <span
                    className={`font-mono ${
                      financialReport.cashFlowAndPnL.netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    ₹{financialReport.cashFlowAndPnL.netCashFlow.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 3. EMPLOYEE PERFORMANCE REPORT                       */}
      {/* ---------------------------------------------------- */}
      {activeTab === 'employees' && employeeReport && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Employee Name</th>
                  <th className="py-2.5 px-3">Role / Designation</th>
                  <th className="py-2.5 px-3 text-center">Shifts Worked</th>
                  <th className="py-2.5 px-3 text-right">Hours Logged</th>
                  <th className="py-2.5 px-3 text-right">Total Litres Dispensed</th>
                  <th className="py-2.5 px-3 text-right">Total Sales (INR)</th>
                  <th className="py-2.5 px-3 text-right">Cash Collected</th>
                  <th className="py-2.5 px-3 text-right">UPI Collected</th>
                  <th className="py-2.5 px-3 text-right">Net Drawer Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {employeeReport.employees.map((emp) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {emp.fullName}
                    </td>

                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-slate-700">{emp.designation}</span>
                      <span className="text-[10px] text-slate-400 block">{emp.role}</span>
                    </td>

                    <td className="py-2.5 px-3 text-center font-bold text-slate-800">
                      {emp.numberOfShifts}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono">
                      {emp.workingHours} hrs
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                      {emp.totalLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                      ₹{emp.totalSales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                      ₹{emp.cashCollection.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-sky-700">
                      ₹{emp.upiCollection.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      <span
                        className={
                          emp.shortageAndExcess >= 0
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                        }
                      >
                        {emp.shortageAndExcess >= 0 ? `+₹${emp.shortageAndExcess.toFixed(2)}` : `−₹${Math.abs(emp.shortageAndExcess).toFixed(2)}`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 4. STOCK RECONCILIATION REPORT                       */}
      {/* ---------------------------------------------------- */}
      {activeTab === 'stock' && stockReport && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Tank Identifier</th>
                  <th className="py-2.5 px-3">Fuel Product</th>
                  <th className="py-2.5 px-3 text-right">Capacity (L)</th>
                  <th className="py-2.5 px-3 text-right">Opening Stock</th>
                  <th className="py-2.5 px-3 text-right">Purchases (+)</th>
                  <th className="py-2.5 px-3 text-right">Sales Dispensed (−)</th>
                  <th className="py-2.5 px-3 text-right">Testing Returns (+)</th>
                  <th className="py-2.5 px-3 text-right">Expected Closing</th>
                  <th className="py-2.5 px-3 text-right">Physical DIP Stock</th>
                  <th className="py-2.5 px-3 text-right">Variance (Δ)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {stockReport.tanks.map((t) => (
                  <tr key={t.tankId} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {t.tankIdentifier}
                    </td>

                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-slate-800">{t.fuelName}</span>
                      <span className="text-[10px] text-slate-400 block">{t.fuelCode}</span>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                      {t.capacityLiters.toLocaleString('en-IN')} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-700">
                      {t.openingStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-emerald-600 font-medium">
                      +{t.purchases.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-rose-600 font-medium">
                      −{t.sales.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-amber-600">
                      +{t.testing.toFixed(2)} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 bg-slate-50/50">
                      {t.expectedClosing.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold text-sky-700">
                      {t.physicalStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      <span
                        className={
                          t.difference >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }
                      >
                        {t.difference >= 0 ? `+${t.difference.toFixed(2)}` : t.difference.toFixed(2)} L
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 5. GENERIC SUB-REPORTS (Machines, Nozzles, etc.)     */}
      {/* ---------------------------------------------------- */}
      {['machines', 'nozzles', 'fuels', 'suppliers', 'credit', 'expenses', 'attendance'].includes(activeTab) && subReportData && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {activeTab.replace('-', ' ')} Summary Report
            </h3>
          </div>

          <div className="p-4">
            <pre className="text-xs bg-slate-50 p-4 rounded-xl border border-slate-200 overflow-x-auto text-slate-800 font-mono">
              {JSON.stringify(subReportData, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {activeTab === 'pricing' && (
        <Suspense
          fallback={
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Loading fuel prices...
            </div>
          }
        >
          <PricingPage />
        </Suspense>
      )}

      {activeTab === 'history' && (
        <Suspense
          fallback={
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Loading activity log...
            </div>
          }
        >
          <HistoryPage />
        </Suspense>
      )}
    </div>
  );
};

export default ReportsPage;

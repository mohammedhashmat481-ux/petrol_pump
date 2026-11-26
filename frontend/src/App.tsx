import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { AppLayout } from './components/layout/AppLayout.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { DashboardPage } from './pages/dashboard/DashboardPage.js';
import { DispensersPage } from './pages/dispensers/DispensersPage.js';
import { TanksPage } from './pages/tanks/TanksPage.js';
import { PricingPage } from './pages/pricing/PricingPage.js';
import { ShiftsPage } from './pages/shifts/ShiftsPage.js';
import { ShiftSessionsPage } from './pages/shifts/ShiftSessionsPage.js';
import { DailySalesPage } from './pages/sales/DailySalesPage.js';
import { CreditPage } from './pages/credit/CreditPage.js';
import { ExpensesPage } from './pages/expenses/ExpensesPage.js';
import { EmployeesPage } from './pages/employees/EmployeesPage.js';
import { SettingsPage } from './pages/settings/SettingsPage.js';
import { StockPage } from './pages/stock/StockPage.js';
import { PurchasesPage } from './pages/purchases/PurchasesPage.js';
import { SuppliersPage } from './pages/suppliers/SuppliersPage.js';
import { ReportsPage } from './pages/reports/ReportsPage.js';
import { HistoryPage } from './pages/history/HistoryPage.js';
import { DiscrepanciesPage } from './pages/discrepancies/DiscrepanciesPage.js';
import { AttendancePage } from './pages/attendance/AttendancePage.js';
import { OwnerSummaryPage } from './pages/owner-summary/OwnerSummaryPage.js';

type UserRole = 'OWNER' | 'MANAGER' | 'WORKER';

const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRoles?: UserRole[] }> = ({
  children,
  allowedRoles
}) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-xs">
        Loading station session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route
              path="owner-summary"
              element={
                <ProtectedRoute allowedRoles={['OWNER']}>
                  <OwnerSummaryPage />
                </ProtectedRoute>
              }
            />
            <Route path="daily-sales" element={<DailySalesPage />} />
            <Route
              path="shift-sessions"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <ShiftSessionsPage />
                </ProtectedRoute>
              }
            />
            <Route path="credit" element={<CreditPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route
              path="stock"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <StockPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="purchases"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <PurchasesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="suppliers"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <SuppliersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="reports"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="discrepancies"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <DiscrepanciesPage />
                </ProtectedRoute>
              }
            />
            <Route path="attendance" element={<AttendancePage />} />
            <Route
              path="history"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <HistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="dispensers"
              element={
                <ProtectedRoute allowedRoles={['OWNER']}>
                  <DispensersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="tanks"
              element={
                <ProtectedRoute allowedRoles={['OWNER']}>
                  <TanksPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="pricing"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <PricingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="shifts"
              element={
                <ProtectedRoute allowedRoles={['OWNER']}>
                  <ShiftsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="employees"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                  <EmployeesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="settings"
              element={
                <ProtectedRoute allowedRoles={['OWNER']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};
export default App;

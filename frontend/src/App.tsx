import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { AppLayout } from './components/layout/AppLayout.js';
import { ErrorBoundary } from './components/common/ErrorBoundary.js';
import { CardSkeleton } from './components/common/Skeleton.js';

// Route-based code splitting for fast initial mobile load
const LoginPage = lazy(() => import('./pages/auth/LoginPage.js').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage.js').then((m) => ({ default: m.DashboardPage })));
const DispensersPage = lazy(() => import('./pages/dispensers/DispensersPage.js').then((m) => ({ default: m.DispensersPage })));
const TanksPage = lazy(() => import('./pages/tanks/TanksPage.js').then((m) => ({ default: m.TanksPage })));
const PricingPage = lazy(() => import('./pages/pricing/PricingPage.js').then((m) => ({ default: m.PricingPage })));
const ShiftsPage = lazy(() => import('./pages/shifts/ShiftsPage.js').then((m) => ({ default: m.ShiftsPage })));
const ShiftSessionsPage = lazy(() => import('./pages/shifts/ShiftSessionsPage.js').then((m) => ({ default: m.ShiftSessionsPage })));
const DailySalesPage = lazy(() => import('./pages/sales/DailySalesPage.js').then((m) => ({ default: m.DailySalesPage })));
const CreditPage = lazy(() => import('./pages/credit/CreditPage.js').then((m) => ({ default: m.CreditPage })));
const ExpensesPage = lazy(() => import('./pages/expenses/ExpensesPage.js').then((m) => ({ default: m.ExpensesPage })));
const EmployeesPage = lazy(() => import('./pages/employees/EmployeesPage.js').then((m) => ({ default: m.EmployeesPage })));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage.js').then((m) => ({ default: m.SettingsPage })));
const StockPage = lazy(() => import('./pages/stock/StockPage.js').then((m) => ({ default: m.StockPage })));
const PurchasesPage = lazy(() => import('./pages/purchases/PurchasesPage.js').then((m) => ({ default: m.PurchasesPage })));
const SuppliersPage = lazy(() => import('./pages/suppliers/SuppliersPage.js').then((m) => ({ default: m.SuppliersPage })));
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage.js').then((m) => ({ default: m.ReportsPage })));
const HistoryPage = lazy(() => import('./pages/history/HistoryPage.js').then((m) => ({ default: m.HistoryPage })));
const DiscrepanciesPage = lazy(() => import('./pages/discrepancies/DiscrepanciesPage.js').then((m) => ({ default: m.DiscrepanciesPage })));
const AttendancePage = lazy(() => import('./pages/attendance/AttendancePage.js').then((m) => ({ default: m.AttendancePage })));
const OwnerSummaryPage = lazy(() => import('./pages/owner-summary/OwnerSummaryPage.js').then((m) => ({ default: m.OwnerSummaryPage })));

type UserRole = 'OWNER' | 'MANAGER' | 'WORKER';

const PageLoader: React.FC = () => (
  <div className="space-y-4 py-2">
    <CardSkeleton count={4} />
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRoles?: UserRole[] }> = ({
  children,
  allowedRoles
}) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA] p-4 sm:p-6">
        <div className="max-w-7xl mx-auto">
          <PageLoader />
        </div>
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
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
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
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
};
export default App;

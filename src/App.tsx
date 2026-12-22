import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/src/lib/queryClient';
import { ThemeProvider } from '@/src/design-system/ThemeProvider';
import { Skeleton, ToastProvider } from '@/src/design-system/primitives';
import { AuthProvider } from '@/src/contexts/AuthContext';
import { ProtectedRoute } from '@/src/components/auth/ProtectedRoute';
import { AppShell } from '@/src/components/Layout/AppShell';
import { useAuth } from '@/src/hooks/useAuth';
import type { UserRole } from '@/src/types/auth';

const WelcomePage = lazy(() => import('@/src/pages/welcome/WelcomePage').then((m) => ({ default: m.WelcomePage })));
const CapabilitiesPage = lazy(() => import('@/src/pages/welcome/WelcomeSubpages').then((m) => ({ default: m.CapabilitiesPage })));
const OneHealthOverviewPage = lazy(() => import('@/src/pages/welcome/WelcomeSubpages').then((m) => ({ default: m.OneHealthOverviewPage })));
const SafetyRolesPage = lazy(() => import('@/src/pages/welcome/WelcomeSubpages').then((m) => ({ default: m.SafetyRolesPage })));
const AccessFaqPage = lazy(() => import('@/src/pages/welcome/WelcomeSubpages').then((m) => ({ default: m.AccessFaqPage })));
const LoginPage = lazy(() => import('@/src/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const PrivacyPage = lazy(() => import('@/src/pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const ForceChangePasswordPage = lazy(() => import('@/src/pages/ForceChangePasswordPage').then((m) => ({ default: m.ForceChangePasswordPage })));
const DashboardRoutePage = lazy(() => import('@/src/pages/DashboardRoutePage').then((m) => ({ default: m.DashboardRoutePage })));

const PredictPage = lazy(() => import('@/src/pages/PredictPage').then((m) => ({ default: m.PredictPage })));
const HistoryPage = lazy(() => import('@/src/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const LabQueuePage = lazy(() => import('@/src/pages/LabQueuePage').then((m) => ({ default: m.LabQueuePage })));

const AnalyticsPage = lazy(() => import('@/src/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const ComparePage = lazy(() => import('@/src/pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const PathogenExplorerPage = lazy(() => import('@/src/pages/PathogenExplorerPage').then((m) => ({ default: m.PathogenExplorerPage })));
const AntibiogramPage = lazy(() => import('@/src/pages/AntibiogramPage').then((m) => ({ default: m.AntibiogramPage })));
const HotspotsPage = lazy(() => import('@/src/pages/HotspotsPage').then((m) => ({ default: m.HotspotsPage })));
const EwsForecastPage = lazy(() => import('@/src/pages/EwsForecastPage').then((m) => ({ default: m.EwsForecastPage })));
const AmuResistancePage = lazy(() => import('@/src/pages/AmuResistancePage').then((m) => ({ default: m.AmuResistancePage })));
const SamplingSitesPage = lazy(() => import('@/src/pages/SamplingSitesPage').then((m) => ({ default: m.SamplingSitesPage })));
const DataQualityPage = lazy(() => import('@/src/pages/DataQualityPage').then((m) => ({ default: m.DataQualityPage })));
const BulkImportPage = lazy(() => import('@/src/pages/BulkImportPage').then((m) => ({ default: m.BulkImportPage })));

const CasesPage = lazy(() => import('@/src/pages/CasesPage').then((m) => ({ default: m.CasesPage })));
const CaseDetailPage = lazy(() => import('@/src/pages/CaseDetailPage').then((m) => ({ default: m.CaseDetailPage })));
const AlertsPage = lazy(() => import('@/src/pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const ActionsPage = lazy(() => import('@/src/pages/ActionsPage').then((m) => ({ default: m.ActionsPage })));

const GuidancePage = lazy(() => import('@/src/pages/GuidancePage').then((m) => ({ default: m.GuidancePage })));
const RootCausesPage = lazy(() => import('@/src/pages/RootCausesPage').then((m) => ({ default: m.RootCausesPage })));
const OneHealthPage = lazy(() => import('@/src/pages/OneHealthPage').then((m) => ({ default: m.OneHealthPage })));

const ReportsPage = lazy(() => import('@/src/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const ActivityPage = lazy(() => import('@/src/pages/ActivityPage').then((m) => ({ default: m.ActivityPage })));
const ModelCardPage = lazy(() => import('@/src/pages/ModelCardPage').then((m) => ({ default: m.ModelCardPage })));
const ModellingPage = lazy(() => import('@/src/pages/ModellingPage').then((m) => ({ default: m.ModellingPage })));
const SettingsPage = lazy(() => import('@/src/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const RoleRoutingPage = lazy(() => import('@/src/pages/RoleRoutingPage').then((m) => ({ default: m.RoleRoutingPage })));
const AdminUsersPage = lazy(() => import('@/src/pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AdminAuditPage = lazy(() => import('@/src/pages/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })));
const AdminGlassPage = lazy(() => import('@/src/pages/AdminGlassPage').then((m) => ({ default: m.AdminGlassPage })));
const NotFoundPage = lazy(() => import('@/src/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

const CLINICAL_AND_ANALYST: UserRole[] = ['admin', 'analyst', 'clinician'];
const ANALYST_AND_ADMIN: UserRole[] = ['admin', 'analyst'];
const ADMIN_ONLY: UserRole[] = ['admin'];

function RouteFallback() {
  return (
    <div className="p-6 space-y-3">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

function RootRedirect() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return <RouteFallback />;
  }
  return <Navigate to={isAuthenticated ? '/dashboard' : '/welcome'} replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<RootRedirect />} />
                  <Route path="/welcome" element={<WelcomePage />} />
                  <Route path="/welcome/capabilities" element={<CapabilitiesPage />} />
                  <Route path="/welcome/one-health" element={<OneHealthOverviewPage />} />
                  <Route path="/welcome/safety" element={<SafetyRolesPage />} />
                  <Route path="/welcome/access" element={<AccessFaqPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />

                  {/* Mandatory Password Change Gate */}
                  <Route
                    path="/force-change-password"
                    element={
                      <ProtectedRoute allowWhenMustChangePassword>
                        <ForceChangePasswordPage />
                      </ProtectedRoute>
                    }
                  />

                  {/* Authenticated Application Shell */}
                  <Route
                    element={
                      <ProtectedRoute>
                        <AppShell />
                      </ProtectedRoute>
                    }
                  >
                    <Route path="/dashboard" element={<DashboardRoutePage />} />

                    <Route
                      path="/predict"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <PredictPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/history" element={<HistoryPage />} />
                    <Route
                      path="/lab-queue"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <LabQueuePage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="/analytics" element={<AnalyticsPage />} />
                    <Route path="/compare" element={<ComparePage />} />
                    <Route path="/compare-analytics" element={<ComparePage />} />
                    <Route path="/pathogen-explorer" element={<PathogenExplorerPage />} />
                    <Route path="/antibiogram" element={<AntibiogramPage />} />
                    <Route path="/hotspots" element={<HotspotsPage />} />
                    <Route path="/ews-forecast" element={<EwsForecastPage />} />
                    <Route path="/amu-resistance" element={<AmuResistancePage />} />
                    <Route path="/amu" element={<AmuResistancePage />} />
                    <Route path="/sampling-sites" element={<SamplingSitesPage />} />
                    <Route
                      path="/data-quality"
                      element={
                        <ProtectedRoute allowedRoles={ANALYST_AND_ADMIN}>
                          <DataQualityPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/bulk-import"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <BulkImportPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/cases"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <CasesPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/cases/:id"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <CaseDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/alerts" element={<AlertsPage />} />
                    <Route
                      path="/actions"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <ActionsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/guidance"
                      element={
                        <ProtectedRoute allowedRoles={CLINICAL_AND_ANALYST}>
                          <GuidancePage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/root-causes" element={<RootCausesPage />} />
                    <Route path="/one-health" element={<OneHealthPage />} />

                    <Route path="/reports" element={<ReportsPage />} />
                    <Route path="/activity" element={<ActivityPage />} />
                    <Route path="/model-card" element={<ModelCardPage />} />
                    <Route path="/modelling" element={<ModellingPage />} />
                    <Route path="/settings" element={<SettingsPage />} />

                    <Route
                      path="/role-routing"
                      element={
                        <ProtectedRoute allowedRoles={ADMIN_ONLY}>
                          <RoleRoutingPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/users"
                      element={
                        <ProtectedRoute allowedRoles={ADMIN_ONLY}>
                          <AdminUsersPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/audit"
                      element={
                        <ProtectedRoute allowedRoles={ADMIN_ONLY}>
                          <AdminAuditPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/glass"
                      element={
                        <ProtectedRoute allowedRoles={ADMIN_ONLY}>
                          <AdminGlassPage />
                        </ProtectedRoute>
                      }
                    />
                  </Route>

                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

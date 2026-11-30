import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/src/hooks/useAuth';
import { Skeleton } from '@/src/design-system/primitives';
import { ForbiddenPage } from '@/src/pages/ForbiddenPage';
import type { UserRole } from '@/src/types/auth';

export interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  allowWhenMustChangePassword?: boolean;
  children: React.ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  allowWhenMustChangePassword = false,
  children,
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-primary)]">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (user.must_change_password && !allowWhenMustChangePassword) {
    return <Navigate to="/force-change-password" replace />;
  }

  if (!user.must_change_password && allowWhenMustChangePassword) {
    return <Navigate to="/dashboard" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <ForbiddenPage requiredRoles={allowedRoles} />;
  }

  return <>{children}</>;
}

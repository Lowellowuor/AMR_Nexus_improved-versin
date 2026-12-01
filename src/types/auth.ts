export type UserRole = 'admin' | 'analyst' | 'clinician' | 'viewer';

export interface AuthUser {
  id: string;
  email: string;
  full_name?: string;
  role: UserRole;
  county?: string | null;
  must_change_password?: boolean;
  is_active?: boolean;
  created_at?: string;
  last_login_at?: string | null;
}

export interface AdminUserProvisionResponse extends AuthUser {
  temporary_password?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type?: string;
  user?: AuthUser;
  must_change_password?: boolean;
}

export interface BootstrapStatusResponse {
  needs_setup: boolean;
  requires_token?: boolean;
  env?: string;
}

export interface BootstrapAdminRequest {
  email: string;
  full_name: string;
  password: string;
  bootstrap_token?: string;
}

export interface ForceChangePasswordRequest {
  new_password: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

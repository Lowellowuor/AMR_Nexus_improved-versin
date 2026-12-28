export type UserRole = 'admin' | 'analyst' | 'clinician' | 'viewer';

export interface AuthUser {
  id: string;
  email: string;
  full_name?: string;
  role: UserRole;
  county?: string | null;
  must_change_password?: boolean;
  mfa_enabled?: boolean;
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
  totp_code?: string;
  recovery_code?: string;
}

export interface LoginResponse {
  access_token?: string;
  token_type?: string;
  user?: AuthUser;
  must_change_password?: boolean;
  mfa_required?: boolean;
  detail?: string;
}

export type LoginResult =
  | { mfaRequired: true; message: string }
  | { mfaRequired: false; user: AuthUser };

export interface MfaSetupResponse {
  secret: string;
  otpauth_uri: string;
  issuer: string;
}

export interface MfaVerifyResponse {
  mfa_enabled: boolean;
  recovery_codes: string[];
}

export type BreakGlassReasonCode =
  | 'emergency_sepsis'
  | 'patient_transfer'
  | 'outbreak_investigation'
  | 'code_blue_icu';

export interface BreakGlassRequest {
  target_county: string;
  reason_code: BreakGlassReasonCode;
  justification: string;
  resource?: string;
}

export interface BreakGlassActivateResponse {
  id: string;
  target_county: string;
  reason_code: BreakGlassReasonCode;
  granted_at: string;
  expires_at: string;
  review_required_within_hours: number;
}

export interface BreakGlassSession {
  id: string;
  user_id: string;
  actor_email: string;
  actor_role: UserRole;
  target_county: string;
  resource?: string | null;
  reason_code: BreakGlassReasonCode | string;
  justification: string;
  granted_at: string;
  expires_at: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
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

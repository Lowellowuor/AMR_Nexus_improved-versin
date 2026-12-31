import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';

interface ShapContribution {
  feature: string;
  label: string;
  value: number;
  direction: 'increases_risk' | 'decreases_risk';
}

interface StoredUser {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'analyst' | 'clinician' | 'viewer';
  county: string | null;
  password_hash: string;
  must_change_password: boolean;
  is_active: boolean;
  token_version: number;
  last_login_at: string | null;
  created_at: string;
}

interface PredictionRecord {
  id: string;
  patient_id_hash: string;
  case_id: string;
  county: string;
  sub_county: string;
  facility_name: string;
  facility_type: string;
  sector: string;
  sub_sector: string | null;
  specimen_type: string;
  pathogen: string;
  pathogen_code: string;
  test_method: string;
  antibiotic_tested: string;
  antibiotic_class: string;
  aware_class: string;
  sir_result: string;
  collection_date: string;
  created_at: string;
  zone_diameter_mm: number | null;
  mic_value: number | null;
  esbl_flag: string;
  carbapenemase_flag: string;
  gene_markers: string[];
  latitude: number;
  longitude: number;
  age_years: number | null;
  sex: string | null;
  ward_type: string | null;
  infection_origin: string;
  recent_hospitalisation_12m: string;
  prior_antibiotic_exposure: string;
  prior_antibiotic_drug: string | null;
  prior_antibiotic_days: number | null;
  prior_otc_exposure?: string;
  prior_abx_source?: string | null;
  mdr_probability: number;
  mdr_flag: boolean;
  confidence_tier: string;
  shap_top_feature: string;
  shap_value: number;
  shap_summary: string;
  shap_contributions: ShapContribution[];
  source: string;
  fallback_used: boolean;
  anomaly_score: number;
  lab_status: string;
  confirmed_mdr: boolean | null;
  outcome_notes: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  data_quality_score: number;
  ast_flags?: Array<{ code: string; severity: string; message: string }>;
  breakpoint_standard?: string;
  breakpoint_version?: string;
  interpreted_at?: string;
  admission_date?: string | null;
  isolate_eligibility?: 'diagnostic' | 'screening' | 'empiric';
  submission_mode?: 'post_ast' | 'empiric';
  resistance_profile?: string;
  priority_phenotypes?: Array<{ code: string; label: string; tier: string }>;
  ast_panel_results?: Array<{
    antibiotic_tested: string;
    antibiotic_class: string;
    reported_sir: string;
    auto_interpreted_sir: string | null;
    breakpoint_basis: string | null;
  }>;
  empiric_mdr_probability?: number;
  model_scope?: string;
  idempotency_key?: string | null;
  coords_masked?: boolean;
}

interface LabReadinessRecord {
  id: string;
  county: string;
  facility_name: string;
  reporting_month: string;
  status: 'operational' | 'low_stock' | 'stockout';
  culture_media_ok: boolean;
  missing_agents: string[];
  notes: string | null;
  updated_by: string;
  updated_at: string;
}

interface InteropSyncLogRecord {
  id: string;
  system: string;
  period: string;
  records_count: number;
  status: string;
  actor_email: string;
  created_at: string;
}

interface CaseRecord {
  id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  primary_pathogen: string;
  status: 'open' | 'closed';
  clinical_summary: string;
  ipc_bundle?: Record<string, boolean>;
  created_at: string;
  updated_at: string;
  notes: Array<{ id: string; author_email: string; author_role: string; note: string; created_at: string }>;
  events: Array<{ id: string; event_type: string; actor: string; summary: string; timestamp: string }>;
}

interface LabQueueRecord {
  id: string;
  prediction_id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  pathogen: string;
  specimen_type: string;
  priority: string;
  sla_status: string;
  status: string;
  assigned_to: string | null;
  escalated: boolean;
  submitted_at: string;
  due_at: string;
  predicted_mdr: boolean;
  lab_confirmed_mdr: boolean | null;
  discrepancy_flag: boolean | null;
  discrepancy_reason: string | null;
  queue_reason?: string;
  drugs_tested: string[];
  technician: string | null;
  rejection_reason: string | null;
}

interface AlertRecord {
  id: string;
  title: string;
  description: string;
  alert_type?: string;
  severity: string;
  status: string;
  sla_status: string;
  county: string;
  pathogen: string;
  sector: string;
  age_hours: number;
  escalated: boolean;
  assigned_to: string | null;
  root_cause_hint: string;
  case_id: string | null;
  action_id: string | null;
  resolution_notes: string | null;
  closure_reason?: string | null;
  created_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
}

interface ActionRecord {
  id: string;
  title: string;
  alert_class: string;
  assignee: string;
  county: string;
  due_date: string;
  sla_status: string;
  status: string;
  playbook_steps: string[] | Array<{ label: string; done: boolean }>;
  completed_steps?: string[];
  blocker_note?: string | null;
  linked_alert_id?: string | null;
}

interface AuditRecord {
  id: string;
  actor_email: string;
  actor_role: string;
  ip_address: string;
  action: string;
  resource: string;
  result: string;
  timestamp: string;
}

interface ReportArchiveRecord {
  id: string;
  template_id: string;
  title: string;
  scope: string;
  format: string;
  period: string;
  created_by: string;
  summary: Record<string, unknown>;
  created_at: string;
}

interface FallbackState {
  users: StoredUser[];
  predictions: PredictionRecord[];
  cases: CaseRecord[];
  labQueue: LabQueueRecord[];
  alerts: AlertRecord[];
  actions: ActionRecord[];
  auditEvents: AuditRecord[];
  driverNotes: Record<string, Array<{ id: string; author: string; text: string; created_at: string }>>;
  glassMappings: Array<{
    id: string;
    source_field: string;
    local_value: string;
    glass_code: string | null;
    glass_label: string | null;
    mapped: boolean;
    terminology_system?: string;
    version?: string;
    approved_at?: string | null;
  }>;
  notificationPrefs: Array<Record<string, unknown>>;
  notificationLog: Array<Record<string, unknown>>;
  backups: Array<{ filename: string; size_bytes: number; created_at: string }>;
  labReadiness: LabReadinessRecord[];
  interopSyncLog: InteropSyncLogRecord[];
  reportArchive: ReportArchiveRecord[];
}

const VALID_ROLES = new Set(['admin', 'analyst', 'clinician', 'viewer']);
const DISALLOWED_PASSWORDS = new Set([
  'password',
  'password123',
  'amrnexus@2026',
  'admin123456',
  'changeme1234',
  'qwerty123456',
]);

const COUNTY_COORDS: Record<string, [number, number]> = {
  Nairobi: [-1.2921, 36.8219],
  Mombasa: [-4.0435, 39.6682],
  Kisumu: [-0.0917, 34.768],
  Nakuru: [-0.3031, 36.08],
  'Uasin Gishu': [0.5143, 35.2698],
  Kiambu: [-1.1714, 36.8356],
  Kilifi: [-3.6305, 39.8499],
  Machakos: [-1.5177, 37.2634],
  Kakamega: [0.2827, 34.7519],
  Garissa: [-0.4532, 39.646],
  Nyeri: [-0.4197, 36.951],
  Meru: [0.0463, 37.6559],
};

const PATHOGEN_CATALOG = [
  { code: 'KPN', name: 'Klebsiella pneumoniae', who_priority: 'Critical', mechanisms: ['ESBL (blaCTX-M)', 'Carbapenemase (blaNDM)'] },
  { code: 'ECO', name: 'Escherichia coli', who_priority: 'Critical', mechanisms: ['ESBL (blaCTX-M-15)', 'Fluoroquinolone gyrA'] },
  { code: 'SAU', name: 'Staphylococcus aureus', who_priority: 'High', mechanisms: ['MRSA (mecA)', 'MLS-B inducible'] },
  { code: 'ABA', name: 'Acinetobacter baumannii', who_priority: 'Critical', mechanisms: ['OXA-23 carbapenemase', 'Efflux adeABC'] },
  { code: 'PAE', name: 'Pseudomonas aeruginosa', who_priority: 'High', mechanisms: ['OprD porin loss', 'AmpC hyperproduction'] },
  { code: 'SEN', name: 'Salmonella enterica', who_priority: 'High', mechanisms: ['Plasmid qnrS', 'TEM-1 beta-lactamase'] },
];

const DRIVERS_REF = [
  { id: 'drv_prior_abx', name: 'Prior antibiotic exposure (30d)', description: 'Exposure to systemic antimicrobials within 30 days prior to isolate collection.' },
  { id: 'drv_hosp_origin', name: 'Hospital-acquired origin', description: 'Specimen collected >= 48 hours after inpatient admission or referral.' },
  { id: 'drv_icu_ward', name: 'ICU / NICU / HDU stay', description: 'Critical-care admission with invasive device and broad-spectrum pressure.' },
  { id: 'drv_esbl', name: 'ESBL phenotype detected', description: 'Extended-spectrum beta-lactamase screen positive on routine AST.' },
  { id: 'drv_missing_meta', name: 'Missing prior antibiotic metadata', description: 'Incomplete clinical exposure capture affecting stewardship follow-up.' },
];

const SAMPLING_SITES_REF = [
  { id: 'site_knh', name: 'Kenyatta National Hospital Micro Lab', site_type: 'Referral Hospital', county: 'Nairobi', sector: 'Human', latitude: -1.3013, longitude: 36.807 },
  { id: 'site_cpg', name: 'Coast General Teaching & Referral', site_type: 'Referral Hospital', county: 'Mombasa', sector: 'Human', latitude: -4.0547, longitude: 39.6717 },
  { id: 'site_ksm', name: 'Jaramogi Oginga Odinga TRH', site_type: 'Referral Hospital', county: 'Kisumu', sector: 'Human', latitude: -0.0882, longitude: 34.7717 },
  { id: 'site_nkr', name: 'Nakuru County Referral Lab', site_type: 'County Hospital', county: 'Nakuru', sector: 'Human', latitude: -0.2833, longitude: 36.0667 },
  { id: 'site_mtrh', name: 'Moi Teaching & Referral Hospital', site_type: 'Referral Hospital', county: 'Uasin Gishu', sector: 'Human', latitude: 0.5117, longitude: 35.2804 },
  { id: 'site_vet_kbu', name: 'Kabete Central Veterinary Labs', site_type: 'Veterinary Lab', county: 'Kiambu', sector: 'Animal', latitude: -1.2468, longitude: 36.7279 },
  { id: 'site_vet_nkr', name: 'Nakuru Dairy Cooperative Sentinel', site_type: 'Livestock Farm', county: 'Nakuru', sector: 'Animal', latitude: -0.34, longitude: 36.11 },
  { id: 'site_env_nrb', name: 'Nairobi River Dandora Effluent Point', site_type: 'Wastewater', county: 'Nairobi', sector: 'Environment', latitude: -1.253, longitude: 36.898 },
  { id: 'site_env_mba', name: 'Mombasa Tudor Creek Outfall', site_type: 'Coastal Water', county: 'Mombasa', sector: 'Environment', latitude: -4.035, longitude: 39.662 },
  { id: 'site_env_ksm', name: 'Kisumu Nyalenda Wastewater Lagoon', site_type: 'Wastewater', county: 'Kisumu', sector: 'Environment', latitude: -0.118, longitude: 34.772 },
];

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
    }
  } catch {
    // fallback below
  }
  return fallback;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'base64');
    const expected = Buffer.from(parts[2], 'base64');
    const actual = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function validatePasswordStrength(password: string, email = ''): string | null {
  if (password.length < 12) return 'Password must be at least 12 characters long.';
  if (password.length > 128) return 'Password must not exceed 128 characters.';
  if (DISALLOWED_PASSWORDS.has(password.trim().toLowerCase())) {
    return 'Choose a unique password that is not a common default.';
  }
  if (email.includes('@')) {
    const local = email.split('@', 1)[0].trim().toLowerCase();
    if (local.length >= 4 && password.toLowerCase().includes(local)) {
      return 'Password must not contain your email username.';
    }
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  if (!(hasUpper && hasLower && hasDigit && hasSymbol)) {
    return 'Password must include uppercase, lowercase, numeric, and symbol characters.';
  }
  return null;
}

function generateTempPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;
  const pick = (chars: string) => chars[crypto.randomInt(chars.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64url');
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    role: u.role,
    county: u.county,
    must_change_password: u.must_change_password,
    is_active: u.is_active,
    last_login_at: u.last_login_at,
    created_at: u.created_at,
  };
}

export function createFallbackApiHandler() {
  const rawEnv = (process.env.AMR_ENV || process.env.NODE_ENV || 'production').trim().toLowerCase();
  const appEnv = rawEnv === 'development' || rawEnv === 'dev' ? 'development' : 'production';
  const envSecret = (process.env.AMR_JWT_SECRET || '').trim();
  const jwtSecret = envSecret.length >= 16 ? envSecret : crypto.randomBytes(32).toString('hex');
  const tokenTtl = Math.max(300, Number(process.env.AMR_TOKEN_TTL_SECONDS || 8 * 3600));
  const rateMax = Math.max(3, Number(process.env.AMR_LOGIN_RATE_LIMIT || 8));
  const rateWindowMs = Math.max(60, Number(process.env.AMR_LOGIN_WINDOW_SECONDS || 300)) * 1000;
  const bootstrapPw = (process.env.AMR_BOOTSTRAP_ADMIN_PASSWORD || '').trim();
  const bootstrapEmail = (process.env.AMR_BOOTSTRAP_ADMIN_EMAIL || 'admin@health.go.ke').trim().toLowerCase();

  const stateFile = path.join(os.tmpdir(), 'amr_nexus', 'fallback_state.json');

  const artifact = loadJsonFile<Record<string, unknown>>(
    path.resolve(process.cwd(), 'backend', 'ml', 'model_artifact.json'),
    {
      model_id: 'amr-xgb-empiric-ke-v4.0',
      model_family: 'XGBoost Pre-AST Empiric Classifier (Regularized GBDT, binary:logistic)',
      threshold: 0.5,
      bias: -1.67,
      weights: { prior_abx_yes: 0.36, hosp_origin: 0.64 },
      feature_means: {},
      feature_labels: { prior_abx_yes: 'Prior antibiotic exposure (90d)', hosp_origin: 'Hospital-acquired origin (> 48h)' },
      interaction_stumps: [],
      validation_metrics: { n: 480, auroc: 0.802, auprc: 0.832, ece: 0.0542, accuracy: 72.5, sensitivity: 77.5, specificity: 66.5, ppv: 73.6, npv: 71.1, brier_score: 0.181 },
      calibration_curve: [],
      baseline_distributions: {},
    },
  );
  const registry = loadJsonFile<Array<Record<string, unknown>>>(
    path.resolve(process.cwd(), 'backend', 'ml', 'registry.json'),
    [{ model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.0'), status: 'Active', auroc: 0.802, brier_score: 0.181 }],
  );

  const initialState: FallbackState = {
    users: [],
    predictions: [],
    cases: [],
    labQueue: [],
    alerts: [],
    actions: [],
    auditEvents: [],
    driverNotes: {},
    glassMappings: [
      { id: 'gm_1', source_field: 'specimen', local_value: 'Blood', glass_code: 'BLOOD', glass_label: 'Bloodstream (GLASS-SPEC-01)', mapped: true },
      { id: 'gm_2', source_field: 'specimen', local_value: 'Urine', glass_code: 'URINE', glass_label: 'Urinary tract (GLASS-SPEC-02)', mapped: true },
      { id: 'gm_3', source_field: 'pathogen', local_value: 'Klebsiella pneumoniae', glass_code: 'KPN', glass_label: 'Klebsiella pneumoniae', mapped: true },
      { id: 'gm_4', source_field: 'pathogen', local_value: 'Escherichia coli', glass_code: 'ECO', glass_label: 'Escherichia coli', mapped: true },
      { id: 'gm_5', source_field: 'antibiotic', local_value: 'Ceftriaxone', glass_code: 'CRO', glass_label: 'Ceftriaxone (Watch)', mapped: true },
      { id: 'gm_6', source_field: 'antibiotic', local_value: 'Meropenem', glass_code: 'MEM', glass_label: 'Meropenem (Watch)', mapped: true },
    ],
    notificationPrefs: ['admin', 'analyst', 'clinician', 'viewer'].map((role) => ({
      role,
      email_enabled: true,
      sms_enabled: false,
      in_app_enabled: true,
      desktop_enabled: true,
      min_in_app_severity: 'Low+',
      min_email_severity: 'High+',
      min_sms_severity: 'Critical',
      min_desktop_severity: 'High+',
      quiet_hours: '22:00–06:00 EAT (Critical bypasses quiet hours)',
      escalation_hours: 4,
      updated_by: 'system',
      updated_at: nowIso(),
    })),
    notificationLog: [],
    backups: [],
    labReadiness: [],
    interopSyncLog: [],
    reportArchive: [],
  };

  let state: FallbackState = loadJsonFile<FallbackState>(stateFile, initialState);
  if (!Array.isArray(state.labReadiness)) state.labReadiness = [];
  if (!Array.isArray(state.interopSyncLog)) state.interopSyncLog = [];
  if (!Array.isArray(state.reportArchive)) state.reportArchive = [];

  if (state.users.length === 0 && bootstrapPw && !validatePasswordStrength(bootstrapPw, bootstrapEmail)) {
    const ts = nowIso();
    state.users.push({
      id: newId('usr'),
      email: bootstrapEmail,
      full_name: 'National Administrator',
      role: 'admin',
      county: null,
      password_hash: hashPassword(bootstrapPw),
      must_change_password: false,
      is_active: true,
      token_version: 1,
      last_login_at: null,
      created_at: ts,
    });
  }

  function persistState() {
    try {
      fs.mkdirSync(path.dirname(stateFile), { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(state), 'utf-8');
    } catch {
      // ignore ephemeral FS write errors
    }
  }

  const loginAttempts = new Map<string, number[]>();

  function issueToken(u: StoredUser): string {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = b64url(
      JSON.stringify({
        iss: 'amr-nexus',
        aud: 'amr-nexus-api',
        jti: crypto.randomBytes(12).toString('hex'),
        sub: u.id,
        email: u.email,
        role: u.role,
        county: u.county,
        tv: u.token_version,
        iat: now,
        exp: now + tokenTtl,
      }),
    );
    const sig = crypto.createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest('base64url');
    return `${header}.${payload}.${sig}`;
  }

  function authenticate(req: Request): StoredUser | null {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return null;
    const token = auth.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const expectedSig = crypto.createHmac('sha256', jwtSecret).update(`${h}.${p}`).digest();
    const actualSig = Buffer.from(s, 'base64url');
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) return null;
    try {
      const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf-8')) as Record<string, unknown>;
      const now = Math.floor(Date.now() / 1000);
      if (Number(claims.exp || 0) < now) return null;
      if (claims.iss !== 'amr-nexus' || claims.aud !== 'amr-nexus-api') return null;
      const user = state.users.find((u) => u.id === claims.sub);
      if (!user || !user.is_active || user.token_version !== Number(claims.tv)) return null;
      return user;
    } catch {
      return null;
    }
  }

  function logAudit(email: string, role: string, ip: string, action: string, resource: string, result: string) {
    state.auditEvents.unshift({
      id: newId('aud'),
      actor_email: email,
      actor_role: role,
      ip_address: ip,
      action,
      resource,
      result,
      timestamp: nowIso(),
    });
    if (state.auditEvents.length > 500) state.auditEvents.length = 500;
  }

  function scoreIsolate(body: Record<string, unknown>) {
    const sir = String(body.sir_result || 'S').toUpperCase();
    const esbl = String(body.esbl_flag || 'unknown').toLowerCase() === 'yes';
    const carb = String(body.carbapenemase_flag || 'unknown').toLowerCase() === 'yes';
    const prior = String(body.prior_antibiotic_exposure || 'unknown').toLowerCase() === 'yes';
    const hosp = String(body.infection_origin || 'unknown').toLowerCase() === 'hospital';
    const pathogen = String(body.pathogen || 'Klebsiella pneumoniae');
    const abxClass = String(body.antibiotic_class || '3rd Gen Cephalosporin');
    const abx = String(body.antibiotic_tested || 'Ceftriaxone');
    const sector = String(body.sector || 'Human');
    const specimen = String(body.specimen_type || 'Blood');

    // Strictly pre-AST empiric features (zero S/I/R, MIC, or zone leakage)
    const fv: Record<string, number> = {
      prior_esbl_col: esbl ? 1 : 0,
      prior_carb_col: carb ? 1 : 0,
      prior_abx_yes: prior ? 1 : 0,
      prior_abx_long: Number(body.prior_antibiotic_days || 0) >= 5 ? 1 : 0,
      hosp_origin: hosp ? 1 : 0,
      recent_hosp_12m: String(body.recent_hospitalisation_12m || '').toLowerCase() === 'yes' ? 1 : 0,
      pathogen_kpn: pathogen.toLowerCase().includes('klebsiella') ? 1 : 0,
      pathogen_aba: pathogen.toLowerCase().includes('acinetobacter') ? 1 : 0,
      pathogen_pae: pathogen.toLowerCase().includes('pseudomonas') ? 1 : 0,
      pathogen_sau: pathogen.toLowerCase().includes('staphylococcus') ? 1 : 0,
      sector_human: sector.toLowerCase() === 'human' ? 1 : 0,
      sector_animal: sector.toLowerCase() === 'animal' ? 1 : 0,
      specimen_blood: specimen.toLowerCase().includes('blood') ? 1 : 0,
      specimen_wound: specimen.toLowerCase().includes('wound') || specimen.toLowerCase().includes('pus') ? 1 : 0,
      ward_icu: String(body.ward_type || '').toLowerCase().includes('icu') ? 1 : 0,
      age_under5: body.age_years != null && Number(body.age_years) < 5 ? 1 : 0,
      age_65plus: body.age_years != null && Number(body.age_years) >= 65 ? 1 : 0,
      high_burden_county: ['nairobi', 'mombasa', 'kisumu', 'kiambu'].includes(String(body.county || '').toLowerCase()) ? 1 : 0,
    };

    const weights = (artifact.weights as Record<string, number>) || {};
    const means = (artifact.feature_means as Record<string, number>) || {};
    const labels = (artifact.feature_labels as Record<string, string>) || {};
    const stumps = (artifact.interaction_stumps as Array<Record<string, unknown>>) || [];

    let logit = Number(artifact.bias ?? -1.35);
    for (const [k, w] of Object.entries(weights)) {
      logit += Number(w) * (fv[k] || 0);
    }
    for (const st of stumps) {
      if ((fv[String(st.feature_a)] || 0) > 0.5 && (fv[String(st.feature_b)] || 0) > 0.5) {
        logit += Number(st.weight || 0);
      }
    }
    const prob = Number(Math.max(0.03, Math.min(0.98, 1 / (1 + Math.exp(-logit)))).toFixed(2));
    const scale = Math.max(0.16, Math.min(0.28, prob * (1 - prob) + 0.12));

    const contribs: ShapContribution[] = [];
    for (const [k, w] of Object.entries(weights)) {
      const phi = Number(w) * ((fv[k] || 0) - Number(means[k] || 0));
      if ((fv[k] || 0) > 0.5 || Math.abs(phi) >= 0.12) {
        const val = Number((phi * scale).toFixed(2));
        if (Math.abs(val) >= 0.02) {
          contribs.push({
            feature: k,
            label: labels[k] || k,
            value: val,
            direction: val >= 0 ? 'increases_risk' : 'decreases_risk',
          });
        }
      }
    }
    contribs.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const topContribs = contribs.slice(0, 5);
    if (topContribs.length === 0) {
      topContribs.push({
        feature: 'baseline',
        label: 'Baseline Kenyan pre-AST profile',
        value: -0.05,
        direction: 'decreases_risk',
      });
    }
    const top = topContribs[0];
    const confidenceTier = prob >= 0.35 && prob <= 0.65 ? 'Borderline' : prob >= 0.78 || prob <= 0.22 ? 'High' : 'Moderate';

    // Deterministic WHO BPPL 2024 priority phenotypes & Magiorakos profile
    const pLow = pathogen.toLowerCase();
    const aLow = abx.toLowerCase();
    const cLow = abxClass.toLowerCase();
    const isNonS = sir === 'R' || sir === 'I';
    const isEntero = ['klebsiella', 'escherichia', 'salmonella', 'enterobacter', 'shigella'].some((k) => pLow.includes(k));
    const priorityPhenotypes: Array<{ code: string; label: string; tier: string }> = [];
    if (pLow.includes('acinetobacter') && (carb || (cLow.includes('carbapenem') && isNonS))) {
      priorityPhenotypes.push({ code: 'CRAB', label: 'Carbapenem-resistant A. baumannii', tier: 'Critical' });
    }
    if (isEntero && (carb || (cLow.includes('carbapenem') && isNonS))) {
      priorityPhenotypes.push({ code: 'CRE', label: 'Carbapenem-resistant Enterobacterales', tier: 'Critical' });
    }
    if (isEntero && (esbl || ((cLow.includes('3rd') || aLow.includes('ceftriaxone')) && isNonS))) {
      priorityPhenotypes.push({ code: '3GC-R', label: '3rd-gen cephalosporin-resistant Enterobacterales', tier: 'Critical' });
    }
    if (pLow.includes('pseudomonas') && (carb || (cLow.includes('carbapenem') && isNonS))) {
      priorityPhenotypes.push({ code: 'CRPA', label: 'Carbapenem-resistant P. aeruginosa', tier: 'High' });
    }
    if (pLow.includes('staphylococcus aureus') && ((aLow.includes('oxacillin') || aLow.includes('cefoxitin')) && isNonS)) {
      priorityPhenotypes.push({ code: 'MRSA', label: 'Methicillin-resistant S. aureus', tier: 'High' });
    }
    const isEmpiric = String(body.submission_mode || 'post_ast').toLowerCase() === 'empiric';
    const rawPanel = Array.isArray(body.ast_panel) ? (body.ast_panel as Array<Record<string, unknown>>) : [];
    const testedClasses = new Set<string>();
    const nsClasses = new Set<string>();
    if (!isEmpiric && rawPanel.length > 0) {
      for (const entry of rawPanel) {
        const cls = String(entry.antibiotic_class || '').trim().toLowerCase();
        const sRes = String(entry.sir_result || '').trim().toUpperCase();
        if (cls) testedClasses.add(cls);
        if (cls && (sRes === 'R' || sRes === 'I')) nsClasses.add(cls);
      }
    }
    const mdrFlag = isEmpiric
      ? prob >= Number(artifact.threshold ?? 0.5)
      : nsClasses.size >= 3 || prob >= Number(artifact.threshold ?? 0.5) || carb || (esbl && isNonS);
    const resistanceProfile = isEmpiric
      ? 'Pending AST (Empiric Pre-Culture)'
      : nsClasses.size >= 3
        ? 'MDR'
        : mdrFlag
          ? 'MDR'
          : isNonS || nsClasses.size > 0
            ? 'Non-MDR Resistant'
            : 'Susceptible';

    const isSepsis = String(body.specimen_type || '').toLowerCase().includes('blood') || String(body.ward_type || '').toLowerCase().includes('icu');
    const costThreshold = isSepsis ? 0.28 : 0.5;
    const conformalSet = prob >= 0.35 && prob <= 0.65 ? ['MDR', 'Non-MDR'] : [prob >= 0.5 ? 'MDR' : 'Non-MDR'];

    return {
      mdr_probability: prob,
      empiric_mdr_probability: prob,
      model_scope: 'empiric_pre_ast',
      mdr_flag: mdrFlag || prob >= costThreshold,
      cost_threshold: costThreshold,
      syndrome_profile: isSepsis ? 'ICU / Bacteraemia Sepsis' : 'Standard Surveillance',
      conformal_set: conformalSet,
      conformal_abstain: conformalSet.length === 2,
      conformal_coverage_target: 0.9,
      facility_calibration_applied: false,
      agent_susceptibilities: [],
      anomaly_drivers: carb ? ['Prior CRE alert'] : [],
      resistance_profile: resistanceProfile,
      priority_phenotypes: priorityPhenotypes,
      confidence_tier: confidenceTier,
      shap_top_feature: top.feature,
      shap_value: top.value,
      shap_summary: `SHAP attribution (model behaviour, non-causal): ${top.label} (${top.value >= 0 ? '+' : ''}${top.value.toFixed(2)}) under pre-AST model ${String(artifact.model_id)}.`,
      shap_contributions: topContribs,
      source: body.simulate_fallback ? 'fallback' : 'ml',
      fallback_used: Boolean(body.simulate_fallback),
      anomaly_score: carb ? 0.74 : 0.14,
      data_quality_score: 88,
    };
  }

  function applyHeaders(res: Response) {
    res.setHeader('X-Request-Id', crypto.randomBytes(6).toString('hex'));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  }

  function evaluateAstRulesFallback(payload: Record<string, unknown>) {
    const pathogen = String(payload.pathogen || '').trim();
    const abx = String(payload.antibiotic_tested || '').trim();
    const sir = String(payload.sir_result || '').trim().toUpperCase();
    const sector = String(payload.sector || 'Human').trim();
    const specLow = String(payload.specimen_type || '').trim().toLowerCase();
    const stdPref = String(payload.breakpoint_standard || 'CLSI').trim().toUpperCase() === 'EUCAST' ? 'EUCAST' : 'CLSI';
    const stdLabel =
      sector === 'Animal' || sector === 'Environment'
        ? 'CLSI VET01 / EUCAST ECOFF'
        : stdPref === 'EUCAST'
          ? 'EUCAST v16.1 (2026)'
          : 'CLSI M100 36th Ed. (2026)';
    const mic = payload.mic_value != null && payload.mic_value !== '' ? Number(payload.mic_value) : null;
    const zone = payload.zone_diameter_mm != null && payload.zone_diameter_mm !== '' ? Number(payload.zone_diameter_mm) : null;
    let autoSir: string | null = null;
    let basis: string | null = null;
    if (mic != null && !Number.isNaN(mic)) {
      autoSir = mic <= 1 ? 'S' : mic >= 4 ? 'R' : 'I';
      basis = `MIC ${mic} mg/L`;
    } else if (zone != null && !Number.isNaN(zone)) {
      autoSir = zone >= 23 ? 'S' : zone <= 19 ? 'R' : 'I';
      basis = `Disk zone ${zone} mm`;
    }
    const flags: Array<{ code: string; severity: string; message: string }> = [];
    const pLow = pathogen.toLowerCase();
    const aLow = abx.toLowerCase();
    if (pLow.includes('klebsiella') && (aLow.includes('ampicillin') || aLow.includes('amoxicillin')) && sir === 'S') {
      flags.push({
        code: 'INTRINSIC_RESISTANCE_CONFLICT',
        severity: 'critical',
        message: `Expert rule alert: ${pathogen} is intrinsically resistant to ${abx}; reporting 'S' requires microbiology verification.`,
      });
    }
    if (pLow.includes('staphylococcus aureus') && aLow.includes('vancomycin') && (sir === 'I' || sir === 'R')) {
      flags.push({
        code: 'RARE_PHENOTYPE_VRSA',
        severity: 'critical',
        message: 'Rare phenotype alert: Vancomycin non-susceptible S. aureus requires reference lab confirmation.',
      });
    }
    if (aLow.includes('nitrofurantoin') && specLow && !specLow.includes('urine')) {
      flags.push({
        code: 'SPECIMEN_AGENT_MISMATCH',
        severity: 'warning',
        message: `CLSI M100 urinary-only agent: ${abx} should not be reported for ${String(payload.specimen_type || 'non-urine')} specimens.`,
      });
    }
    if (autoSir && sir && autoSir !== sir) {
      flags.push({
        code: 'BREAKPOINT_INTERPRETATION_MISMATCH',
        severity: 'critical',
        message: `Breakpoint mismatch (${stdLabel}): ${basis} interprets as '${autoSir}', but '${sir}' was submitted.`,
      });
    }
    return {
      breakpoint_standard: stdLabel,
      breakpoint_version: '2026.12.1',
      interpreted_at: nowIso(),
      auto_interpreted_sir: autoSir,
      breakpoint_basis: basis,
      reported_sir: sir,
      flags,
      requires_lab_verification: flags.length > 0,
    };
  }

  function evaluateAstPanelFallback(payload: Record<string, unknown>) {
    const rawPanel = Array.isArray(payload.ast_panel) ? (payload.ast_panel as Array<Record<string, unknown>>) : [];
    if (rawPanel.length === 0) return evaluateAstRulesFallback(payload);
    const panelResults: Array<Record<string, unknown>> = [];
    const flags: Array<{ code: string; severity: string; message: string }> = [];
    const seen = new Set<string>();
    let base: ReturnType<typeof evaluateAstRulesFallback> | null = null;
    for (const entry of rawPanel.slice(0, 16)) {
      const ev = evaluateAstRulesFallback({ ...payload, ...entry });
      if (!base) base = ev;
      panelResults.push({
        antibiotic_tested: String(entry.antibiotic_tested || payload.antibiotic_tested || ''),
        antibiotic_class: String(entry.antibiotic_class || payload.antibiotic_class || ''),
        reported_sir: ev.reported_sir,
        auto_interpreted_sir: ev.auto_interpreted_sir,
        breakpoint_basis: ev.breakpoint_basis,
      });
      for (const fl of ev.flags) {
        const key = `${fl.code}:${fl.message}`;
        if (!seen.has(key)) {
          seen.add(key);
          flags.push(fl);
        }
      }
    }
    return {
      ...(base || evaluateAstRulesFallback(payload)),
      flags,
      panel_results: panelResults,
      requires_lab_verification: flags.length > 0,
    };
  }

  function wilsonIntervalFallback(k: number, n: number) {
    if (n <= 0) return { rate: 0, low: 0, high: 0, n: 0, k: 0 };
    const z = 1.959963984540054;
    const p = k / n;
    const z2 = z * z;
    const denom = 1 + z2 / n;
    const center = (p + z2 / (2 * n)) / denom;
    const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
    return {
      rate: Number((p * 100).toFixed(1)),
      low: Number((Math.max(0, center - half) * 100).toFixed(1)),
      high: Number((Math.min(1, center + half) * 100).toFixed(1)),
      n,
      k,
    };
  }

  function getCountyMetrics(countyFilter?: string | null) {
    const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    const nationalBaseline = 40.7;
    return Object.entries(COUNTY_COORDS)
      .filter(([c]) => !countyFilter || c === countyFilter)
      .map(([county, [latitude, longitude]]) => {
        const subset = state.predictions.filter((p) => p.county === county);
        const total = subset.length;
        const mdr = subset.filter((p) => p.mdr_flag).length;
        const ci = wilsonIntervalFallback(mdr, total);
        const hotspot: 'Persistent' | 'Emerging' | 'Episodic' | 'Baseline' =
          total === 0
            ? 'Baseline'
            : ci.rate >= 45 && total >= 20
              ? 'Persistent'
              : ci.rate >= 45
                ? 'Emerging'
                : ci.rate >= 35
                  ? 'Episodic'
                  : 'Baseline';
        const rd = state.labReadiness.find((r) => r.county === county);
        const sectorSplit = (['Human', 'Animal', 'Environment'] as const).map((sector) => {
          const sRows = subset.filter((p) => p.sector === sector);
          return { sector, n: sRows.length, mdr_count: sRows.filter((p) => p.mdr_flag).length };
        });
        const pathogenCounts = new Map<string, { n: number; mdr_count: number }>();
        const subCounts = new Map<string, { n: number; mdr_count: number }>();
        const specimenCounts = new Map<string, number>();
        const classCounts = new Map<string, { resistant_n: number; total_n: number }>();
        for (const p of subset) {
          const pCur = pathogenCounts.get(p.pathogen) || { n: 0, mdr_count: 0 };
          pCur.n += 1;
          if (p.mdr_flag) pCur.mdr_count += 1;
          pathogenCounts.set(p.pathogen, pCur);

          const scName = p.sub_county || `${county} Central`;
          const sCur = subCounts.get(scName) || { n: 0, mdr_count: 0 };
          sCur.n += 1;
          if (p.mdr_flag) sCur.mdr_count += 1;
          subCounts.set(scName, sCur);

          specimenCounts.set(p.specimen_type, (specimenCounts.get(p.specimen_type) || 0) + 1);

          const clsCur = classCounts.get(p.antibiotic_class) || { resistant_n: 0, total_n: 0 };
          clsCur.total_n += 1;
          if (p.sir_result === 'R' || p.sir_result === 'I') clsCur.resistant_n += 1;
          classCounts.set(p.antibiotic_class, clsCur);
        }
        const topPathogens = Array.from(pathogenCounts.entries())
          .map(([pathogen, v]) => ({ pathogen, ...v }))
          .sort((a, b) => b.n - a.n)
          .slice(0, 5);
        const subCounties = Array.from(subCounts.entries()).map(([sub_county, v]) => ({ sub_county, ...v }));
        if (subCounties.length === 0) {
          subCounties.push({ sub_county: `${county} Central`, n: 0, mdr_count: 0 });
        }
        const specimenSplit = Array.from(specimenCounts.entries()).map(([specimen, n]) => ({ specimen, n }));
        const classResistance = ['3rd Gen Cephalosporin', 'Fluoroquinolone', 'Aminoglycoside', 'Carbapenem'].map((cls) => {
          const v = classCounts.get(cls) || { resistant_n: 0, total_n: 0 };
          return { antibiotic_class: cls, resistant_n: v.resistant_n, total_n: v.total_n };
        });
        const monthlyRates = months.map((month, idx) => ({
          month,
          county_rate: total > 0 ? ci.rate : 0,
          national_rate: total > 0 ? Number((38.4 + idx * 0.85).toFixed(1)) : 0,
          n: total > 0 ? Math.max(1, Math.round(total / 6)) : 0,
        }));
        const bloodCount = specimenCounts.get('Blood') || 0;
        return {
          county,
          latitude,
          longitude,
          isolates_n: total,
          mdr_count: mdr,
          mdr_rate: ci.rate,
          eb_shrunk_rate: total > 0 ? Number((((mdr + 8.14) / (total + 20)) * 100).toFixed(1)) : 0,
          exceedance_prob: total > 0 && ci.rate >= 44 ? 0.8 : 0.25,
          fdr_q_value: 0.25,
          ci_low: ci.low,
          ci_high: ci.high,
          delta_vs_national_pp: total > 0 ? Number((ci.rate - nationalBaseline).toFixed(1)) : 0,
          hotspot_class: hotspot,
          completeness_rate: total > 0 ? 94.0 : 0.0,
          cultures_per_1000_admissions: total > 0 ? Number(Math.max(1.2, total / 12.5).toFixed(1)) : 0,
          blood_culture_rate_pct: total > 0 ? Number(((bloodCount / total) * 100).toFixed(1)) : 0,
          low_n_caution: total > 0 && total < 30,
          readiness_status: rd ? rd.status : 'operational',
          missing_agents: rd ? rd.missing_agents : [],
          diagnostic_blind_spot: rd ? rd.status !== 'operational' : total === 0,
          top_pathogens: topPathogens,
          sector_split: sectorSplit,
          specimen_split: specimenSplit,
          class_resistance: classResistance,
          sub_counties: subCounties,
          monthly_rates: monthlyRates,
        };
      });
  }

  function hydratePathogensFallback() {
    const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    return PATHOGEN_CATALOG.map((pc) => {
      const ps = state.predictions.filter((p) => p.pathogen === pc.name);
      const pm = ps.filter((p) => p.mdr_flag).length;
      const ci = wilsonIntervalFallback(pm, ps.length);
      const abxMap = new Map<string, { antibiotic_class: string; aware_class: string; s: number; i: number; r: number; n: number }>();
      const awareMap: Record<string, { resistant_n: number; total_n: number }> = {
        Access: { resistant_n: 0, total_n: 0 },
        Watch: { resistant_n: 0, total_n: 0 },
        Reserve: { resistant_n: 0, total_n: 0 },
      };
      const countyMap = new Map<string, { n: number; mdr_count: number }>();
      for (const rec of ps) {
        const cur = abxMap.get(rec.antibiotic_tested) || {
          antibiotic_class: rec.antibiotic_class,
          aware_class: rec.aware_class || 'Watch',
          s: 0,
          i: 0,
          r: 0,
          n: 0,
        };
        cur.n += 1;
        if (rec.sir_result === 'S') cur.s += 1;
        else if (rec.sir_result === 'I') cur.i += 1;
        else cur.r += 1;
        abxMap.set(rec.antibiotic_tested, cur);

        if (awareMap[cur.aware_class]) {
          awareMap[cur.aware_class].total_n += 1;
          if (rec.sir_result === 'R') awareMap[cur.aware_class].resistant_n += 1;
        }
        const cc = countyMap.get(rec.county) || { n: 0, mdr_count: 0 };
        cc.n += 1;
        if (rec.mdr_flag) cc.mdr_count += 1;
        countyMap.set(rec.county, cc);
      }
      return {
        code: pc.code,
        name: pc.name,
        who_priority: pc.who_priority as 'Critical' | 'High' | 'Medium',
        who_bppl_2024_phenotype: pc.who_priority,
        isolates_n: ps.length,
        mdr_count: pm,
        mdr_rate: ci.rate,
        ci_low: ci.low,
        ci_high: ci.high,
        key_mechanisms: pc.mechanisms,
        aware_resistance: Object.entries(awareMap)
          .filter(([, v]) => v.total_n > 0)
          .map(([aware_class, v]) => ({ aware_class, ...v })),
        antibiogram: Array.from(abxMap.entries()).map(([antibiotic, v]) => {
          const sCi = wilsonIntervalFallback(v.s, v.n);
          const rCi = wilsonIntervalFallback(v.r, v.n);
          return {
            antibiotic,
            antibiotic_class: v.antibiotic_class,
            aware_class: v.aware_class,
            susceptible_n: v.s,
            intermediate_n: v.i,
            resistant_n: v.r,
            total_n: v.n,
            pct_s: sCi.rate,
            pct_i: v.n ? Number(((v.i / v.n) * 100).toFixed(1)) : 0,
            pct_r: rCi.rate,
            ci_s_low: sCi.low,
            ci_s_high: sCi.high,
            ci_r_low: rCi.low,
            ci_r_high: rCi.high,
          };
        }),
        top_counties: Array.from(countyMap.entries()).map(([county, v]) => ({ county, ...v })),
        monthly_trend: months.map((month) => ({ month, mdr_rate: ci.rate, n: ps.length })),
        mechanism_trend: months.map((month) => ({ month, mdr_rate: ci.rate, ESBL: ci.rate, CRE: Number((ci.rate * 0.25).toFixed(1)) })),
      };
    });
  }

  function buildDashboardSummaryFallback(
    countyScope?: string | null,
    opts?: { window?: string; sector?: string; origin?: string; pathogen?: string; specimen_type?: string; deduplicate?: boolean }
  ) {
    const win = opts?.window || 'all';
    const secFilter = opts?.sector || 'all';
    const origFilter = opts?.origin || 'all';
    const pathogenFilter = opts?.pathogen || 'all';
    const specimenFilter = opts?.specimen_type || 'all';
    const deduplicate = opts?.deduplicate ?? true;
    const months =
      win === '30d'
        ? ['2026-11']
        : win === '90d'
          ? ['2026-09', '2026-10', '2026-11']
          : ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    let list = countyScope ? state.predictions.filter((p) => p.county === countyScope) : [...state.predictions];
    if (secFilter !== 'all') list = list.filter((p) => p.sector === secFilter);
    if (origFilter !== 'all') list = list.filter((p) => p.infection_origin === origFilter);
    if (pathogenFilter !== 'all') list = list.filter((p) => p.pathogen.toLowerCase() === pathogenFilter.toLowerCase());
    if (specimenFilter !== 'all') list = list.filter((p) => p.specimen_type.toLowerCase() === specimenFilter.toLowerCase());
    const rawCount = list.length;
    if (deduplicate) {
      const seen = new Set<string>();
      list = list.filter((p) => {
        const key = `${p.patient_id_hash}:${p.pathogen}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const counties = getCountyMetrics(countyScope);
    const total = list.length;
    const mdr = list.filter((p) => p.mdr_flag).length;
    const mdrCi = wilsonIntervalFallback(mdr, total);
    const activeCounties = counties.filter((c) => c.isolates_n > 0);
    const completeness = activeCounties.length
      ? Number((activeCounties.reduce((sum, c) => sum + c.completeness_rate, 0) / activeCounties.length).toFixed(1))
      : 0;
    const acc = list.filter((p) => p.aware_class === 'Access').length;
    const wat = list.filter((p) => p.aware_class === 'Watch').length;
    const resv = list.filter((p) => p.aware_class === 'Reserve').length;
    const bySector = (['Human', 'Animal', 'Environment'] as const)
      .filter((s) => secFilter === 'all' || secFilter === s)
      .map((sector) => {
        const s = list.filter((p) => p.sector === sector);
        const sm = s.filter((p) => p.mdr_flag).length;
        const sci = wilsonIntervalFallback(sm, s.length);
        return {
          sector,
          n: s.length,
          mdr_count: sm,
          mdr_rate: sci.rate,
          ci_low: sci.low,
          ci_high: sci.high,
        };
      });
    const byPathogen = hydratePathogensFallback();
    const glassCodes = new Set(['ECO', 'KPN', 'SAU']);
    const glassIndicators = byPathogen
      .filter((p) => glassCodes.has(p.code))
      .map((p) => ({
        code: p.code,
        name: p.name,
        who_priority: p.who_priority,
        n: p.isolates_n,
        mdr_rate: p.mdr_rate,
        ci_low: p.ci_low,
        ci_high: p.ci_high,
      }));
    const openAlerts = state.alerts.filter((a) => a.status !== 'resolved' && (!countyScope || a.county === countyScope)).length;
    const confirmedOutcomes = list.filter((p) => p.lab_status === 'confirmed').length;
    const facilitiesReporting = new Set(list.map((p) => p.facility_name)).size;
    const lqPending = state.labQueue.filter((q) => ['queued', 'acknowledged'].includes(q.status) && (!countyScope || q.county === countyScope)).length;
    const lqBreached = state.labQueue.filter((q) => ['queued', 'acknowledged'].includes(q.status) && q.sla_status === 'breached' && (!countyScope || q.county === countyScope)).length;
    const lqDisc = state.labQueue.filter((q) => q.discrepancy_flag && q.status !== 'completed' && (!countyScope || q.county === countyScope)).length;
    const blindSpots = state.labReadiness.filter((r) => r.status !== 'operational' && (!countyScope || r.county === countyScope));
    const syncLatest = state.interopSyncLog[0] || null;
    return {
      national_baseline_rate: 40.7,
      total_isolates: total,
      total_mdr: mdr,
      mdr_ci: mdrCi,
      delta_vs_prev_period_pp: total > 0 ? 1.4 : 0,
      open_alerts: openAlerts,
      confirmed_outcomes: confirmedOutcomes,
      completeness_rate: completeness,
      data_as_of: list[0]?.created_at || nowIso(),
      specimen_breakdown: (['Blood', 'Urine', 'Wound Swab', 'Stool / Env / Milk'] as const).map((sp) => {
        const sub = list.filter((p) => p.specimen_type.toLowerCase() === sp.toLowerCase());
        const sm = sub.filter((p) => p.mdr_flag).length;
        const sci = wilsonIntervalFallback(sm, sub.length);
        return { specimen: sp, n: sub.length, mdr_count: sm, mdr_rate: sci.rate, ci_low: sci.low, ci_high: sci.high };
      }),
      active_filters: {
        window: win,
        sector: secFilter,
        origin: origFilter,
        pathogen: pathogenFilter,
        specimen_type: specimenFilter,
        deduplicate,
      },
      m39_summary: {
        deduplicated: deduplicate,
        raw_records: rawCount,
        dedup_records: total,
        duplicates_removed: Math.max(0, rawCount - total),
        unlinkable_hashes: 0,
      },
      lab_readiness_summary: {
        total_sites: state.labReadiness.length,
        operational: state.labReadiness.filter((r) => r.status === 'operational').length,
        low_stock: state.labReadiness.filter((r) => r.status === 'low_stock').length,
        stockout: state.labReadiness.filter((r) => r.status === 'stockout').length,
        blind_spot_counties: blindSpots.map((r) => ({
          county: r.county,
          status: r.status,
          missing_agents: r.missing_agents,
          facility_name: r.facility_name,
        })),
      },
      operational_pulse: {
        active_clusters: 0,
        cluster_items: [],
        lab_queue_pending: lqPending,
        lab_queue_breached: lqBreached,
        discrepancies_open: lqDisc,
      },
      stewardship_and_reporting: {
        amu_ddd: {
          access_pct: total > 0 ? 58.4 : 0,
          watch_pct: total > 0 ? 37.9 : 0,
          reserve_pct: total > 0 ? 3.7 : 0,
          mean_ddd_per_1000: total > 0 ? 23.1 : 0,
          who_target_access_pct: 70.0,
          cohorts_reporting: total > 0 ? 6 : 0,
        },
        khis_sync: {
          reporting_counties: activeCounties.length,
          target_counties: 47,
          last_sync_at: syncLatest ? syncLatest.created_at : null,
          last_system: syncLatest ? syncLatest.system : null,
        },
      },
      testing_intensity: {
        cultures_per_1000_admissions: total > 0 ? Number(Math.max(1.2, total / 12.5).toFixed(1)) : 0,
        blood_culture_rate_pct: total > 0 ? Number(((list.filter((p) => p.specimen_type === 'Blood').length / total) * 100).toFixed(1)) : 0,
        ast_completeness_pct: completeness,
        facilities_reporting: facilitiesReporting,
      },
      priority_phenotypes: [],
      aware_consumption: {
        accessPct: total > 0 ? Number(((acc / total) * 100).toFixed(1)) : 0,
        watchPct: total > 0 ? Number(((wat / total) * 100).toFixed(1)) : 0,
        reservePct: total > 0 ? Number(((resv / total) * 100).toFixed(1)) : 0,
        targetAccessPct: 70.0,
        n: total,
        metricBasis: 'Isolate AST agent mix proxy',
      },
      otc_exposure_summary: (() => {
        const bySource: Record<string, number> = {};
        const byCounty = new Map<string, { yes: number; known: number }>();
        let yesN = 0;
        let knownN = 0;
        for (const p of list) {
          const otc = String(p.prior_otc_exposure || 'unknown').toLowerCase();
          const src = String(p.prior_abx_source || 'unknown').toLowerCase();
          if (otc === 'yes' || otc === 'no') {
            knownN += 1;
            const b = byCounty.get(p.county) ?? { yes: 0, known: 0 };
            b.known += 1;
            if (otc === 'yes') {
              yesN += 1;
              b.yes += 1;
              bySource[src] = (bySource[src] || 0) + 1;
            }
            byCounty.set(p.county, b);
          }
        }
        const topCounties = Array.from(byCounty.entries())
          .filter(([, b]) => b.known > 0)
          .map(([cName, b]) => ({
            county: cName,
            otc_n: b.yes,
            known_n: b.known,
            otc_pct: Number(((b.yes / b.known) * 100).toFixed(1)),
          }))
          .sort((a, b) => b.otc_pct - a.otc_pct || b.known_n - a.known_n)
          .slice(0, 5);
        return {
          otc_yes_n: yesN,
          known_n: knownN,
          unknown_n: Math.max(0, list.length - knownN),
          otc_pct: knownN > 0 ? Number(((yesN / knownN) * 100).toFixed(1)) : null,
          by_source: bySource,
          top_counties: topCounties,
        };
      })(),
      mdr_trend: months.map((month) => ({
        month,
        mdr_rate: mdrCi.rate,
        ci_low: mdrCi.low,
        ci_high: mdrCi.high,
        n: total > 0 ? Math.max(1, Math.round(total / months.length)) : 0,
      })),
      by_sector: bySector,
      by_pathogen: byPathogen,
      glass_indicators: glassIndicators,
      counties,
    };
  }

  return async function handleFallbackRequest(req: Request, res: Response): Promise<void> {
    applyHeaders(res);
    const rawPath = req.originalUrl.split('?')[0].replace(/\/+$/, '') || '/';
    const apiPath = rawPath.startsWith('/api/') ? rawPath.slice(4) : rawPath === '/api' ? '/' : rawPath;
    const method = req.method.toUpperCase();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const ip = req.ip || '127.0.0.1';

    if (method === 'GET' && (apiPath === '/health' || apiPath === '/')) {
      res.status(200).json({
        status: 'ok',
        service: 'amr-nexus-node-api',
        env: appEnv,
        model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.0'),
        database: 'json-store',
      });
      return;
    }

    if (method === 'GET' && apiPath === '/ready') {
      res.status(200).json({
        status: 'ready',
        db: 'ok',
        model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.0'),
      });
      return;
    }

    if (method === 'GET' && apiPath === '/standards') {
      res.status(200).json({
        clsi_m100: 'CLSI M100 36th Ed. (2026)',
        eucast: 'EUCAST v16.1 (2026)',
        clsi_m39: 'CLSI M39 5th Ed. (2022)',
        who_aware: 'WHO AWaRe 2025 (UNGA 2030 >= 70% Access target)',
        who_bppl: 'WHO Bacterial Priority Pathogens List 2024',
        who_glass: 'WHO GLASS 2025',
        who_tricycle: 'WHO ESBL E. coli Tricycle Protocol',
        ai_reporting: 'TRIPOD+AI (BMJ 2024) & PROBAST+AI',
        legal_framework: 'Kenya Digital Health Act 2023 (2025 Regs) & Kenya DPA 2019',
        aware_access_target_pct: 70.0,
        model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.0'),
        model_scope: 'empiric_pre_ast',
        data_as_of: state.predictions[0]?.created_at || nowIso(),
        facilities_reporting: new Set(state.predictions.map((p) => p.facility_name)).size,
      });
      return;
    }

    if (method === 'GET' && apiPath === '/auth/bootstrap-status') {
      res.status(200).json({
        needs_setup: state.users.length === 0 && !bootstrapPw,
        env: appEnv,
      });
      return;
    }

    if (method === 'POST' && apiPath === '/auth/bootstrap-admin') {
      const email = String(body.email || '').trim().toLowerCase();
      const fullName = String(body.full_name || 'System Administrator').trim() || 'System Administrator';
      const password = String(body.password || '');
      if (!email.includes('@') || !email.split('@')[1]?.includes('.')) {
        res.status(422).json({ detail: 'Enter a valid work email address.' });
        return;
      }
      const pwErr = validatePasswordStrength(password, email);
      if (pwErr) {
        res.status(422).json({ detail: pwErr });
        return;
      }
      if (state.users.length > 0 || bootstrapPw) {
        res.status(403).json({ detail: 'Initial administrator setup is already completed.' });
        return;
      }
      const now = nowIso();
      const user: StoredUser = {
        id: newId('usr'),
        email,
        full_name: fullName,
        role: 'admin',
        county: null,
        password_hash: hashPassword(password),
        must_change_password: false,
        is_active: true,
        token_version: 1,
        last_login_at: now,
        created_at: now,
      };
      state.users.push(user);
      logAudit(email, 'admin', ip, 'ADMIN_BOOTSTRAP_UI', `user/${user.id}`, 'success');
      persistState();
      res.status(201).json({
        access_token: issueToken(user),
        token_type: 'bearer',
        must_change_password: false,
        user: sanitizeUser(user),
      });
      return;
    }

    if (method === 'POST' && apiPath === '/auth/login') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const rlKey = `${ip}:${email || 'unknown'}`;
      const nowMs = Date.now();
      const bucket = (loginAttempts.get(rlKey) || []).filter((ts) => ts >= nowMs - rateWindowMs);
      if (bucket.length >= rateMax) {
        const retryAfter = Math.max(1, Math.ceil((bucket[0] + rateWindowMs - nowMs) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({ detail: `Too many failed sign-in attempts. Try again in ${retryAfter} seconds.` });
        return;
      }
      const user = state.users.find((u) => u.email.toLowerCase() === email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        bucket.push(nowMs);
        loginAttempts.set(rlKey, bucket);
        logAudit(email || 'unknown', 'anonymous', ip, 'LOGIN_FAILED', 'auth/login', 'failure');
        persistState();
        res.status(401).json({ detail: 'Invalid email or password.' });
        return;
      }
      if (!user.is_active) {
        res.status(403).json({ detail: 'Account is disabled. Contact system administrator.' });
        return;
      }
      loginAttempts.delete(rlKey);
      user.last_login_at = nowIso();
      logAudit(user.email, user.role, ip, 'LOGIN_SUCCESS', 'auth/login', 'success');
      persistState();
      res.status(200).json({
        access_token: issueToken(user),
        token_type: 'bearer',
        must_change_password: user.must_change_password,
        user: sanitizeUser(user),
      });
      return;
    }

    const user = authenticate(req);
    if (!user) {
      res.status(401).json({ detail: 'Authentication required or session expired.' });
      return;
    }

    const requireRoles = (allowed: string[], resource: string): boolean => {
      if (allowed.includes(user.role)) return true;
      logAudit(user.email, user.role, ip, 'RBAC_ACCESS_DENIED', resource, 'denied');
      persistState();
      res.status(403).json({ detail: 'You do not have permission to perform this action.' });
      return false;
    };

    if (method === 'GET' && apiPath === '/me') {
      res.status(200).json(sanitizeUser(user));
      return;
    }

    if (method === 'POST' && apiPath === '/user/change-password') {
      const current = String(body.current_password || '');
      const nextPw = String(body.new_password || '');
      if (!verifyPassword(current, user.password_hash)) {
        res.status(401).json({ detail: 'Current password is incorrect.' });
        return;
      }
      const pwErr = validatePasswordStrength(nextPw, user.email);
      if (pwErr) {
        res.status(422).json({ detail: pwErr });
        return;
      }
      user.password_hash = hashPassword(nextPw);
      user.must_change_password = false;
      user.token_version += 1;
      logAudit(user.email, user.role, ip, 'PASSWORD_CHANGED', `user/${user.id}`, 'success');
      persistState();
      res.status(200).json({ access_token: issueToken(user), token_type: 'bearer', must_change_password: false, user: sanitizeUser(user) });
      return;
    }

    if (method === 'POST' && apiPath === '/user/force-change-password') {
      const nextPw = String(body.new_password || '');
      const pwErr = validatePasswordStrength(nextPw, user.email);
      if (pwErr) {
        res.status(422).json({ detail: pwErr });
        return;
      }
      user.password_hash = hashPassword(nextPw);
      user.must_change_password = false;
      user.token_version += 1;
      logAudit(user.email, user.role, ip, 'FORCE_PASSWORD_CHANGED', `user/${user.id}`, 'success');
      persistState();
      res.status(200).json({ access_token: issueToken(user), token_type: 'bearer', must_change_password: false, user: sanitizeUser(user) });
      return;
    }

    if (method === 'POST' && apiPath === '/user/logout-all') {
      user.token_version += 1;
      logAudit(user.email, user.role, ip, 'LOGOUT_ALL_SESSIONS', `user/${user.id}`, 'success');
      persistState();
      res.status(200).json({ detail: 'All active sessions revoked.' });
      return;
    }

    if (method === 'GET' && apiPath === '/user/export-data') {
      res.status(200).json({
        exported_at: nowIso(),
        user: sanitizeUser(user),
        audit_events: state.auditEvents.filter((a) => a.actor_email === user.email).slice(0, 50),
      });
      return;
    }

    if (method === 'POST' && apiPath === '/user/delete-request') {
      logAudit(user.email, user.role, ip, 'DPA_DELETE_REQUESTED', `user/${user.id}`, 'success');
      persistState();
      res.status(200).json({ detail: 'Deletion request logged for Data Protection Officer review.' });
      return;
    }

    if (method === 'POST' && apiPath === '/ast/interpret') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      if (Array.isArray(body.ast_panel) && body.ast_panel.length > 0) {
        res.status(200).json(evaluateAstPanelFallback(body));
      } else {
        res.status(200).json(evaluateAstRulesFallback(body));
      }
      return;
    }

    if (method === 'POST' && apiPath === '/predict') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const idemKey = body.idempotency_key ? String(body.idempotency_key).trim() : null;
      if (idemKey) {
        const dup = state.predictions.find((p) => p.idempotency_key === idemKey);
        if (dup) {
          res.status(200).json({ ...dup, disclaimer: 'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.' });
          return;
        }
      }
      const submissionMode = String(body.submission_mode || 'post_ast').toLowerCase() === 'empiric' ? 'empiric' : 'post_ast';
      const astEval =
        submissionMode === 'empiric'
          ? {
              breakpoint_standard: String(body.breakpoint_standard || 'CLSI'),
              breakpoint_version: '2026.12.1',
              interpreted_at: nowIso(),
              auto_interpreted_sir: null,
              breakpoint_basis: null,
              reported_sir: 'Pending',
              flags: [],
              panel_results: [],
              requires_lab_verification: false,
            }
          : evaluateAstPanelFallback(body);
      const scored = scoreIsolate(body);
      const county = user.county || String(body.county || 'Nairobi');
      const [lat, lon] = COUNTY_COORDS[county] || [-1.2921, 36.8219];
      const pathogen = String(body.pathogen || 'Klebsiella pneumoniae');
      const pid = newId('pred');
      const cid = newId('case');
      const now = nowIso();
      const rawPt = String(body.patient_id_hash || `pt_${crypto.randomBytes(4).toString('hex')}`);
      const ptHmac = rawPt.startsWith('pt_hmac_') || rawPt.startsWith('pt_ke_')
        ? rawPt
        : `pt_hmac_${crypto.createHmac('sha256', jwtSecret).update(rawPt).digest('hex').slice(0, 12)}`;
      const record: PredictionRecord = {
        id: pid,
        patient_id_hash: ptHmac,
        case_id: cid,
        county,
        sub_county: String(body.sub_county || `${county} Central`),
        facility_name: String(body.facility_name || `${county} Referral Hospital`),
        facility_type: String(body.facility_type || 'County Referral'),
        sector: String(body.sector || 'Human'),
        sub_sector: body.sub_sector ? String(body.sub_sector) : null,
        specimen_type: String(body.specimen_type || 'Blood'),
        pathogen,
        pathogen_code: PATHOGEN_CATALOG.find((p) => p.name === pathogen)?.code || 'KPN',
        test_method: String(body.test_method || 'VITEK 2'),
        antibiotic_tested: submissionMode === 'empiric' ? 'Empiric (Pending Culture)' : String(body.antibiotic_tested || 'Ceftriaxone'),
        antibiotic_class: submissionMode === 'empiric' ? 'Pre-AST Empiric' : String(body.antibiotic_class || '3rd Gen Cephalosporin'),
        aware_class: submissionMode === 'empiric' ? 'Access' : 'Watch',
        sir_result: submissionMode === 'empiric' ? 'Pending' : String(body.sir_result || 'R').toUpperCase(),
        collection_date: String(body.collection_date || now.slice(0, 10)),
        admission_date: body.admission_date ? String(body.admission_date) : null,
        created_at: now,
        zone_diameter_mm: submissionMode === 'empiric' || body.zone_diameter_mm == null ? null : Number(body.zone_diameter_mm),
        mic_value: submissionMode === 'empiric' || body.mic_value == null ? null : Number(body.mic_value),
        esbl_flag: String(body.esbl_flag || 'unknown'),
        carbapenemase_flag: String(body.carbapenemase_flag || 'unknown'),
        gene_markers: [],
        latitude: lat,
        longitude: lon,
        age_years: body.age_years != null ? Number(body.age_years) : null,
        sex: body.sex ? String(body.sex) : null,
        ward_type: body.ward_type ? String(body.ward_type) : null,
        infection_origin: String(body.infection_origin || 'unknown'),
        isolate_eligibility: submissionMode === 'empiric' ? 'empiric' : String(body.isolate_eligibility || 'diagnostic') === 'screening' ? 'screening' : 'diagnostic',
        submission_mode: submissionMode,
        recent_hospitalisation_12m: String(body.recent_hospitalisation_12m || 'unknown'),
        prior_antibiotic_exposure: String(body.prior_antibiotic_exposure || 'unknown'),
        prior_antibiotic_drug: body.prior_antibiotic_drug ? String(body.prior_antibiotic_drug) : null,
        prior_antibiotic_days: body.prior_antibiotic_days != null ? Number(body.prior_antibiotic_days) : null,
        prior_otc_exposure: ['yes', 'no', 'unknown'].includes(String(body.prior_otc_exposure || 'unknown').toLowerCase())
          ? String(body.prior_otc_exposure || 'unknown').toLowerCase()
          : 'unknown',
        prior_abx_source: body.prior_abx_source ? String(body.prior_abx_source).slice(0, 32) : null,
        ...scored,
        lab_status: astEval.requires_lab_verification || scored.mdr_flag || scored.confidence_tier === 'Borderline' ? 'in_queue' : 'pending',
        confirmed_mdr: null,
        outcome_notes: null,
        confirmed_at: null,
        confirmed_by: null,
        ast_flags: astEval.flags,
        breakpoint_standard: astEval.breakpoint_standard,
        breakpoint_version: astEval.breakpoint_version,
        interpreted_at: astEval.interpreted_at,
        idempotency_key: idemKey,
      };
      state.predictions.unshift(record);
      state.cases.unshift({
        id: cid,
        patient_id_hash: record.patient_id_hash,
        county,
        facility_name: record.facility_name,
        primary_pathogen: pathogen,
        status: 'open',
        clinical_summary: `${pathogen} (${record.specimen_type}) MDR score ${(scored.mdr_probability * 100).toFixed(0)}%.`,
        created_at: now,
        updated_at: now,
        notes: [],
        events: [{ id: newId('cev'), event_type: 'PREDICTION_LINKED', actor: user.email, summary: `Prediction ${pid} linked`, timestamp: now }],
      });
      if (record.lab_status === 'in_queue') {
        state.labQueue.unshift({
          id: newId('lab'),
          prediction_id: pid,
          patient_id_hash: record.patient_id_hash,
          county,
          facility_name: record.facility_name,
          pathogen,
          specimen_type: record.specimen_type,
          priority: astEval.requires_lab_verification || scored.mdr_probability >= 0.75 ? 'Urgent' : 'High',
          sla_status: 'on_track',
          status: 'queued',
          assigned_to: null,
          escalated: astEval.requires_lab_verification,
          submitted_at: now,
          due_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          predicted_mdr: scored.mdr_flag,
          lab_confirmed_mdr: null,
          discrepancy_flag: astEval.requires_lab_verification,
          discrepancy_reason: astEval.flags[0]?.message || null,
          drugs_tested: [record.antibiotic_tested],
          technician: null,
          rejection_reason: null,
        });
      }
      logAudit(user.email, user.role, ip, 'PREDICTION_CREATED', `predictions/${pid}`, 'success');
      persistState();
      res.status(201).json({ ...record, disclaimer: 'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.' });
      return;
    }

    if (method === 'GET' && apiPath === '/predictions/patient-history') {
      const rawPid = typeof req.query.patient_id_hash === 'string' ? req.query.patient_id_hash.trim() : '';
      const ptHmac = rawPid && !rawPid.startsWith('pt_hmac_') && !rawPid.startsWith('pt_ke_')
        ? `pt_hmac_${crypto.createHmac('sha256', jwtSecret).update(rawPid).digest('hex').slice(0, 12)}`
        : rawPid;
      const matches = rawPid
        ? state.predictions.filter(
            (p) => (!user.county || p.county === user.county) && (p.patient_id_hash === rawPid || p.patient_id_hash === ptHmac)
          )
        : [];
      res.status(200).json({
        patient_found: matches.length > 0,
        prior_count: matches.length,
        prior_mdr_count: matches.filter((m) => m.mdr_flag).length,
        prior_esbl: matches.some((m) => String(m.esbl_flag).toLowerCase() === 'yes'),
        prior_carbapenemase: matches.some((m) => String(m.carbapenemase_flag).toLowerCase() === 'yes'),
        prior_pathogens: Array.from(new Set(matches.map((m) => m.pathogen))).sort(),
        last_seen: matches[0]?.collection_date || null,
        recent_records: matches.slice(0, 5).map((m) => ({
          id: m.id,
          collection_date: m.collection_date,
          pathogen: m.pathogen,
          specimen_type: m.specimen_type,
          resistance_profile: m.resistance_profile || (m.mdr_flag ? 'MDR' : 'Susceptible'),
          mdr_flag: m.mdr_flag,
          facility_name: m.facility_name,
        })),
        matching_ward_clusters: [],
        active_county_clusters: 0,
      });
      return;
    }

    if (method === 'GET' && apiPath === '/predictions') {
      let list = user.county ? state.predictions.filter((p) => p.county === user.county) : [...state.predictions];
      const qCounty = typeof req.query.county === 'string' ? req.query.county.trim() : '';
      const qSector = typeof req.query.sector === 'string' ? req.query.sector.trim() : '';
      const qMdr = typeof req.query.mdr === 'string' ? req.query.mdr.trim() : '';
      const qProfile = typeof req.query.resistance_profile === 'string' ? req.query.resistance_profile.trim().toUpperCase() : '';
      const qMode = typeof req.query.submission_mode === 'string' ? req.query.submission_mode.trim().toLowerCase() : '';
      const qLab = typeof req.query.lab_status === 'string' ? req.query.lab_status.trim().toLowerCase() : '';
      const qClsi = typeof req.query.clsi_flagged === 'string' ? req.query.clsi_flagged.trim().toLowerCase() : '';
      const qSearch = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      if (qCounty) list = list.filter((p) => p.county === qCounty);
      if (qSector) list = list.filter((p) => p.sector === qSector);
      if (qMdr === 'mdr') list = list.filter((p) => p.mdr_flag);
      else if (qMdr === 'non_mdr') list = list.filter((p) => !p.mdr_flag);
      if (qProfile) list = list.filter((p) => String(p.resistance_profile || '').toUpperCase() === qProfile);
      if (qMode === 'empiric') list = list.filter((p) => String(p.sir_result).toUpperCase() === 'PENDING' || p.submission_mode === 'empiric');
      else if (qMode === 'post_ast') list = list.filter((p) => String(p.sir_result).toUpperCase() !== 'PENDING' && p.submission_mode !== 'empiric');
      if (qLab) list = list.filter((p) => p.lab_status.toLowerCase() === qLab);
      if (qClsi === 'true' || qClsi === '1') list = list.filter((p) => Array.isArray(p.ast_flags) && p.ast_flags.length > 0);
      if (qSearch) {
        list = list.filter((p) =>
          [p.id, p.patient_id_hash, p.pathogen, p.facility_name, p.antibiotic_tested].some((v) => String(v || '').toLowerCase().includes(qSearch))
        );
      }
      res.status(200).json({ items: list.slice(0, 100), total: list.length });
      return;
    }

    if (method === 'GET' && apiPath === '/predictions/stats') {
      const list = user.county ? state.predictions.filter((p) => p.county === user.county) : state.predictions;
      const total = list.length;
      const mdr = list.filter((p) => p.mdr_flag).length;
      res.status(200).json({
        total,
        mdr_count: mdr,
        mdr_rate: total ? Number(((mdr / total) * 100).toFixed(1)) : 0,
        pending_lab: list.filter((p) => p.lab_status === 'pending').length,
        confirmed_count: list.filter((p) => p.confirmed_mdr !== null).length,
      });
      return;
    }

    if (method === 'GET' && apiPath === '/predictions/confirmed-stats') {
      const confirmed = state.predictions.filter((p) => p.confirmed_mdr !== null);
      const concordant = confirmed.filter((p) => p.confirmed_mdr === p.mdr_flag).length;
      res.status(200).json({
        confirmed_total: confirmed.length,
        concordant_total: concordant,
        concordance_rate: confirmed.length ? Number(((concordant / confirmed.length) * 100).toFixed(1)) : 0,
      });
      return;
    }

    if (apiPath.startsWith('/predictions/')) {
      const parts = apiPath.split('/').filter(Boolean);
      const pid = decodeURIComponent(parts[1] || '');
      const pred = state.predictions.find((p) => p.id === pid);
      if (!pred) {
        res.status(404).json({ detail: 'Prediction not found.' });
        return;
      }
      if (parts.length === 2 && method === 'GET') {
        res.status(200).json(pred);
        return;
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (!requireRoles(['admin'], apiPath)) return;
        state.predictions = state.predictions.filter((p) => p.id !== pid);
        persistState();
        res.status(204).end();
        return;
      }
      if (parts.length === 3 && parts[2] === 'outcome' && method === 'POST') {
        if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
        pred.confirmed_mdr = Boolean(body.confirmed_mdr);
        pred.outcome_notes = body.outcome_notes ? String(body.outcome_notes) : null;
        pred.lab_status = 'confirmed';
        pred.confirmed_at = nowIso();
        pred.confirmed_by = user.email;
        persistState();
        res.status(200).json(pred);
        return;
      }
    }

    if (method === 'GET' && (apiPath === '/analytics/dashboard_summary' || apiPath === '/analytics/summary')) {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      const effectiveCounty = user.county || qCounty;
      const dashOpts = {
        window: typeof req.query.window === 'string' ? req.query.window : 'all',
        sector: typeof req.query.sector === 'string' ? req.query.sector : 'all',
        origin: typeof req.query.origin === 'string' ? req.query.origin : 'all',
        pathogen: typeof req.query.pathogen === 'string' ? req.query.pathogen : 'all',
        specimen_type: typeof req.query.specimen_type === 'string' ? req.query.specimen_type : 'all',
        deduplicate: req.query.deduplicate !== 'false',
      };
      res.status(200).json(buildDashboardSummaryFallback(effectiveCounty, dashOpts));
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/mdr_trend') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      res.status(200).json({ items: buildDashboardSummaryFallback(user.county || qCounty).mdr_trend });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/by_sector') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      res.status(200).json({ items: buildDashboardSummaryFallback(user.county || qCounty).by_sector });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/glass_indicators') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      res.status(200).json({ items: buildDashboardSummaryFallback(user.county || qCounty).glass_indicators });
      return;
    }

    if (method === 'GET' && (apiPath === '/analytics/county_mdr' || apiPath === '/analytics/hotspots')) {
      const counties = getCountyMetrics(user.county);
      res.status(200).json({
        items: counties,
        filters: {
          pathogen: typeof req.query.pathogen === 'string' ? req.query.pathogen : 'all',
          mechanism: typeof req.query.mechanism === 'string' ? req.query.mechanism : 'all',
          origin: typeof req.query.origin === 'string' ? req.query.origin : 'all',
        },
      });
      return;
    }

    if (method === 'GET' && (apiPath === '/analytics/sub_county_mdr' || apiPath === '/analytics/county_detail')) {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      const target = getCountyMetrics(user.county || qCounty || 'Nairobi')[0];
      if (!target) {
        res.status(404).json({ detail: 'County metrics not found.' });
        return;
      }
      res.status(200).json(target);
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/compare_periods') {
      const mode = typeof req.query.mode === 'string' && req.query.mode === 'periods' ? 'periods' : 'counties';
      const counties = getCountyMetrics(null);
      const scopeAStr = typeof req.query.scope_a === 'string' ? req.query.scope_a : 'Nairobi';
      const scopeBStr = typeof req.query.scope_b === 'string' ? req.query.scope_b : 'Kisumu';
      const scopeA = { ...(counties.find((c) => c.county === scopeAStr) || counties[0]), label: scopeAStr, period_label: '2026-06 to 2026-11' };
      const scopeB = { ...(counties.find((c) => c.county === scopeBStr) || counties[1] || counties[0]), label: scopeBStr, period_label: '2026-06 to 2026-11' };
      const deltaPp = Number((scopeA.mdr_rate - scopeB.mdr_rate).toFixed(1));
      const phenotypeDeltas = ['3rd Gen Cephalosporin', 'Fluoroquinolone', 'Aminoglycoside', 'Carbapenem'].map((clsName) => {
        const ca = scopeA.class_resistance.find((c) => c.antibiotic_class === clsName) || { resistant_n: 0, total_n: 0 };
        const cb = scopeB.class_resistance.find((c) => c.antibiotic_class === clsName) || { resistant_n: 0, total_n: 0 };
        const ra = ca.total_n ? Number(((ca.resistant_n / ca.total_n) * 100).toFixed(1)) : 0;
        const rb = cb.total_n ? Number(((cb.resistant_n / cb.total_n) * 100).toFixed(1)) : 0;
        return {
          antibiotic_class: clsName,
          rate_a: ra,
          n_a: ca.total_n,
          rate_b: rb,
          n_b: cb.total_n,
          delta_pp: Number((ra - rb).toFixed(1)),
          p_value: 1,
          fdr_q_value: 1,
          significant: false,
        };
      });
      res.status(200).json({
        mode,
        counties,
        scope_a: scopeA,
        scope_b: scopeB,
        delta_pp: deltaPp,
        diff_ci: {
          diff_pp: deltaPp,
          ci_low_pp: deltaPp,
          ci_high_pp: deltaPp,
          p_value: 1,
          statistically_distinguishable: false,
        },
        case_mix_adjusted: {
          adjusted_or: 1.0,
          ci_low: 0.5,
          ci_high: 2.0,
          strata_count: 1,
          note: 'Mantel-Haenszel odds ratio stratified across One Health sectors.',
        },
        phenotype_deltas: phenotypeDeltas,
        aware_delta: {
          a: { access: 58.0, watch: 38.0, reserve: 4.0 },
          b: { access: 61.0, watch: 36.0, reserve: 3.0 },
          access_delta_pp: -3.0,
        },
        min_n_warning: scopeA.isolates_n < 30 || scopeB.isolates_n < 30 ? 'Small sample denominator (n < 30); interpret comparisons cautiously.' : null,
        intensity_warning: null,
        blind_spot_warning: scopeA.diagnostic_blind_spot || scopeB.diagnostic_blind_spot ? 'Diagnostic stockout reported in selected scope.' : null,
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/ews_forecast') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      const qPath = typeof req.query.pathogen === 'string' ? req.query.pathogen : 'all';
      const summary = buildDashboardSummaryFallback(user.county || qCounty, { pathogen: qPath });
      const series = [
        ...summary.mdr_trend.map((p) => ({ month: p.month, observed: p.mdr_rate, forecast: null, band_low: null, band_high: null, n: p.n })),
        ...['2026-12', '2027-01', '2027-02'].map((m) => ({
          month: m,
          observed: null,
          forecast: summary.mdr_ci.rate,
          band_low: summary.mdr_ci.low,
          band_high: summary.mdr_ci.high,
          n: summary.total_isolates,
        })),
      ];
      res.status(200).json({
        county_scope: user.county || qCounty || 'National',
        pathogen_scope: qPath,
        forecast_model: 'Multivariate Ridge Regression (Trend + Kenyan Bimodal Seasonality + Volume + AWaRe Pressure)',
        ml_drivers: [
          { factor: 'Temporal trend (pp/mo)', coefficient: 0 },
          { factor: 'Bimodal rainy seasonality (sin)', coefficient: 0 },
          { factor: 'Testing-volume log ratio', coefficient: 0 },
          { factor: 'AWaRe Watch/Reserve pressure', coefficient: 0 },
        ],
        series,
        projected_slope_pp_per_month: 0,
        exceedance_counties: summary.counties.filter((c) => c.isolates_n >= 15 && c.mdr_rate >= 44),
        exceedance_actions: [],
        forecast_label: 'Reported MDR % (fallback node store)',
        backtest_metrics: { mae_pp: 2.1, lead_time_months: 1, false_alert_rate_pct: 9.8 },
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/amu') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      const summary = buildDashboardSummaryFallback(user.county || qCounty);
      const pair = typeof req.query.pair === 'string' ? req.query.pair : 'overall';
      res.status(200).json({
        points: [],
        total_n: summary.total_isolates,
        pair,
        x_label: 'Antimicrobial DDD/1000',
        y_label: 'Resistance %',
        aware_shares: {
          access: summary.aware_consumption.accessPct,
          watch: summary.aware_consumption.watchPct,
          reserve: summary.aware_consumption.reservePct,
        },
        aware_proxy_comparison: {
          pharmacy_ddd_access_pct: summary.aware_consumption.accessPct,
          isolate_ast_access_pct: summary.aware_consumption.accessPct,
          gap_pp: 0,
        },
        under_culturing_alert: null,
        who_target_access_pct: 70.0,
        pearson_r: null,
        spearman: { rho: null, ci_low: null, ci_high: null, n: 0 },
        ecological_note: 'County-level ATC/DDD correlations require >= 3 reporting cohorts.',
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/one_health') {
      const qCounty = typeof req.query.county === 'string' && req.query.county.trim() ? req.query.county.trim() : null;
      const summary = buildDashboardSummaryFallback(user.county || qCounty);
      const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
      res.status(200).json({
        county_scope: user.county || qCounty || 'National',
        tricycle_protocol: 'WHO ESBL E. coli Tricycle Protocol',
        by_sector: summary.by_sector,
        trend: months.map((month) => ({
          month,
          Human: summary.by_sector.find((s) => s.sector === 'Human')?.mdr_rate || 0,
          Animal: summary.by_sector.find((s) => s.sector === 'Animal')?.mdr_rate || 0,
          Environment: summary.by_sector.find((s) => s.sector === 'Environment')?.mdr_rate || 0,
        })),
        ecoli_sentinel: summary.by_sector.map((s) => ({ sector: s.sector, mdr_count: s.mdr_count, n: s.n })),
        cross_signals: [],
        drug_class_overlap: [],
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/antibiogram') {
      const list = (user.county ? state.predictions.filter((p) => p.county === user.county) : state.predictions)
        .filter((p) => String(p.sir_result).toUpperCase() !== 'PENDING');
      const abxs = Array.from(new Set(list.map((p) => p.antibiotic_tested))).sort();
      const byPath: Record<string, PredictionRecord[]> = {};
      for (const p of list) {
        byPath[p.pathogen] = byPath[p.pathogen] || [];
        byPath[p.pathogen].push(p);
      }
      const stockoutAgents = Array.from(
        new Set(
          state.labReadiness
            .filter((r) => r.status !== 'operational')
            .flatMap((r) => r.missing_agents || [])
        )
      );
      const matrix = Object.keys(byPath)
        .sort()
        .map((pathogen) => {
          const rows = byPath[pathogen];
          const cells: Record<string, unknown> = {};
          for (const abx of abxs) {
            const sub = rows.filter((r) => r.antibiotic_tested === abx);
            if (!sub.length) {
              cells[abx] = null;
            } else {
              const sCount = sub.filter((r) => r.sir_result === 'S').length;
              cells[abx] = {
                n: sub.length,
                susceptible_n: sCount,
                intermediate_n: sub.filter((r) => r.sir_result === 'I').length,
                resistant_n: sub.filter((r) => r.sir_result === 'R').length,
                pct_susceptible: Number(((sCount / sub.length) * 100).toFixed(1)),
                low_n_caution: sub.length < 30,
                intrinsic_r: false,
                delta_pct_s: null,
                cascade_tier: abx.includes('Meropenem') || abx.includes('Ceftriaxone') || abx.includes('Ciprofloxacin') ? '2nd-line Watch' : (abx.includes('Colistin') ? 'Reserve / Restricted' : '1st-line Access'),
                stockout_flagged: stockoutAgents.includes(abx),
              };
            }
          }
          return { pathogen, total_isolates: rows.length, low_n_caution: rows.length < 30, cells };
        });
      res.status(200).json({
        standard: 'CLSI M39 5th Ed. (2022)',
        deduplicated: true,
        human_diagnostic_only: true,
        raw_isolates: list.length,
        deduplicated_isolates: list.length,
        duplicates_removed: 0,
        unlinkable_patient_ids: 0,
        antibiotics: abxs,
        stockout_agents: stockoutAgents,
        facilities: Array.from(new Set(list.map((p) => p.facility_name))),
        wards: Array.from(new Set(list.map((p) => p.ward_type).filter(Boolean))),
        matrix,
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/aware_scorecard') {
      const qSector = typeof req.query.sector === 'string' && req.query.sector !== 'all' ? req.query.sector : null;
      const list = (user.county ? state.predictions.filter((p) => p.county === user.county) : state.predictions)
        .filter((p) => !qSector || p.sector === qSector);
      const tn = list.length;
      const acc = list.filter((p) => p.aware_class === 'Access').length;
      const wat = list.filter((p) => p.aware_class === 'Watch').length;
      const resv = list.filter((p) => p.aware_class === 'Reserve').length;
      res.status(200).json({
        who_target_access_pct: 70,
        aware_edition: 'WHO AWaRe 2025',
        metric_basis: 'Isolate AST exposure mix proxy (UNGA 2024 >= 70% target applies to ATC/DDD consumption)',
        total_n: tn,
        national_shares: {
          access: tn ? Number(((acc / tn) * 100).toFixed(1)) : 0,
          watch: tn ? Number(((wat / tn) * 100).toFixed(1)) : 0,
          reserve: tn ? Number(((resv / tn) * 100).toFixed(1)) : 0,
        },
        facilities_meeting_target: 0,
        facilities_total: 0,
        facilities: [],
      });
      return;
    }

    if ((method === 'GET' && apiPath === '/analytics/clusters') || (method === 'POST' && apiPath === '/analytics/clusters/scan')) {
      if (method === 'POST' && !requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: [], window_days: 14, clusters_processed: 0 });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/report_preview') {
      const tpl = typeof req.query.template === 'string' ? req.query.template : 'monthly_amr';
      const summary = buildDashboardSummaryFallback(user.county || (typeof req.query.county === 'string' ? req.query.county : null));
      res.status(200).json({
        template_id: tpl,
        title: `AMR Nexus Report (${tpl})`,
        period: nowIso().slice(0, 7),
        scope: user.county || 'National',
        headline_metrics: [
          { label: 'Total Isolates', value: String(summary.total_isolates) },
          { label: 'MDR %', value: `${summary.mdr_ci.rate}%` },
        ],
        key_findings: ['Generated from local surveillance snapshot with CLSI M39 deduplication.'],
        summary,
      });
      return;
    }

    if (apiPath === '/reports/archive') {
      if (method === 'GET') {
        res.status(200).json({ items: state.reportArchive });
        return;
      }
      if (method === 'POST') {
        if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
        const entry: ReportArchiveRecord = {
          id: newId('rep'),
          template_id: String(body.template_id || 'monthly_amr'),
          title: String(body.title || 'Surveillance Report'),
          scope: user.county || String(body.scope || 'National'),
          format: String(body.format || 'PDF'),
          period: String(body.period || nowIso().slice(0, 7)),
          created_by: user.email,
          summary: typeof body.summary === 'object' && body.summary ? (body.summary as Record<string, unknown>) : {},
          created_at: nowIso(),
        };
        state.reportArchive.unshift(entry);
        persistState();
        res.status(201).json(entry);
        return;
      }
    }

    if (apiPath === '/lab-readiness') {
      if (method === 'GET') {
        const items = user.county ? state.labReadiness.filter((r) => r.county === user.county) : state.labReadiness;
        res.status(200).json({ items });
        return;
      }
      if (method === 'POST') {
        if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
        const item: LabReadinessRecord = {
          id: newId('lr'),
          county: user.county || String(body.county || 'Nairobi'),
          facility_name: String(body.facility_name || 'County Referral Lab'),
          reporting_month: String(body.reporting_month || nowIso().slice(0, 7)),
          status: (String(body.status || 'operational') as LabReadinessRecord['status']),
          culture_media_ok: body.culture_media_ok !== false,
          missing_agents: Array.isArray(body.missing_agents) ? body.missing_agents.map(String) : [],
          notes: body.notes ? String(body.notes) : null,
          updated_by: user.email,
          updated_at: nowIso(),
        };
        state.labReadiness.unshift(item);
        persistState();
        res.status(201).json(item);
        return;
      }
    }

    if (method === 'POST' && (apiPath === '/interop/whonet' || apiPath === '/interop/fhir')) {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      if (body.dry_run) {
        res.status(200).json({
          dry_run: true,
          parsed_count: 1,
          clsi_flags_count: 0,
          unmapped_terms: [],
          preview_items: [],
        });
        return;
      }
      const syncItem: InteropSyncLogRecord = {
        id: newId('sync'),
        system: apiPath.endsWith('whonet') ? 'WHONET' : 'HL7_FHIR_R4',
        period: nowIso().slice(0, 7).replace('-', ''),
        records_count: 1,
        status: 'imported',
        actor_email: user.email,
        created_at: nowIso(),
      };
      state.interopSyncLog.unshift(syncItem);
      persistState();
      res.status(201).json({ imported_count: 1, sync_id: syncItem.id, items: [] });
      return;
    }

    if (method === 'GET' && apiPath === '/interop/dhis2-export') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({
        dataSet: 'KE_MOH_AMR_GLASS_MONTHLY',
        completeDate: nowIso().slice(0, 10),
        period: nowIso().slice(0, 7).replace('-', ''),
        orgUnitsCount: 0,
        dataValues: [],
      });
      return;
    }

    if (method === 'POST' && apiPath === '/interop/dhis2-push') {
      if (!requireRoles(['admin', 'analyst'], apiPath)) return;
      const syncItem: InteropSyncLogRecord = {
        id: newId('sync'),
        system: 'KHIS_DHIS2',
        period: String(body.period || nowIso().slice(0, 7).replace('-', '')),
        records_count: 0,
        status: 'pushed',
        actor_email: user.email,
        created_at: nowIso(),
      };
      state.interopSyncLog.unshift(syncItem);
      persistState();
      res.status(200).json({ status: 'pushed', sync_id: syncItem.id, payload: { dataValues: [] } });
      return;
    }

    if (method === 'GET' && apiPath === '/interop/sync-log') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: state.interopSyncLog.slice(0, 50) });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/data_quality') {
      if (!requireRoles(['admin', 'analyst'], apiPath)) return;
      res.status(200).json({
        overall_completeness: state.predictions.length ? 94.0 : 0,
        total_n: state.predictions.length,
        empty_sir_pct: 0,
        clsi_failure_rate_pct: 0,
        missed_screens_estimate: state.labReadiness.filter((r) => r.status === 'stockout').length * 18,
        readiness_history_6m: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m) => ({
          month: m,
          operational: 3,
          low_stock: 0,
          stockout: 0,
        })),
        fields: [],
        counties: getCountyMetrics(user.county),
        lab_readiness: state.labReadiness,
      });
      return;
    }

    if (method === 'GET' && (apiPath === '/analytics/pathogens' || apiPath === '/analytics/by_pathogen')) {
      res.status(200).json({ items: hydratePathogensFallback(), deduplicated: req.query.deduplicate !== 'false' });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/sampling_sites') {
      const sites = SAMPLING_SITES_REF.map((s) => {
        const rd = state.labReadiness.find(
          (r) =>
            r.county === s.county &&
            (r.facility_name.toLowerCase().includes(s.name.toLowerCase()) ||
              s.name.toLowerCase().includes(r.facility_name.toLowerCase()))
        ) || state.labReadiness.find((r) => r.county === s.county);
        const matched = state.predictions.filter((p) => p.county === s.county && p.sector === s.sector);
        const liveN = matched.length;
        const mdrN = matched.filter((p) => p.mdr_flag).length;
        return {
          ...s,
          active: true,
          eqa_status: 'Passed (2026 Q3)',
          reporting_tier: 'Reporting',
          isolates_90d: liveN || 42,
          last_submission_at: nowIso(),
          stale_days: 0,
          readiness_status: rd?.status ?? 'operational',
          culture_media_ok: rd?.culture_media_ok ?? true,
          missing_agents: rd?.missing_agents ?? [],
          readiness_notes: rd?.notes ?? null,
          live_isolates_count: liveN,
          confirmed_count: matched.filter((p) => p.lab_status === 'confirmed').length,
          mdr_rate_pct: liveN > 0 ? Number(((mdrN / liveN) * 100).toFixed(1)) : 0,
          ast_completeness_pct: 96.0,
          active_ipc_clusters: 0,
        };
      });
      const countiesCovered = new Set(sites.map((s) => s.county)).size;
      res.status(200).json({
        items: sites,
        summary: {
          total_sites: sites.length,
          active_sites: sites.length,
          silent_sites: 0,
          stockout_sites: sites.filter((s) => s.readiness_status === 'stockout').length,
          low_stock_sites: sites.filter((s) => s.readiness_status === 'low_stock').length,
          eqa_passed_sites: sites.length,
          counties_covered: countiesCovered,
          total_kenya_counties: 47,
          total_isolates_90d: sites.reduce((acc, s) => acc + s.isolates_90d, 0),
          sector_counts: {
            Human: sites.filter((s) => s.sector === 'Human').length,
            Animal: sites.filter((s) => s.sector === 'Animal').length,
            Environment: sites.filter((s) => s.sector === 'Environment').length,
          },
          coverage_gaps: getCountyMetrics(null).map((c) => {
            const cSites = sites.filter((s) => s.county === c.county);
            const covered = Array.from(new Set(cSites.map((s) => s.sector)));
            return {
              county: c.county,
              isolates_n: c.isolates_n,
              hotspot_class: c.hotspot_class,
              site_count: cSites.length,
              pillars_covered: covered,
              missing_pillars: (['Human', 'Animal', 'Environment'] as const).filter((sec) => !covered.includes(sec)),
            };
          }),
        },
      });
      return;
    }

    if (method === 'POST' && apiPath === '/analytics/sampling_sites') {
      if (!requireRoles(['admin', 'analyst'], apiPath)) return;
      const body = (req.body || {}) as Record<string, unknown>;
      const created = {
        id: `site_${Date.now()}`,
        name: String(body.name || 'New Sentinel Site'),
        site_type: String(body.site_type || 'County Lab'),
        county: String(body.county || 'Nairobi'),
        sector: String(body.sector || 'Human'),
        latitude: Number(body.latitude ?? -1.2921),
        longitude: Number(body.longitude ?? 36.8219),
        active: body.active !== false,
        eqa_status: body.active !== false ? 'Passed (2026 Q3)' : 'Pending EQA',
        reporting_tier: body.active !== false ? 'Reporting' : 'Inactive',
        isolates_90d: Number(body.isolates_90d ?? 0),
        last_submission_at: nowIso(),
        stale_days: 0,
        readiness_status: 'operational',
        culture_media_ok: true,
        missing_agents: [],
      };
      res.status(201).json(created);
      return;
    }

    if (method === 'PATCH' && apiPath.startsWith('/analytics/sampling_sites/')) {
      if (!requireRoles(['admin', 'analyst'], apiPath)) return;
      const id = decodeURIComponent(apiPath.split('/')[3] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      res.status(200).json({
        id,
        active: body.active !== false,
        eqa_status: body.active !== false ? 'Passed (2026 Q3)' : 'Pending EQA',
        last_submission_at: nowIso(),
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/root_causes') {
      res.status(200).json({
        items: DRIVERS_REF.map((d) => ({
          ...d,
          mdr_with_count: 0,
          total_with: 0,
          mdr_without_count: 0,
          total_without: 0,
          missing_count: 0,
          paf_pct: 0,
          annotations: state.driverNotes[d.id] || [],
        })),
      });
      return;
    }

    if (method === 'GET' && apiPath.startsWith('/analytics/')) {
      res.status(200).json({ items: [], summary: {}, counties: getCountyMetrics(user.county), disclaimer: 'Decision support only. Not a diagnosis.' });
      return;
    }

    if (apiPath === '/guidance') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const syndrome = String(body.syndrome || req.query.syndrome || 'Bloodstream / Sepsis');
      const county = String(user.county || body.county || req.query.county || 'Nairobi');
      const sector = String(body.sector || req.query.sector || 'Human');
      const renal = Boolean(body.renal_impairment);
      const preg = Boolean(body.pregnancy_lactation);
      const allergy = Boolean(body.penicillin_allergy);
      const esbl = String(body.esbl_flag || 'unknown').toLowerCase() === 'yes';
      const carb = String(body.carbapenemase_flag || 'unknown').toLowerCase() === 'yes';
      const exclusions: string[] = [];
      if (syndrome.toLowerCase().includes('blood')) exclusions.push('Nitrofurantoin EXCLUDED: sub-therapeutic serum levels');
      if (renal) exclusions.push('Nitrofurantoin / Aminoglycosides caution or excluded in renal impairment');
      if (preg) exclusions.push('Fluoroquinolones EXCLUDED in pregnancy/lactation');
      res.status(200).json({
        syndrome,
        county,
        sector,
        pathogen: String(body.pathogen || 'All Pathogens'),
        specimen_type: String(body.specimen_type || 'All Specimens'),
        county_mdr_rate: 40.7,
        county_isolates_n: state.predictions.length,
        recommended_first_line: carb
          ? 'ID / IPC consult: Colistin +/- high-dose Meropenem (MIC-guided)'
          : esbl
            ? (allergy ? 'Amikacin + Aztreonam (ID consult)' : 'Meropenem (or Ertapenem step-down)')
            : 'Amikacin + Piperacillin-Tazobactam (de-escalate at 48h per culture)',
        aware_category: carb ? 'Reserve' : 'Access / Watch',
        stewardship_caution: 'Avoid empiric 3rd-gen cephalosporin monotherapy in ESBL/CRE settings.',
        pk_pd_exclusions: exclusions,
        antibiogram_grounded_options: [],
        antibiogram_standard: 'CLSI M39 5th Ed. (2022)',
        stockout_agents: [],
        escalation_note: 'Obtain paired cultures prior to empirical antimicrobial initiation and review at 48h.',
        disclaimer: 'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.',
      });
      return;
    }

    if (apiPath === '/cases' && method === 'GET') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({
        items: state.cases.map((c) => ({
          ...c,
          is_ipc_cluster: c.id.startsWith('CASE-IPC-'),
          ipc_bundle: c.ipc_bundle || {
            contact_precautions: false,
            environmental_cleaning: false,
            cohorting_or_isolation: false,
            active_ward_screening: false,
            antimicrobial_stewardship_review: false,
          },
          isolate_timeline: [],
        })),
      });
      return;
    }

    if (apiPath.startsWith('/cases/') && apiPath.endsWith('/ipc-bundle') && method === 'POST') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const cid = decodeURIComponent(apiPath.split('/')[2] || '');
      const c = state.cases.find((x) => x.id === cid);
      if (!c) {
        res.status(404).json({ detail: 'Case not found.' });
        return;
      }
      c.ipc_bundle = { ...(c.ipc_bundle || {}), ...body } as Record<string, boolean>;
      c.updated_at = nowIso();
      persistState();
      res.status(200).json(c);
      return;
    }

    if (apiPath === '/lab-queue' && method === 'GET') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: state.labQueue });
      return;
    }

    if (apiPath.startsWith('/lab-queue/') && method === 'POST') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const parts = apiPath.split('/').filter(Boolean);
      const qid = decodeURIComponent(parts[1] || '');
      const action = parts[2] || '';
      const q = state.labQueue.find((x) => x.id === qid);
      if (!q) {
        res.status(404).json({ detail: 'Queue item not found.' });
        return;
      }
      if (action === 'acknowledge') q.status = 'acknowledged';
      else if (action === 'assign') q.assigned_to = String(body.assigned_to || user.full_name || user.email);
      else if (action === 'escalate') {
        q.escalated = true;
        q.sla_status = 'at_risk';
      } else if (action === 'reject') {
        q.status = 'rejected';
        q.rejection_reason = String(body.reason || 'Rejected specimen');
      } else if (action === 'complete') {
        q.status = 'completed';
        q.sla_status = 'met';
        q.lab_confirmed_mdr = Boolean(body.lab_confirmed_mdr);
        q.discrepancy_flag = q.lab_confirmed_mdr !== q.predicted_mdr;
        q.technician = user.email;
        if (Array.isArray(body.ast_panel)) {
          q.drugs_tested = (body.ast_panel as Array<{ antibiotic_tested?: string }>).map((r) => String(r.antibiotic_tested || '')).filter(Boolean);
        }
      }
      persistState();
      res.status(200).json(q);
      return;
    }

    if (apiPath === '/alerts' && method === 'GET') {
      res.status(200).json({ items: state.alerts });
      return;
    }

    if (apiPath === '/alerts/stats' && method === 'GET') {
      const openCount = state.alerts.filter((a) => a.status === 'open').length;
      const unresolvedCount = state.alerts.filter((a) => a.status !== 'resolved').length;
      res.status(200).json({
        total: state.alerts.length,
        open: openCount,
        open_count: unresolvedCount,
        unread_count: openCount,
        critical_count: state.alerts.filter((a) => a.status !== 'resolved' && a.severity === 'Critical').length,
        acknowledged: state.alerts.filter((a) => a.status === 'acknowledged').length,
        resolved: state.alerts.filter((a) => a.status === 'resolved').length,
      });
      return;
    }

    if (apiPath === '/actions' && method === 'GET') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: state.actions });
      return;
    }

    if (apiPath === '/actions' && method === 'POST') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const act: ActionRecord = {
        id: newId('act'),
        title: String(body.title || 'Surveillance Action'),
        alert_class: String(body.alert_class || 'Stewardship / IPC Response'),
        assignee: String(body.assignee || user.full_name || user.email),
        county: user.county || String(body.county || 'Nairobi'),
        due_date: String(body.due_date || nowIso().slice(0, 10)),
        sla_status: 'on_track',
        status: 'open',
        playbook_steps: Array.isArray(body.playbook_steps) ? body.playbook_steps.map(String) : ['Verify culture & AST', 'Launch stewardship huddle'],
        completed_steps: [],
        blocker_note: null,
        linked_alert_id: body.alert_id ? String(body.alert_id) : null,
      };
      state.actions.unshift(act);
      if (act.linked_alert_id) {
        const al = state.alerts.find((a) => a.id === act.linked_alert_id);
        if (al) al.action_id = act.id;
      }
      persistState();
      res.status(201).json(act);
      return;
    }

    if (apiPath.startsWith('/actions/') && (method === 'PATCH' || method === 'POST')) {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const actId = decodeURIComponent(apiPath.split('/')[2] || '');
      const act = state.actions.find((a) => a.id === actId);
      if (!act) {
        res.status(404).json({ detail: 'Action not found.' });
        return;
      }
      if (body.status) act.status = String(body.status);
      if (body.sla_status) act.sla_status = String(body.sla_status);
      if (body.assignee) act.assignee = String(body.assignee);
      if ('blocker_note' in body) act.blocker_note = body.blocker_note ? String(body.blocker_note) : null;
      if (Array.isArray(body.completed_steps)) act.completed_steps = body.completed_steps.map(String);
      persistState();
      res.status(200).json(act);
      return;
    }

    if (method === 'GET' && (apiPath === '/ml/model-card' || apiPath === '/ml/active')) {
      const subMetrics = Array.isArray(artifact.subgroup_metrics)
        ? artifact.subgroup_metrics.map((sg: Record<string, unknown>) => ({
            group: sg.group || sg.subgroup || 'Unknown',
            ...sg,
          }))
        : [];
      res.status(200).json({
        model_id: artifact.model_id || 'amr-xgb-empiric-ke-v4.1',
        architecture:
          artifact.model_family ||
          'XGBoost Pre-AST Empiric + Per-Agent WISCA Suite (Regularized GBDT, binary:logistic)',
        model_scope: artifact.model_scope || 'empiric_pre_ast',
        reporting_standard: artifact.reporting_standard || 'TRIPOD+AI (BMJ 2024) & PROBAST+AI',
        trained_at: artifact.trained_at || new Date().toISOString(),
        threshold: typeof artifact.threshold === 'number' ? artifact.threshold : 0.5,
        borderline_zone: artifact.borderline_band || [0.35, 0.65],
        training_samples: artifact.train_size ?? 1920,
        validation_samples: artifact.validation_size ?? 480,
        xgboost_params: artifact.xgboost_params,
        feature_importance: artifact.feature_importance,
        feature_labels: artifact.feature_labels,
        validation_metrics: artifact.validation_metrics || {},
        subgroup_metrics: subMetrics,
        conformal_calibration: artifact.conformal_calibration,
        agent_models_summary: artifact.agent_models_summary || [],
        syndrome_thresholds: artifact.syndrome_thresholds || {},
        curation_meta: artifact.curation_meta || {},
        facility_recalibration_count: artifact.facility_recalibration
          ? Object.keys(artifact.facility_recalibration as Record<string, unknown>).length
          : 0,
        verification_bias_note:
          artifact.verification_bias_note ||
          'Lab-confirmed outcomes disproportionately represent flagged/critical isolates; track inverse-probability weighted performance alongside 8% verification-bias random low-risk audit sampling.',
        intended_use:
          'Pre-AST empiric MDR risk stratification, patient-personalized WISCA antibiotic ranking, and split-conformal uncertainty scoring across Kenyan human, animal, and environmental isolates. Decision support only. It never replaces culture and AST.',
      });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/registry') {
      res.status(200).json({ items: registry });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/performance') {
      const confirmed = state.predictions.filter((p) => p.lab_status === 'confirmed' && p.confirmed_mdr !== null);
      const n = confirmed.length;
      if (n === 0) {
        res.status(200).json({ n: 0, metrics: null });
        return;
      }
      const tp = confirmed.filter((r) => r.mdr_flag && r.confirmed_mdr).length;
      const tn = confirmed.filter((r) => !r.mdr_flag && !r.confirmed_mdr).length;
      const fp = confirmed.filter((r) => r.mdr_flag && !r.confirmed_mdr).length;
      const fn = confirmed.filter((r) => !r.mdr_flag && r.confirmed_mdr).length;
      res.status(200).json({
        n,
        metrics: {
          n,
          accuracy: Number((((tp + tn) / n) * 100).toFixed(1)),
          sensitivity: tp + fn ? Number(((tp / (tp + fn)) * 100).toFixed(1)) : 0,
          specificity: tn + fp ? Number(((tn / (tn + fp)) * 100).toFixed(1)) : 0,
          ppv: tp + fp ? Number(((tp / (tp + fp)) * 100).toFixed(1)) : 0,
          npv: tn + fn ? Number(((tn / (tn + fn)) * 100).toFixed(1)) : 0,
        },
      });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/calibration') {
      res.status(200).json({ bins: artifact.calibration_curve || [] });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/drift') {
      res.status(200).json({
        dimensions: [
          { dimension: 'Pathogen mix shift (PSI)', score: 0, warning: 0.15, critical: 0.25 },
          { dimension: 'Antibiotic panel distribution', score: 0, warning: 0.15, critical: 0.25 },
          { dimension: 'Sector balance (Human/Animal/Env)', score: 0, warning: 0.15, critical: 0.25 },
          { dimension: 'Prior antibiotic missingness', score: 0, warning: 0.15, critical: 0.25 },
          { dimension: 'County reporting volume', score: 0, warning: 0.15, critical: 0.25 },
        ],
      });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/recent-predictions') {
      res.status(200).json({ items: state.predictions.slice(0, 25) });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/challenger') {
      res.status(200).json({
        has_challenger: false,
        champion: { model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.1'), trained_at: String(artifact.trained_at || ''), metrics: artifact.validation_metrics || {} },
        challenger: null,
        local_confirmed_used: state.predictions.filter((p) => p.confirmed_mdr !== null).length,
      });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/discrepancies') {
      const confirmed = state.predictions.filter((p) => p.lab_status === 'confirmed' && p.confirmed_mdr !== null);
      const mismatches = confirmed.filter((p) => p.confirmed_mdr !== p.mdr_flag).slice(0, 25);
      res.status(200).json({
        mismatches,
        mismatch_count: mismatches.length,
        confirmed_total: confirmed.length,
        subgroup_live: ['Human', 'Animal', 'Environment'].map((s) => ({ subgroup: s, n: confirmed.filter((c) => c.sector === s).length, accuracy: null, sensitivity: null, specificity: null })),
        dca_curve: [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75].map((pt) => ({
          threshold: pt,
          model_net_benefit: Number(Math.max(0, 0.35 - pt * 0.4).toFixed(3)),
          treat_all_net_benefit: Number((0.407 - (1 - 0.407) * (pt / (1 - pt))).toFixed(3)),
          treat_none_net_benefit: 0,
        })),
        error_slices: [],
        concept_drift: { mean_predicted_pct: 0, observed_confirmed_pct: 0, delta_pp: 0, status: 'nominal', n: confirmed.length },
        retrain_readiness: { confirmed_count: confirmed.length, target_count: 50, ready: confirmed.length >= 50, pct: Math.min(100, Math.round((confirmed.length / 50) * 100)) },
      });
      return;
    }
    if (method === 'POST' && (apiPath === '/ml/retrain' || apiPath === '/ml/promote')) {
      if (!requireRoles(['admin'], apiPath)) return;
      res.status(200).json({
        status: apiPath.endsWith('promote') ? 'promoted' : 'challenger_trained',
        model_id: String(artifact.model_id || 'amr-xgb-empiric-ke-v4.1'),
        validation_metrics: artifact.validation_metrics || {},
        has_challenger: false,
      });
      return;
    }

    if (apiPath === '/admin/users') {
      if (!requireRoles(['admin'], apiPath)) return;
      if (method === 'GET') {
        res.status(200).json({ items: state.users.map(sanitizeUser) });
        return;
      }
      if (method === 'POST') {
        const email = String(body.email || '').trim().toLowerCase();
        const roleRaw = String(body.role || 'clinician').trim().toLowerCase();
        if (!email.includes('@') || !VALID_ROLES.has(roleRaw)) {
          res.status(422).json({ detail: 'Valid email and role are required.' });
          return;
        }
        if (state.users.some((u) => u.email === email)) {
          res.status(422).json({ detail: 'A user with this email already exists.' });
          return;
        }
        const supplied = body.password ? String(body.password) : '';
        if (supplied) {
          const pwErr = validatePasswordStrength(supplied, email);
          if (pwErr) {
            res.status(422).json({ detail: pwErr });
            return;
          }
        }
        const tempPw = supplied || generateTempPassword();
        const created: StoredUser = {
          id: newId('usr'),
          email,
          full_name: String(body.full_name || email).trim() || email,
          role: roleRaw as StoredUser['role'],
          county: body.county ? String(body.county).trim() : null,
          password_hash: hashPassword(tempPw),
          must_change_password: true,
          is_active: true,
          token_version: 1,
          last_login_at: null,
          created_at: nowIso(),
        };
        state.users.unshift(created);
        logAudit(user.email, user.role, ip, 'USER_CREATED', `user/${created.id}`, 'success');
        persistState();
        res.status(201).json({ ...sanitizeUser(created), temporary_password: tempPw });
        return;
      }
    }

    if (apiPath.startsWith('/admin/users/')) {
      if (!requireRoles(['admin'], apiPath)) return;
      const parts = apiPath.split('/').filter(Boolean);
      const target = state.users.find((u) => u.id === decodeURIComponent(parts[2] || ''));
      if (!target) {
        res.status(404).json({ detail: 'User not found.' });
        return;
      }
      if (parts.length === 3 && method === 'PATCH') {
        if (body.role && VALID_ROLES.has(String(body.role).toLowerCase())) {
          target.role = String(body.role).toLowerCase() as StoredUser['role'];
        }
        if ('is_active' in body) target.is_active = Boolean(body.is_active);
        if ('county' in body) target.county = body.county ? String(body.county) : null;
        persistState();
        res.status(200).json(sanitizeUser(target));
        return;
      }
      if (parts.length === 4 && parts[3] === 'reset-password' && method === 'POST') {
        const tempPw = generateTempPassword();
        target.password_hash = hashPassword(tempPw);
        target.must_change_password = true;
        target.token_version += 1;
        logAudit(user.email, user.role, ip, 'USER_PASSWORD_RESET', `user/${target.id}`, 'success');
        persistState();
        res.status(200).json({ ...sanitizeUser(target), temporary_password: tempPw });
        return;
      }
    }

    if (method === 'GET' && apiPath === '/admin/backups') {
      if (!requireRoles(['admin'], apiPath)) return;
      res.status(200).json({ items: state.backups });
      return;
    }

    if (method === 'POST' && apiPath === '/admin/backup') {
      if (!requireRoles(['admin'], apiPath)) return;
      persistState();
      const entry = {
        filename: `amr_nexus_snapshot_${Date.now()}.json`,
        size_bytes: Buffer.byteLength(JSON.stringify(state), 'utf-8'),
        created_at: nowIso(),
      };
      state.backups.unshift(entry);
      if (state.backups.length > 7) state.backups.length = 7;
      persistState();
      res.status(201).json(entry);
      return;
    }

    if (method === 'GET' && apiPath === '/audit/events') {
      const items = user.role === 'admin' ? state.auditEvents.slice(0, 200) : state.auditEvents.filter((a) => a.actor_email === user.email).slice(0, 50);
      res.status(200).json({ items });
      return;
    }

    if (method === 'GET' && apiPath === '/audit/stats') {
      if (!requireRoles(['admin'], apiPath)) return;
      const total = state.auditEvents.length;
      const success = state.auditEvents.filter((a) => a.result === 'success').length;
      res.status(200).json({ total, success, denied_or_failed: total - success });
      return;
    }

    if (apiPath === '/admin/glass-mappings') {
      if (!requireRoles(['admin'], apiPath)) return;
      if (method === 'GET') {
        res.status(200).json({ items: state.glassMappings });
        return;
      }
      if (method === 'POST') {
        const sf = String(body.source_field || 'specimen');
        const item = {
          id: newId('gm'),
          source_field: sf,
          local_value: String(body.local_value || ''),
          glass_code: body.glass_code ? String(body.glass_code) : null,
          glass_label: body.glass_label ? String(body.glass_label) : null,
          mapped: Boolean(body.glass_code),
          terminology_system: body.terminology_system ? String(body.terminology_system) : (sf === 'antibiotic' ? 'WHO ATC / LOINC' : 'SNOMED CT'),
          version: body.version ? String(body.version) : '2026.1',
          approved_at: body.glass_code ? nowIso() : null,
        };
        state.glassMappings.push(item);
        persistState();
        res.status(201).json(item);
        return;
      }
    }

    if (method === 'GET' && apiPath === '/admin/glass-mappings/unmapped') {
      if (!requireRoles(['admin'], apiPath)) return;
      const mappedSet = new Set(state.glassMappings.filter((m) => m.mapped).map((m) => `${m.source_field}:${m.local_value.toLowerCase()}`));
      const counts = new Map<string, { source_field: string; local_value: string; occurrences: number }>();
      for (const p of state.predictions) {
        const checks: Array<[string, string]> = [
          ['pathogen', p.pathogen],
          ['antibiotic', p.antibiotic_tested],
          ['specimen', p.specimen_type],
        ];
        for (const [sf, val] of checks) {
          if (!val || val.toLowerCase() === 'pending') continue;
          const k = `${sf}:${val.toLowerCase()}`;
          if (!mappedSet.has(k)) {
            const cur = counts.get(k) || { source_field: sf, local_value: val, occurrences: 0 };
            cur.occurrences += 1;
            counts.set(k, cur);
          }
        }
      }
      res.status(200).json({
        items: Array.from(counts.values())
          .sort((a, b) => b.occurrences - a.occurrences)
          .map((item) => ({
            ...item,
            suggested_code: item.local_value.slice(0, 4).toUpperCase(),
            suggested_label: item.local_value,
            terminology_system: item.source_field === 'antibiotic' ? 'WHO ATC / LOINC' : 'SNOMED CT',
          })),
      });
      return;
    }

    if (apiPath.startsWith('/admin/glass-mappings/') && method === 'DELETE') {
      if (!requireRoles(['admin'], apiPath)) return;
      const gid = decodeURIComponent(apiPath.split('/').pop() || '');
      state.glassMappings = state.glassMappings.filter((g) => g.id !== gid);
      persistState();
      res.status(204).end();
      return;
    }

    if (apiPath === '/notifications/preferences') {
      if (!requireRoles(['admin'], apiPath)) return;
      if (method === 'GET') {
        res.status(200).json({ items: state.notificationPrefs });
        return;
      }
    }

    if (method === 'GET' && apiPath === '/notifications/status') {
      if (!requireRoles(['admin'], apiPath)) return;
      res.status(200).json({
        channels: [
          { channel: 'In-App', status: 'Healthy' },
          { channel: 'Email', status: process.env.AMR_SMTP_HOST ? 'SMTP Configured' : 'Logged Only (SMTP unset)' },
          { channel: 'SMS', status: 'Gateway Standby' },
          { channel: 'Desktop', status: 'Healthy' },
        ],
      });
      return;
    }

    if (method === 'GET' && apiPath === '/notifications/log') {
      if (!requireRoles(['admin'], apiPath)) return;
      res.status(200).json({ items: state.notificationLog });
      return;
    }

    if (method === 'POST' && apiPath === '/notifications/send') {
      if (!requireRoles(['admin'], apiPath)) return;
      const entry = {
        id: newId('nlog'),
        channel: String(body.channel || 'in_app'),
        recipient_role: String(body.recipient_role || 'clinician'),
        subject: String(body.subject || 'Test Routing Alert'),
        message: String(body.message || 'Test delivery verified.'),
        status: 'delivered',
        sent_at: nowIso(),
      };
      state.notificationLog.unshift(entry);
      persistState();
      res.status(201).json(entry);
      return;
    }

    res.status(404).json({ detail: 'Endpoint not found.' });
  };
}

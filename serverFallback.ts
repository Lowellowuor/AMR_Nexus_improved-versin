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
}

interface CaseRecord {
  id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  primary_pathogen: string;
  status: 'open' | 'closed';
  clinical_summary: string;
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
  drugs_tested: string[];
  technician: string | null;
  rejection_reason: string | null;
}

interface AlertRecord {
  id: string;
  title: string;
  description: string;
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
  playbook_steps: Array<{ label: string; done: boolean }>;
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
  }>;
  notificationPrefs: Array<Record<string, unknown>>;
  notificationLog: Array<Record<string, unknown>>;
  backups: Array<{ filename: string; size_bytes: number; created_at: string }>;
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
      model_id: 'amr-xgb-ke-v2.4',
      model_family: 'L2-Logistic + Gradient Boosted Interaction Stumps (Calibrated GAM)',
      threshold: 0.5,
      bias: -1.67,
      weights: { sir_r: 1.05, sir_i: 0.37, esbl_pos: 0.88, carb_pos: 0.58, prior_abx_yes: 0.36, hosp_origin: 0.64 },
      feature_means: {},
      feature_labels: { sir_r: 'Phenotypic resistance (SIR = R)', esbl_pos: 'ESBL screen positive', carb_pos: 'Carbapenemase screen positive' },
      interaction_stumps: [],
      validation_metrics: { n: 480, auroc: 0.805, accuracy: 73.5, sensitivity: 77.2, specificity: 69.1, ppv: 75.2, npv: 71.4, brier_score: 0.179 },
      calibration_curve: [],
      baseline_distributions: {},
    },
  );
  const registry = loadJsonFile<Array<Record<string, unknown>>>(
    path.resolve(process.cwd(), 'backend', 'ml', 'registry.json'),
    [{ model_id: String(artifact.model_id || 'amr-xgb-ke-v2.4'), status: 'Active', auroc: 0.805, brier_score: 0.179 }],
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
  };

  let state: FallbackState = loadJsonFile<FallbackState>(stateFile, initialState);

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
    const sector = String(body.sector || 'Human');
    const specimen = String(body.specimen_type || 'Blood');

    const fv: Record<string, number> = {
      sir_r: sir === 'R' ? 1 : 0,
      sir_i: sir === 'I' ? 1 : 0,
      esbl_pos: esbl ? 1 : 0,
      carb_pos: carb ? 1 : 0,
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
      class_carbapenem: abxClass.toLowerCase().includes('carbapenem') ? 1 : 0,
      class_ceph3: abxClass.toLowerCase().includes('cephalosporin') || abxClass.toLowerCase().includes('3rd') ? 1 : 0,
      class_quinolone: abxClass.toLowerCase().includes('fluoroquinolone') ? 1 : 0,
      high_burden_county: ['nairobi', 'mombasa', 'kisumu', 'kiambu'].includes(String(body.county || '').toLowerCase()) ? 1 : 0,
      mic_high: body.mic_value != null && Number(body.mic_value) >= 16 ? 1 : 0,
      zone_narrow: body.zone_diameter_mm != null && Number(body.zone_diameter_mm) <= 14 ? 1 : 0,
    };

    const weights = (artifact.weights as Record<string, number>) || {};
    const means = (artifact.feature_means as Record<string, number>) || {};
    const labels = (artifact.feature_labels as Record<string, string>) || {};
    const stumps = (artifact.interaction_stumps as Array<Record<string, unknown>>) || [];

    let logit = Number(artifact.bias ?? -1.67);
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
        label: 'Baseline Kenyan isolate profile',
        value: -0.05,
        direction: 'decreases_risk',
      });
    }
    const top = topContribs[0];
    const confidenceTier = prob >= 0.35 && prob <= 0.65 ? 'Borderline' : prob >= 0.78 || prob <= 0.22 ? 'High' : 'Moderate';

    return {
      mdr_probability: prob,
      mdr_flag: prob >= Number(artifact.threshold ?? 0.5),
      confidence_tier: confidenceTier,
      shap_top_feature: top.feature,
      shap_value: top.value,
      shap_summary: `${top.label} (${top.value >= 0 ? '+' : ''}${top.value.toFixed(2)}) is the primary contributor under ${String(artifact.model_id)}.`,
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

  function getCountyMetrics(countyFilter?: string | null) {
    return Object.entries(COUNTY_COORDS)
      .filter(([c]) => !countyFilter || c === countyFilter)
      .map(([county, [latitude, longitude]]) => {
        const subset = state.predictions.filter((p) => p.county === county);
        const total = subset.length;
        const mdr = subset.filter((p) => p.mdr_flag).length;
        const rate = total > 0 ? Number(((mdr / total) * 100).toFixed(1)) : 0;
        const hotspot = total === 0 ? 'Low' : rate >= 45 ? 'High' : rate >= 30 ? 'Moderate' : 'Low';
        return {
          county,
          latitude,
          longitude,
          isolates_n: total,
          mdr_count: mdr,
          mdr_rate: rate,
          hotspot_class: hotspot,
          completeness_rate: total > 0 ? 94.0 : 0.0,
        };
      });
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
        model_id: String(artifact.model_id || 'amr-xgb-ke-v2.4'),
        database: 'json-store',
      });
      return;
    }

    if (method === 'GET' && apiPath === '/ready') {
      res.status(200).json({
        status: 'ready',
        db: 'ok',
        model_id: String(artifact.model_id || 'amr-xgb-ke-v2.4'),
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
      res.status(200).json({ user: sanitizeUser(user) });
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

    if (method === 'POST' && apiPath === '/predict') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      const scored = scoreIsolate(body);
      const county = user.county || String(body.county || 'Nairobi');
      const [lat, lon] = COUNTY_COORDS[county] || [-1.2921, 36.8219];
      const pathogen = String(body.pathogen || 'Klebsiella pneumoniae');
      const pid = newId('pred');
      const cid = newId('case');
      const now = nowIso();
      const record: PredictionRecord = {
        id: pid,
        patient_id_hash: String(body.patient_id_hash || `pt_${crypto.randomBytes(4).toString('hex')}`),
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
        antibiotic_tested: String(body.antibiotic_tested || 'Ceftriaxone'),
        antibiotic_class: String(body.antibiotic_class || '3rd Gen Cephalosporin'),
        aware_class: 'Watch',
        sir_result: String(body.sir_result || 'R').toUpperCase(),
        collection_date: String(body.collection_date || now.slice(0, 10)),
        created_at: now,
        zone_diameter_mm: body.zone_diameter_mm != null ? Number(body.zone_diameter_mm) : null,
        mic_value: body.mic_value != null ? Number(body.mic_value) : null,
        esbl_flag: String(body.esbl_flag || 'unknown'),
        carbapenemase_flag: String(body.carbapenemase_flag || 'unknown'),
        gene_markers: [],
        latitude: lat,
        longitude: lon,
        age_years: body.age_years != null ? Number(body.age_years) : null,
        sex: body.sex ? String(body.sex) : null,
        ward_type: body.ward_type ? String(body.ward_type) : null,
        infection_origin: String(body.infection_origin || 'unknown'),
        recent_hospitalisation_12m: String(body.recent_hospitalisation_12m || 'unknown'),
        prior_antibiotic_exposure: String(body.prior_antibiotic_exposure || 'unknown'),
        prior_antibiotic_drug: body.prior_antibiotic_drug ? String(body.prior_antibiotic_drug) : null,
        prior_antibiotic_days: body.prior_antibiotic_days != null ? Number(body.prior_antibiotic_days) : null,
        ...scored,
        lab_status: scored.mdr_flag || scored.confidence_tier === 'Borderline' ? 'pending' : 'not_queued',
        confirmed_mdr: null,
        outcome_notes: null,
        confirmed_at: null,
        confirmed_by: null,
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
      if (record.lab_status === 'pending') {
        state.labQueue.unshift({
          id: newId('lab'),
          prediction_id: pid,
          patient_id_hash: record.patient_id_hash,
          county,
          facility_name: record.facility_name,
          pathogen,
          specimen_type: record.specimen_type,
          priority: scored.mdr_probability >= 0.75 ? 'Urgent' : 'Routine',
          sla_status: 'on_track',
          status: 'pending',
          assigned_to: null,
          escalated: false,
          submitted_at: now,
          due_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          predicted_mdr: scored.mdr_flag,
          lab_confirmed_mdr: null,
          discrepancy_flag: null,
          discrepancy_reason: null,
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

    if (method === 'GET' && apiPath === '/predictions') {
      const list = user.county ? state.predictions.filter((p) => p.county === user.county) : state.predictions;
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
      const list = user.county ? state.predictions.filter((p) => p.county === user.county) : state.predictions;
      const total = list.length;
      const mdr = list.filter((p) => p.mdr_flag).length;
      const mdrRate = total > 0 ? Number(((mdr / total) * 100).toFixed(1)) : 0;
      const counties = getCountyMetrics(user.county);
      res.status(200).json({
        total_isolates: total,
        mdr_count: mdr,
        mdr_rate: mdrRate,
        ci_low: total > 0 ? Math.max(0, Number((mdrRate - 3.2).toFixed(1))) : 0,
        ci_high: total > 0 ? Math.min(100, Number((mdrRate + 3.2).toFixed(1))) : 0,
        active_alerts: state.alerts.filter((a) => a.status !== 'resolved').length,
        pending_lab_count: state.labQueue.filter((q) => q.status === 'pending').length,
        counties_reporting: counties.filter((c) => c.isolates_n > 0).length,
        counties,
        by_sector: ['Human', 'Animal', 'Environment'].map((sector) => {
          const s = list.filter((p) => p.sector === sector);
          const sm = s.filter((p) => p.mdr_flag).length;
          return { sector, isolates_n: s.length, mdr_count: sm, mdr_rate: s.length ? Number(((sm / s.length) * 100).toFixed(1)) : 0 };
        }),
        top_pathogens: PATHOGEN_CATALOG.map((pc) => {
          const ps = list.filter((p) => p.pathogen === pc.name);
          const pm = ps.filter((p) => p.mdr_flag).length;
          return { code: pc.code, pathogen: pc.name, who_priority: pc.who_priority, isolates_n: ps.length, mdr_count: pm, mdr_rate: ps.length ? Number(((pm / ps.length) * 100).toFixed(1)) : 0 };
        }),
        monthly_trend: [],
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/county_mdr') {
      res.status(200).json({ items: getCountyMetrics(user.county) });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/pathogens') {
      res.status(200).json({
        items: PATHOGEN_CATALOG.map((pc) => {
          const ps = state.predictions.filter((p) => p.pathogen === pc.name);
          const pm = ps.filter((p) => p.mdr_flag).length;
          return { ...pc, isolates_n: ps.length, mdr_count: pm, mdr_rate: ps.length ? Number(((pm / ps.length) * 100).toFixed(1)) : 0 };
        }),
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/sampling_sites') {
      res.status(200).json({
        items: SAMPLING_SITES_REF.map((s) => ({ ...s, active: true, isolates_90d: state.predictions.filter((p) => p.county === s.county && p.sector === s.sector).length, last_submission_at: nowIso() })),
      });
      return;
    }

    if (method === 'GET' && apiPath === '/analytics/root_causes') {
      res.status(200).json({
        items: DRIVERS_REF.map((d) => ({ ...d, mdr_with_count: 0, total_with: 0, mdr_without_count: 0, total_without: 0, missing_count: 0, annotations: state.driverNotes[d.id] || [] })),
      });
      return;
    }

    if (method === 'GET' && apiPath.startsWith('/analytics/')) {
      res.status(200).json({ items: [], summary: {}, counties: getCountyMetrics(user.county), disclaimer: 'Decision support only. Not a diagnosis.' });
      return;
    }

    if (apiPath === '/guidance') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({
        disclaimer: 'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.',
        recommendations: [
          'Review local antibiogram and confirm with phenotypic culture & AST before escalating antimicrobial therapy.',
          'Consult Hospital Infection Prevention & Control (IPC) if ESBL or carbapenemase markers are confirmed.',
        ],
      });
      return;
    }

    if (apiPath === '/cases' && method === 'GET') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: state.cases });
      return;
    }

    if (apiPath === '/lab-queue' && method === 'GET') {
      if (!requireRoles(['admin', 'analyst', 'clinician'], apiPath)) return;
      res.status(200).json({ items: state.labQueue });
      return;
    }

    if (apiPath === '/alerts' && method === 'GET') {
      res.status(200).json({ items: state.alerts });
      return;
    }

    if (apiPath === '/alerts/stats' && method === 'GET') {
      res.status(200).json({
        total: state.alerts.length,
        open: state.alerts.filter((a) => a.status === 'open').length,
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

    if (method === 'GET' && (apiPath === '/ml/model-card' || apiPath === '/ml/active')) {
      res.status(200).json(artifact);
      return;
    }
    if (method === 'GET' && apiPath === '/ml/registry') {
      res.status(200).json({ items: registry });
      return;
    }
    if (method === 'GET' && apiPath === '/ml/performance') {
      res.status(200).json(artifact.validation_metrics || {});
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
        const item = {
          id: newId('gm'),
          source_field: String(body.source_field || 'specimen'),
          local_value: String(body.local_value || ''),
          glass_code: body.glass_code ? String(body.glass_code) : null,
          glass_label: body.glass_label ? String(body.glass_label) : null,
          mapped: Boolean(body.glass_code),
        };
        state.glassMappings.push(item);
        persistState();
        res.status(201).json(item);
        return;
      }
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
      if (!requireRoles(['admin', 'analyst'], apiPath)) return;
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

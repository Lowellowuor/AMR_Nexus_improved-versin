import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, Eye, Send, Upload } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { Badge, Button, Card, Tabs, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { previewClsiRules } from '@/src/lib/clsiRules';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { PredictionRecord, SectorType, SirResult } from '@/src/types/amr';

interface ParsedRow {
  rowNumber: number;
  patient_id_hash: string;
  county: string;
  pathogen: string;
  antibiotic: string;
  antibiotic_class: string;
  sir_result: string;
  sector: string;
  specimen_type: string;
  ward_type?: string;
  infection_origin?: 'hospital' | 'community';
  mic_value?: number | null;
  zone_diameter_mm?: number | null;
  clsiFlagsCount: number;
  clsiFirstMessage?: string;
  valid: boolean;
  error?: string;
}

interface InteropDryRunResult {
  dry_run: boolean;
  parsed_count: number;
  clsi_flags_count: number;
  unmapped_terms: Array<{
    source_field: string;
    local_value: string;
    occurrences: number;
    suggested_code: string;
    suggested_label: string;
    terminology_system: string;
  }>;
  preview_items: Array<{
    patient_id_hash?: string;
    county?: string;
    pathogen?: string;
    antibiotic_tested?: string;
    sir_result?: string;
    specimen_type?: string;
  }>;
}

const SAMPLE_CSV = `patient_id_hash,county,pathogen,antibiotic,sir_result,sector,specimen_type,ward_type,mic_value
pt_bulk_101,Nairobi,Klebsiella pneumoniae,Ceftriaxone,R,Human,Blood,ICU,32
pt_bulk_102,Mombasa,Escherichia coli,Nitrofurantoin,S,Human,Urine,Outpatient,16
pt_bulk_103,Kisumu,Staphylococcus aureus,Cefoxitin,,Animal,Milk (Mastitis),,`;

const SAMPLE_WHONET = `PATIENT_ID,ORGANISM,SPEC_TYPE,DATE_SPEC,WARD,INSTITUTION,COUNTY,CRO_NM,MEM_ND10,ESBL
pt_who_401,kpn,bl,2026-11-28,ICU,Kenyatta National Hospital,Nairobi,32,14,+
pt_who_402,eco,ur,2026-11-28,OPD,Coast General Hospital,Mombasa,0.5,25,-`;

const SAMPLE_FHIR = JSON.stringify(
  {
    resourceType: 'Bundle',
    type: 'collection',
    county: 'Nairobi',
    pathogen: 'Klebsiella pneumoniae',
    specimen_type: 'Blood',
    entry: [
      {
        resource: {
          resourceType: 'DiagnosticReport',
          subject: { reference: 'Patient/pt_fhir_901' },
          performer: [{ display: 'KNH VITEK 2 Microbiology LIS' }],
          effectiveDateTime: '2026-11-29',
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          code: { text: 'Meropenem' },
          interpretation: [{ coding: [{ code: 'R' }] }],
          valueQuantity: { value: 16, unit: 'mg/L' },
          meta: { ward: 'ICU', county: 'Nairobi' },
        },
      },
    ],
  },
  null,
  2
);

function inferAbxClass(abx: string): string {
  const low = abx.toLowerCase();
  if (low.includes('meropenem') || low.includes('imipenem') || low.includes('ertapenem')) return 'Carbapenem';
  if (low.includes('ceftriaxone') || low.includes('cefotaxime') || low.includes('ceftazidime')) return '3rd Gen Cephalosporin';
  if (low.includes('ciprofloxacin') || low.includes('levofloxacin')) return 'Fluoroquinolone';
  if (low.includes('gentamicin') || low.includes('amikacin')) return 'Aminoglycoside';
  if (low.includes('vancomycin')) return 'Glycopeptide';
  if (low.includes('colistin')) return 'Polymyxin';
  if (low.includes('nitrofurantoin')) return 'Nitrofuran';
  if (low.includes('cefoxitin') || low.includes('oxacillin')) return 'Penicillinase-stable Penicillin';
  if (low.includes('ampicillin') || low.includes('amoxicillin')) return 'Penicillin';
  return 'Beta-lactam';
}

function parseCsvRows(text: string): ParsedRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length <= 1) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (names: string[], fallback?: number): number => {
    for (const n of names) {
      const i = headers.indexOf(n);
      if (i >= 0) return i;
    }
    return fallback ?? -1;
  };

  const colPatient = idx(['patient_id_hash', 'patient_id'], 0);
  const colCounty = idx(['county'], 1);
  const colPathogen = idx(['pathogen', 'organism'], 2);
  const colAbx = idx(['antibiotic', 'antibiotic_tested'], 3);
  const colSir = idx(['sir_result', 'sir'], 4);
  const colSector = idx(['sector'], 5);
  const colSpec = idx(['specimen_type', 'specimen']);
  const colClass = idx(['antibiotic_class']);
  const colWard = idx(['ward_type', 'ward']);
  const colOrigin = idx(['infection_origin', 'origin']);
  const colMic = idx(['mic_value', 'mic']);
  const colZone = idx(['zone_diameter_mm', 'zone_mm', 'zone']);

  return lines.slice(1).map((line, index) => {
    const cells = line.split(',').map((c) => c.trim());
    const get = (i: number, def = '') => (i >= 0 && i < cells.length ? cells[i] : def);

    const patient_id_hash = get(colPatient);
    const county = get(colCounty);
    const pathogen = get(colPathogen);
    const antibiotic = get(colAbx);
    const sir_result = get(colSir).toUpperCase();
    const sectorRaw = get(colSector, 'Human') || 'Human';
    const sector = ['Human', 'Animal', 'Environment'].includes(sectorRaw) ? sectorRaw : 'Human';
    const specimen_type = get(colSpec) || (sector === 'Animal' ? 'Milk (Mastitis)' : 'Urine');
    const antibiotic_class = get(colClass) || inferAbxClass(antibiotic || 'Ceftriaxone');
    const ward_type = get(colWard) || undefined;
    const originRaw = get(colOrigin).toLowerCase();
    const infection_origin: 'hospital' | 'community' | undefined =
      originRaw === 'hospital' || originRaw === 'community'
        ? originRaw
        : ward_type
        ? 'hospital'
        : undefined;
    const micRaw = get(colMic);
    const zoneRaw = get(colZone);
    const mic_value = micRaw !== '' && !Number.isNaN(Number(micRaw)) ? Number(micRaw) : null;
    const zone_diameter_mm = zoneRaw !== '' && !Number.isNaN(Number(zoneRaw)) ? Number(zoneRaw) : null;

    let error: string | undefined;
    if (!patient_id_hash) error = 'Missing patient_id_hash';
    else if (!['S', 'I', 'R'].includes(sir_result)) error = 'Mandatory sir_result must be S, I, or R';
    else if (!county || !pathogen) error = 'Missing county or pathogen';

    let clsiFlagsCount = 0;
    let clsiFirstMessage: string | undefined;
    if (!error) {
      const clsi = previewClsiRules({
        pathogen,
        antibiotic_tested: antibiotic || 'Ceftriaxone',
        antibiotic_class,
        sir_result: sir_result as SirResult,
        specimen_type,
        mic_value,
        zone_diameter_mm,
        sector: sector as SectorType,
      });
      clsiFlagsCount = clsi.flags.length;
      clsiFirstMessage = clsi.flags[0]?.message;
    }

    return {
      rowNumber: index + 2,
      patient_id_hash,
      county,
      pathogen,
      antibiotic,
      antibiotic_class,
      sir_result,
      sector,
      specimen_type,
      ward_type,
      infection_origin,
      mic_value,
      zone_diameter_mm,
      clsiFlagsCount,
      clsiFirstMessage,
      valid: !error,
      error,
    };
  });
}

function DryRunPreviewBox({ preview, label }: { preview: InteropDryRunResult; label: string }) {
  return (
    <div className="p-3.5 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-secondary)] space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--text-primary)]">{label} Pre-Flight Dry-Run</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" label={`Parsed: ${preview.parsed_count}`} />
          <Badge
            tone={preview.clsi_flags_count > 0 ? 'warning' : 'success'}
            label={`CLSI Flags: ${preview.clsi_flags_count}`}
          />
          <Badge
            tone={preview.unmapped_terms.length > 0 ? 'warning' : 'success'}
            label={`Unmapped Terms: ${preview.unmapped_terms.length}`}
          />
        </div>
      </div>

      {preview.unmapped_terms.length > 0 && (
        <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Unmapped Terminology Detected ({preview.unmapped_terms.length})</span>
          </p>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {preview.unmapped_terms.map((t) => (
              <span key={`${t.source_field}-${t.local_value}`} className="font-mono">
                {t.source_field}: &ldquo;{t.local_value}&rdquo; ({t.occurrences}x &rarr; {t.suggested_code})
              </span>
            ))}
          </div>
        </div>
      )}

      {preview.preview_items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                <th className="py-1.5 pr-2">Patient</th>
                <th className="py-1.5 pr-2">County</th>
                <th className="py-1.5 pr-2">Pathogen</th>
                <th className="py-1.5 pr-2">Specimen</th>
                <th className="py-1.5">Antibiotic &amp; S/I/R</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {preview.preview_items.map((item, idx) => (
                <tr key={`${item.patient_id_hash || idx}-${idx}`}>
                  <td className="py-1.5 pr-2 font-mono">{item.patient_id_hash || 'N/A'}</td>
                  <td className="py-1.5 pr-2">{item.county || 'N/A'}</td>
                  <td className="py-1.5 pr-2 italic">{item.pathogen || 'N/A'}</td>
                  <td className="py-1.5 pr-2">{item.specimen_type || 'N/A'}</td>
                  <td className="py-1.5 font-mono">
                    {item.antibiotic_tested || 'N/A'}: <strong>{item.sir_result || 'N/A'}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function BulkImportPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'csv' | 'whonet' | 'fhir' | 'dhis2'>('csv');
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [rows, setRows] = useState<ParsedRow[]>(() => parseCsvRows(SAMPLE_CSV));
  const [committedCount, setCommittedCount] = useState<number | null>(null);
  const [whonetText, setWhonetText] = useState(SAMPLE_WHONET);
  const [whonetPreview, setWhonetPreview] = useState<InteropDryRunResult | null>(null);
  const [fhirText, setFhirText] = useState(SAMPLE_FHIR);
  const [fhirPreview, setFhirPreview] = useState<InteropDryRunResult | null>(null);
  const [dhis2Period, setDhis2Period] = useState(() => new Date().toISOString().slice(0, 7).replace('-', ''));
  const [dhis2County, setDhis2County] = useState<string>(user?.county || '');

  const dhis2Query = useQuery({
    queryKey: ['interop', 'dhis2-export', dhis2Period, dhis2County],
    queryFn: () => {
      const params = new URLSearchParams();
      if (dhis2Period.trim()) params.set('period', dhis2Period.trim());
      if (dhis2County) params.set('county', dhis2County);
      const qs = params.toString();
      return apiClient.get<{
        dataSet: string;
        completeDate: string;
        period: string;
        orgUnitsCount: number;
        dataValues: Array<{ dataElement: string; period: string; orgUnit: string; county: string; value: number }>;
      }>(`${API_ENDPOINTS.interop.dhis2Export}${qs ? `?${qs}` : ''}`);
    },
    enabled: activeTab === 'dhis2',
    staleTime: STALE_TIMES.analytics,
  });

  const syncLogQuery = useQuery({
    queryKey: ['interop', 'sync-log'],
    queryFn: () =>
      apiClient.get<{
        items: Array<{
          id: string;
          system: string;
          period: string;
          records_count: number;
          status: string;
          actor_email: string;
          created_at: string;
        }>;
      }>(API_ENDPOINTS.interop.syncLog),
    staleTime: STALE_TIMES.analytics,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
    void queryClient.invalidateQueries({ queryKey: ['cases'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
    void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    void queryClient.invalidateQueries({ queryKey: ['ml'] });
    void queryClient.invalidateQueries({ queryKey: ['interop'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'glass-mappings-unmapped'] });
  };

  const bulkMutation = useMutation({
    mutationFn: (payloadRows: ParsedRow[]) =>
      apiClient.post<{ imported_count: number; items: PredictionRecord[] }>(API_ENDPOINTS.predictions.bulk, {
        rows: payloadRows.map((r) => ({
          patient_id_hash: r.patient_id_hash,
          county: r.county,
          sub_county: 'Central',
          facility_name: `${r.county} Bulk Import Facility`,
          facility_type: 'County Referral Hospital',
          sector: (['Human', 'Animal', 'Environment'].includes(r.sector) ? r.sector : 'Human') as SectorType,
          specimen_type: r.specimen_type,
          pathogen: r.pathogen,
          test_method: r.mic_value != null ? 'Automated Broth Microdilution (VITEK 2)' : 'Kirby-Bauer Disk Diffusion',
          antibiotic_tested: r.antibiotic || 'Ceftriaxone',
          antibiotic_class: r.antibiotic_class,
          sir_result: r.sir_result as SirResult,
          ward_type: r.ward_type,
          infection_origin: r.infection_origin,
          mic_value: r.mic_value,
          zone_diameter_mm: r.zone_diameter_mm,
          collection_date: new Date().toISOString().slice(0, 10),
        })),
      }),
    onSuccess: (res) => {
      setCommittedCount(res.imported_count);
      invalidateAll();
      pushToast({ title: `Imported ${res.imported_count} valid isolate(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Bulk import failed',
        tone: 'critical',
      });
    },
  });

  const whonetDryRunMutation = useMutation({
    mutationFn: (text: string) =>
      apiClient.post<InteropDryRunResult>(API_ENDPOINTS.interop.whonet, { text, dry_run: true }),
    onSuccess: (res) => {
      setWhonetPreview(res);
      pushToast({
        title: `Dry-run: ${res.parsed_count} isolate(s), ${res.clsi_flags_count} CLSI flag(s)`,
        tone: res.unmapped_terms.length > 0 || res.clsi_flags_count > 0 ? 'warning' : 'success',
      });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'WHONET dry-run failed.', tone: 'error' });
    },
  });

  const whonetMutation = useMutation({
    mutationFn: (text: string) =>
      apiClient.post<{ imported_count: number; sync_id: string }>(API_ENDPOINTS.interop.whonet, { text }),
    onSuccess: (res) => {
      setWhonetPreview(null);
      invalidateAll();
      pushToast({ title: `WHONET imported ${res.imported_count} AST result(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'WHONET import failed.', tone: 'error' });
    },
  });

  const fhirDryRunMutation = useMutation({
    mutationFn: (rawJson: string) => {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      return apiClient.post<InteropDryRunResult>(API_ENDPOINTS.interop.fhir, { bundle: parsed, dry_run: true });
    },
    onSuccess: (res) => {
      setFhirPreview(res);
      pushToast({
        title: `Dry-run: ${res.parsed_count} Observation(s), ${res.clsi_flags_count} CLSI flag(s)`,
        tone: res.unmapped_terms.length > 0 || res.clsi_flags_count > 0 ? 'warning' : 'success',
      });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Invalid FHIR Bundle JSON.', tone: 'error' });
    },
  });

  const fhirMutation = useMutation({
    mutationFn: (rawJson: string) => {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      return apiClient.post<{ imported_count: number; sync_id: string }>(API_ENDPOINTS.interop.fhir, parsed);
    },
    onSuccess: (res) => {
      setFhirPreview(null);
      invalidateAll();
      pushToast({ title: `HL7 FHIR R4 ingested ${res.imported_count} Observation(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Invalid FHIR Bundle JSON.', tone: 'error' });
    },
  });

  const dhis2PushMutation = useMutation({
    mutationFn: () =>
      apiClient.post<{ status: string; sync_id: string }>(API_ENDPOINTS.interop.dhis2Push, {
        period: dhis2Period.trim() || undefined,
        county: dhis2County || undefined,
      }),
    onSuccess: (res) => {
      invalidateAll();
      pushToast({ title: `KHIS / DHIS2 dataset pushed (${res.sync_id})`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'DHIS2 push failed.', tone: 'error' });
    },
  });

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (activeTab === 'whonet') {
      setWhonetText(text);
      setWhonetPreview(null);
    } else if (activeTab === 'fhir') {
      setFhirText(text);
      setFhirPreview(null);
    } else {
      setCsvText(text);
      setRows(parseCsvRows(text));
      setCommittedCount(null);
    }
  };

  const validRows = rows.filter((r) => r.valid);
  const invalidRows = rows.filter((r) => !r.valid);
  const clsiFlaggedCsvCount = validRows.filter((r) => r.clsiFlagsCount > 0).length;

  const handleDownloadErrors = () => {
    const lines = [
      'row,patient_id_hash,error',
      ...invalidRows.map((r) => `${r.rowNumber},${r.patient_id_hash},"${r.error}"`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amr-bulk-import-errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDhis2Json = () => {
    if (!dhis2Query.data) return;
    const blob = new Blob([JSON.stringify(dhis2Query.data, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khis-dhis2-${dhis2Query.data.period}-${dhis2County || 'national'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'KHIS / DHIS2 JSON payload downloaded', tone: 'success' });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">
          Batch Ingestion &amp; LIS / KHIS Interoperability
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Bulk Import, WHONET, HL7 FHIR &amp; DHIS2 Sync
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Ingest CSV sheets, native WHONET exports, or HL7 FHIR R4 Microbiology bundles with dry-run CLSI &amp; ontology pre-flight checks, and push Kenya KHIS / DHIS2 indicators.
        </p>
      </div>

      <Tabs
        ariaLabel="Ingestion mode"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as typeof activeTab)}
        items={[
          { id: 'csv', label: 'CSV Bulk Import' },
          { id: 'whonet', label: 'WHONET Export' },
          { id: 'fhir', label: 'HL7 FHIR R4' },
          { id: 'dhis2', label: 'KHIS / DHIS2 Sync' },
        ]}
      />

      {activeTab === 'csv' && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <Upload className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
              <span>Upload CSV file:</span>
              <input type="file" accept=".csv,text/csv" onChange={(e) => void handleFileChange(e)} className="text-xs" />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {clsiFlaggedCsvCount > 0 && (
                <Badge tone="warning" label={`${clsiFlaggedCsvCount} CLSI pre-flight flag(s)`} />
              )}
              {invalidRows.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleDownloadErrors}
                  leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Download errors ({invalidRows.length})
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                disabled={validRows.length === 0 || bulkMutation.isPending}
                loading={bulkMutation.isPending}
                onClick={() => bulkMutation.mutate(validRows)}
              >
                Commit valid rows ({validRows.length})
              </Button>
            </div>
          </div>

          <p className="text-[11px] text-[var(--text-muted)]">
            Supported optional columns: <code className="font-mono">specimen_type, antibiotic_class, ward_type, infection_origin, mic_value, zone_diameter_mm</code>.
          </p>

          <textarea
            rows={5}
            aria-label="CSV preview content"
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setRows(parseCsvRows(e.target.value));
              setCommittedCount(null);
            }}
            className="w-full p-3 font-mono text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />

          {committedCount !== null && (
            <div className="flex items-center gap-2 p-3 rounded-[var(--radius-btn)] bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)] text-xs">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Successfully committed {committedCount} validated isolate(s) into Prediction History.</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Row</th>
                  <th className="py-2 pr-3">Patient Hash</th>
                  <th className="py-2 pr-3">County / Sector / Specimen</th>
                  <th className="py-2 pr-3">Pathogen &amp; S/I/R</th>
                  <th className="py-2">Validation &amp; CLSI Pre-Flight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="py-2 pr-3 font-mono tabular-nums">{r.rowNumber}</td>
                    <td className="py-2 pr-3 font-mono">{r.patient_id_hash || 'N/A'}</td>
                    <td className="py-2 pr-3">
                      {r.county} · {r.sector} · {r.specimen_type}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="italic">{r.pathogen}</span> ({r.antibiotic}: {r.sir_result || 'missing'}
                      {r.mic_value != null ? `, MIC ${r.mic_value}` : ''})
                    </td>
                    <td className="py-2 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          tone={r.valid ? 'success' : 'critical'}
                          label={r.valid ? 'Valid' : r.error || 'Invalid'}
                        />
                        {r.valid && r.clsiFlagsCount > 0 && (
                          <Badge tone="warning" label={`CLSI (${r.clsiFlagsCount})`} />
                        )}
                      </div>
                      {r.clsiFirstMessage && (
                        <p className="text-[11px] text-[var(--text-muted)]">{r.clsiFirstMessage}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'whonet' && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">Native WHONET CSV / TSV Parser</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Automatically parses <code className="font-mono">CRO_NM</code>, <code className="font-mono">MEM_ND10</code>,{' '}
                <code className="font-mono">ORGANISM</code>, <code className="font-mono">SPEC_TYPE</code>, and runs CLSI breakpoint verification.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Upload className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
                <input type="file" accept=".txt,.csv,.tsv" onChange={(e) => void handleFileChange(e)} className="text-xs" />
              </label>
              <Button
                variant="secondary"
                size="sm"
                loading={whonetDryRunMutation.isPending}
                onClick={() => whonetDryRunMutation.mutate(whonetText)}
                leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Dry-Run Preview
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={whonetMutation.isPending}
                onClick={() => whonetMutation.mutate(whonetText)}
              >
                Import WHONET Export
              </Button>
            </div>
          </div>

          <textarea
            rows={7}
            aria-label="WHONET export payload"
            value={whonetText}
            onChange={(e) => {
              setWhonetText(e.target.value);
              setWhonetPreview(null);
            }}
            className="w-full p-3 font-mono text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />

          {whonetPreview && <DryRunPreviewBox preview={whonetPreview} label="WHONET" />}
        </Card>
      )}

      {activeTab === 'fhir' && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">HL7 FHIR R4 Bundle Ingestion</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Accepts <code className="font-mono">Bundle</code>, <code className="font-mono">DiagnosticReport</code>, or{' '}
                <code className="font-mono">Observation</code> payloads from VITEK 2 / BD Phoenix LIS middleware.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={fhirDryRunMutation.isPending}
                onClick={() => fhirDryRunMutation.mutate(fhirText)}
                leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Dry-Run Preview
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={fhirMutation.isPending}
                onClick={() => fhirMutation.mutate(fhirText)}
              >
                Ingest FHIR Bundle
              </Button>
            </div>
          </div>

          <textarea
            rows={14}
            aria-label="HL7 FHIR R4 JSON payload"
            value={fhirText}
            onChange={(e) => {
              setFhirText(e.target.value);
              setFhirPreview(null);
            }}
            className="w-full p-3 font-mono text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />

          {fhirPreview && <DryRunPreviewBox preview={fhirPreview} label="HL7 FHIR R4" />}
        </Card>
      )}

      {activeTab === 'dhis2' && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">Kenya KHIS / DHIS2 Monthly Indicator Sync</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Generates <code className="font-mono">KE_MOH_AMR_GLASS_MONTHLY</code> dataValueSet payloads mapped to Kenyan county orgUnits.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Period:</span>
                <input
                  type="text"
                  aria-label="DHIS2 reporting period YYYYMM"
                  value={dhis2Period}
                  onChange={(e) => setDhis2Period(e.target.value)}
                  className="w-24 min-h-[34px] px-2 font-mono text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                />
              </label>
              <select
                aria-label="DHIS2 county scope"
                value={dhis2County}
                disabled={Boolean(user?.county)}
                onChange={(e) => setDhis2County(e.target.value)}
                className="min-h-[34px] px-2.5 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="">All Counties</option>
                {KENYA_COUNTIES_LIST.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {dhis2Query.data && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleDownloadDhis2Json}
                  leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Download JSON
                </Button>
              )}
              {(user?.role === 'admin' || user?.role === 'analyst') && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={dhis2PushMutation.isPending}
                  onClick={() => dhis2PushMutation.mutate()}
                  leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Push to KHIS
                </Button>
              )}
            </div>
          </div>

          {dhis2Query.data && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">OrgUnit</th>
                    <th className="py-2 pr-3">County</th>
                    <th className="py-2 pr-3">Data Element</th>
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {dhis2Query.data.dataValues.slice(0, 18).map((dv, idx) => (
                    <tr key={`${dv.orgUnit}-${dv.dataElement}-${idx}`}>
                      <td className="py-2 pr-3 font-mono">{dv.orgUnit}</td>
                      <td className="py-2 pr-3">{dv.county}</td>
                      <td className="py-2 pr-3 font-mono">{dv.dataElement}</td>
                      <td className="py-2 pr-3 font-mono">{dv.period}</td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold">{dv.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Recent Interoperability Sync Log */}
      {syncLogQuery.data && syncLogQuery.data.items.length > 0 && (
        <Card padding="md" className="space-y-3">
          <h2 className="font-display text-sm font-semibold">Recent Interoperability Sync History</h2>
          <div className="divide-y divide-[var(--border-primary)] text-xs">
            {syncLogQuery.data.items.slice(0, 8).map((log) => (
              <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="info" label={log.system} />
                  <span className="font-mono">{log.id}</span>
                  <span className="text-[var(--text-muted)]">by {log.actor_email}</span>
                </div>
                <div className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {log.records_count} record(s) · {log.period} · {log.status} · {log.created_at.slice(0, 16).replace('T', ' ')}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

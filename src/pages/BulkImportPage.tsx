import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Send, Upload } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Badge, Button, Card, Tabs, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { PredictionRecord, SectorType, SirResult } from '@/src/types/amr';

interface ParsedRow {
  rowNumber: number;
  patient_id_hash: string;
  county: string;
  pathogen: string;
  antibiotic: string;
  sir_result: string;
  sector: string;
  valid: boolean;
  error?: string;
}

const SAMPLE_CSV = `patient_id_hash,county,pathogen,antibiotic,sir_result,sector
pt_bulk_101,Nairobi,Klebsiella pneumoniae,Ceftriaxone,R,Human
pt_bulk_102,Mombasa,Escherichia coli,Nitrofurantoin,S,Human
pt_bulk_103,Kisumu,Staphylococcus aureus,Cefoxitin,,Animal`;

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

function parseCsvRows(text: string): ParsedRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length <= 1) return [];
  return lines.slice(1).map((line, index) => {
    const [
      patient_id_hash = '',
      county = '',
      pathogen = '',
      antibiotic = '',
      sir_result = '',
      sector = 'Human',
    ] = line.split(',').map((c) => c.trim());
    let error: string | undefined;
    if (!patient_id_hash) error = 'Missing patient_id_hash';
    else if (!['S', 'I', 'R'].includes(sir_result.toUpperCase())) error = 'Mandatory sir_result must be S, I, or R';
    else if (!county || !pathogen) error = 'Missing county or pathogen';

    return {
      rowNumber: index + 2,
      patient_id_hash,
      county,
      pathogen,
      antibiotic,
      sir_result: sir_result.toUpperCase(),
      sector,
      valid: !error,
      error,
    };
  });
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
  const [fhirText, setFhirText] = useState(SAMPLE_FHIR);

  const dhis2Query = useQuery({
    queryKey: ['interop', 'dhis2-export'],
    queryFn: () =>
      apiClient.get<{
        dataSet: string;
        completeDate: string;
        period: string;
        orgUnitsCount: number;
        dataValues: Array<{ dataElement: string; period: string; orgUnit: string; county: string; value: number }>;
      }>(API_ENDPOINTS.interop.dhis2Export),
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
          specimen_type: 'Urine',
          pathogen: r.pathogen,
          test_method: 'Kirby-Bauer Disk Diffusion',
          antibiotic_tested: r.antibiotic || 'Ceftriaxone',
          antibiotic_class: '3rd Gen Cephalosporin',
          sir_result: r.sir_result as SirResult,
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

  const whonetMutation = useMutation({
    mutationFn: (text: string) =>
      apiClient.post<{ imported_count: number; sync_id: string }>(API_ENDPOINTS.interop.whonet, { text }),
    onSuccess: (res) => {
      invalidateAll();
      pushToast({ title: `WHONET imported ${res.imported_count} AST result(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'WHONET import failed.', tone: 'error' });
    },
  });

  const fhirMutation = useMutation({
    mutationFn: (rawJson: string) => {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      return apiClient.post<{ imported_count: number; sync_id: string }>(API_ENDPOINTS.interop.fhir, parsed);
    },
    onSuccess: (res) => {
      invalidateAll();
      pushToast({ title: `HL7 FHIR R4 ingested ${res.imported_count} Observation(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Invalid FHIR Bundle JSON.', tone: 'error' });
    },
  });

  const dhis2PushMutation = useMutation({
    mutationFn: () => apiClient.post<{ status: string; sync_id: string }>(API_ENDPOINTS.interop.dhis2Push, {}),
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
    } else {
      setCsvText(text);
      setRows(parseCsvRows(text));
      setCommittedCount(null);
    }
  };

  const validRows = rows.filter((r) => r.valid);
  const invalidRows = rows.filter((r) => !r.valid);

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
          Ingest CSV sheets, native WHONET exports, or HL7 FHIR R4 Microbiology bundles, and export
          monthly aggregates for Kenya KHIS / DHIS2.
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
            <div className="flex items-center gap-2">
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

          <textarea
            rows={4}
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
                  <th className="py-2 pr-3">County / Sector</th>
                  <th className="py-2 pr-3">Pathogen &amp; S/I/R</th>
                  <th className="py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="py-2 pr-3 font-mono tabular-nums">{r.rowNumber}</td>
                    <td className="py-2 pr-3 font-mono">{r.patient_id_hash || '—'}</td>
                    <td className="py-2 pr-3">{r.county} · {r.sector}</td>
                    <td className="py-2 pr-3">
                      <span className="italic">{r.pathogen}</span> ({r.antibiotic}: {r.sir_result || 'missing'})
                    </td>
                    <td className="py-2">
                      <Badge
                        tone={r.valid ? 'success' : 'critical'}
                        label={r.valid ? 'Valid' : r.error || 'Invalid'}
                      />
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
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Upload className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
                <input type="file" accept=".txt,.csv,.tsv" onChange={(e) => void handleFileChange(e)} className="text-xs" />
              </label>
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
            onChange={(e) => setWhonetText(e.target.value)}
            className="w-full p-3 font-mono text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />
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
            <Button
              variant="primary"
              size="sm"
              loading={fhirMutation.isPending}
              onClick={() => fhirMutation.mutate(fhirText)}
            >
              Ingest FHIR Bundle
            </Button>
          </div>

          <textarea
            rows={14}
            aria-label="HL7 FHIR R4 JSON payload"
            value={fhirText}
            onChange={(e) => setFhirText(e.target.value)}
            className="w-full p-3 font-mono text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />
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
            {(user?.role === 'admin' || user?.role === 'analyst') && (
              <Button
                variant="primary"
                size="sm"
                loading={dhis2PushMutation.isPending}
                onClick={() => dhis2PushMutation.mutate()}
                leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Push Aggregate Indicators to KHIS
              </Button>
            )}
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
                  {dhis2Query.data.dataValues.slice(0, 15).map((dv, idx) => (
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
                  {log.records_count} record(s) · {log.status} · {log.created_at.slice(0, 16).replace('T', ' ')}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Upload } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Badge, Button, Card, useToast } from '@/src/design-system/primitives';
import { queryKeys } from '@/src/lib/queryClient';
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
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [rows, setRows] = useState<ParsedRow[]>(() => parseCsvRows(SAMPLE_CSV));
  const [committedCount, setCommittedCount] = useState<number | null>(null);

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
      void queryClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['ml'] });
      pushToast({ title: `Imported ${res.imported_count} valid isolate(s)`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Bulk import failed',
        tone: 'critical',
      });
    },
  });

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setRows(parseCsvRows(text));
    setCommittedCount(null);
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
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Batch Ingestion</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Bulk CSV Import</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Upload isolate CSV files, verify column mapping, inspect row-level validation, and confirm valid rows.
        </p>
      </div>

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
                <th className="py-2 pr-3">Pathogen & S/I/R</th>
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
    </div>
  );
}

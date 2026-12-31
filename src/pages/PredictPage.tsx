import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FlaskConical,
  History,
  MapPin,
  Printer,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  WifiOff,
} from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Button,
  Card,
  DisclaimerBanner,
  SourceBadge,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { getChartTheme } from '@/src/lib/chartTheme';
import {
  evaluateClientAstPanel,
  getPresetPanelForPathogen,
  previewClsiRules,
} from '@/src/lib/clsiRules';
import { enqueueIsolate, generateIdempotencyKey } from '@/src/lib/offlineQueue';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { detectPotentialPii } from '@/src/lib/standards';
import { EmpiricSafetyChecklist } from '@/src/components/clinical/EmpiricSafetyChecklist';
import type {
  AntibiogramResponse,
  AstPanelEntry,
  LabQueueItem,
  PatientHistoryResponse,
  PredictionRecord,
  SectorType,
  SirResult,
} from '@/src/types/amr';

const predictSchema = z.object({
  patient_id_hash: z
    .string()
    .trim()
    .min(4, 'Enter a pseudonymous patient/host hash (min 4 chars).')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Use only alphanumeric characters, underscores, or hyphens (no names or IDs).'),
  county: z.string().min(1, 'County is required.'),
  sub_county: z.string().trim().min(1, 'Sub-county is required.'),
  facility_name: z.string().trim().min(2, 'Facility or sampling site name is required.'),
  facility_type: z.string().min(1, 'Facility type is required.'),
  sector: z.enum(['Human', 'Animal', 'Environment']),
  sub_sector: z.string().optional(),
  specimen_type: z.string().min(1, 'Specimen type is required.'),
  pathogen: z.string().min(1, 'Pathogen is required.'),
  test_method: z.string().min(1, 'Test method is required.'),
  antibiotic_tested: z.string().min(1),
  antibiotic_class: z.string().min(1),
  sir_result: z.enum(['S', 'I', 'R']),
  breakpoint_standard: z.enum(['CLSI', 'EUCAST']),
  isolate_eligibility: z.enum(['diagnostic', 'screening']),
  collection_date: z.string().min(1, 'Collection date is required.'),
  admission_date: z.string().optional(),
  zone_diameter_mm: z.string().optional(),
  mic_value: z.string().optional(),
  esbl_flag: z.enum(['yes', 'no', 'unknown']),
  carbapenemase_flag: z.enum(['yes', 'no', 'unknown']),
  age_years: z.string().optional(),
  sex: z.enum(['female', 'male', 'unknown']),
  ward_type: z.string().optional(),
  infection_origin: z.enum(['community', 'hospital', 'unknown']),
  recent_hospitalisation_12m: z.enum(['yes', 'no', 'unknown']),
  prior_antibiotic_exposure: z.enum(['yes', 'no', 'unknown']),
  prior_antibiotic_drug: z.string().optional(),
  prior_antibiotic_days: z.string().optional(),
  prior_otc_exposure: z.enum(['yes', 'no', 'unknown']).optional(),
  prior_abx_source: z.string().optional(),
  animal_species: z.string().optional(),
  herd_management: z.string().optional(),
  environmental_matrix: z.string().optional(),
  latitude: z.string().optional(),
  longitude: z.string().optional(),
  simulate_fallback: z.boolean().optional(),
});

type PredictFormValues = z.infer<typeof predictSchema>;

function inferAwareLabel(antibiotic: string): 'Access' | 'Watch' | 'Reserve' {
  const low = antibiotic.toLowerCase();
  if (low.includes('colistin') || low.includes('linezolid')) return 'Reserve';
  if (low.includes('ceftriaxone') || low.includes('meropenem') || low.includes('ciprofloxacin') || low.includes('ceftazidime') || low.includes('vancomycin') || low.includes('erythromycin')) {
    return 'Watch';
  }
  return 'Access';
}

export function PredictPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const { isOnline } = useOnlineStatus();
  const rqClient = useQueryClient();

  const [submissionMode, setSubmissionMode] = useState<'post_ast' | 'empiric'>('post_ast');
  const [astInputMode, setAstInputMode] = useState<'single' | 'panel'>('single');
  const [panelEntries, setPanelEntries] = useState<AstPanelEntry[]>(() =>
    getPresetPanelForPathogen('Klebsiella pneumoniae', 'Blood').map((p) => ({
      antibiotic_tested: p.antibiotic_tested,
      antibiotic_class: p.antibiotic_class,
      sir_result: p.default_sir,
      mic_value: null,
      zone_diameter_mm: null,
    }))
  );
  const [createdResult, setCreatedResult] = useState<PredictionRecord | null>(null);
  const [sentToLab, setSentToLab] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);

  const recentQuery = useQuery({
    queryKey: queryKeys.predictions.list(),
    queryFn: () => apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list),
    staleTime: STALE_TIMES.predictions,
  });

  const result = createdResult ?? recentQuery.data?.items[0] ?? null;

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PredictFormValues>({
    resolver: zodResolver(predictSchema),
    defaultValues: {
      patient_id_hash: 'pt_8f3a91c2',
      county: user?.county || 'Nairobi',
      sub_county: 'Westlands',
      facility_name: 'Kenyatta National Hospital',
      facility_type: 'National Referral Hospital',
      sector: 'Human',
      sub_sector: 'Inpatient Acute',
      specimen_type: 'Blood',
      pathogen: 'Klebsiella pneumoniae',
      test_method: 'Vitek 2 Automated MIC',
      antibiotic_tested: 'Ceftriaxone',
      antibiotic_class: '3rd Gen Cephalosporin',
      sir_result: 'R',
      breakpoint_standard: 'CLSI',
      isolate_eligibility: 'diagnostic',
      collection_date: '2026-11-29',
      admission_date: '2026-11-24',
      esbl_flag: 'yes',
      carbapenemase_flag: 'no',
      age_years: '54',
      sex: 'female',
      ward_type: 'ICU',
      infection_origin: 'hospital',
      recent_hospitalisation_12m: 'yes',
      prior_antibiotic_exposure: 'yes',
      prior_antibiotic_drug: 'Ceftriaxone',
      prior_antibiotic_days: '6',
      prior_otc_exposure: 'unknown',
      prior_abx_source: 'unknown',
      simulate_fallback: false,
    },
  });

  const watchedSector = watch('sector');
  const watchedCounty = watch('county');
  const watchedWard = watch('ward_type');
  const watchedSpecimen = watch('specimen_type');
  const watchedPriorAbx = watch('prior_antibiotic_exposure');
  const watchedPatientHash = watch('patient_id_hash');
  const watchedPathogen = watch('pathogen');
  const watchedAntibiotic = watch('antibiotic_tested');
  const watchedAntibioticClass = watch('antibiotic_class');
  const watchedSir = watch('sir_result');
  const watchedBreakpointStd = watch('breakpoint_standard');
  const watchedMic = watch('mic_value');
  const watchedZone = watch('zone_diameter_mm');
  const watchedEsbl = watch('esbl_flag');
  const watchedCarb = watch('carbapenemase_flag');
  const watchedFacility = watch('facility_name');
  const watchedSubCounty = watch('sub_county');
  const watchedEnvMatrix = watch('environmental_matrix');
  const watchedAnimalSpecies = watch('animal_species');
  const watchedPriorDrug = watch('prior_antibiotic_drug');

  // Debounced patient_id_hash for prospective colonization & cluster intelligence
  const [debouncedPid, setDebouncedPid] = useState(watchedPatientHash);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedPid(watchedPatientHash.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [watchedPatientHash]);

  const patientHistoryQuery = useQuery({
    queryKey: ['predictions', 'patient-history', debouncedPid, watchedFacility, watchedWard, watchedCounty] as const,
    queryFn: () =>
      apiClient.get<PatientHistoryResponse>(API_ENDPOINTS.predictions.patientHistory, {
        params: {
          patient_id_hash: debouncedPid,
          facility_name: watchedFacility || '',
          ward_type: watchedWard || '',
          county: watchedCounty || '',
        },
      }),
    enabled: debouncedPid.length >= 4 && isOnline,
    staleTime: STALE_TIMES.predictions,
  });

  // Fetch local CLSI M39 Antibiogram when in Pre-Culture Empiric mode to guide bedside choices
  const antibiogramQuery = useQuery({
    queryKey: ['analytics', 'antibiogram', 'empiric-guide', watchedCounty] as const,
    queryFn: () =>
      apiClient.get<AntibiogramResponse>(API_ENDPOINTS.analytics.antibiogram, {
        params: {
          county: watchedCounty,
          deduplicate: 'true',
          human_diagnostic_only: 'true',
        },
      }),
    enabled: submissionMode === 'empiric' && isOnline,
    staleTime: STALE_TIMES.analytics,
  });

  const localEmpiricOptions = useMemo(() => {
    const data = antibiogramQuery.data;
    if (!data) return [];
    const row = data.matrix.find((m) => m.pathogen.toLowerCase() === watchedPathogen.toLowerCase()) || data.matrix[0];
    if (!row) return [];
    return Object.entries(row.cells)
      .filter(([, cell]) => cell !== null && cell.n > 0)
      .map(([antibiotic, cell]) => ({
        antibiotic,
        aware: inferAwareLabel(antibiotic),
        pctSusceptible: cell!.pct_susceptible,
        n: cell!.n,
        lowNCaution: cell!.low_n_caution,
      }))
      .sort((a, b) => b.pctSusceptible - a.pctSusceptible);
  }, [antibiogramQuery.data, watchedPathogen]);

  const loadPanelPreset = () => {
    setPanelEntries(
      getPresetPanelForPathogen(watchedPathogen, watchedSpecimen).map((p) => ({
        antibiotic_tested: p.antibiotic_tested,
        antibiotic_class: p.antibiotic_class,
        sir_result: p.default_sir,
        mic_value: null,
        zone_diameter_mm: null,
      }))
    );
  };

  const piiWarnings = useMemo(() => {
    const combined = [
      watchedFacility,
      watchedSubCounty,
      watchedEnvMatrix,
      watchedAnimalSpecies,
      watchedPriorDrug,
    ]
      .filter(Boolean)
      .join(' ');
    return detectPotentialPii(combined);
  }, [watchedFacility, watchedSubCounty, watchedEnvMatrix, watchedAnimalSpecies, watchedPriorDrug]);

  const clsiPreview = useMemo(() => {
    const micNum = watchedMic && watchedMic.trim() !== '' ? Number(watchedMic) : null;
    const zoneNum = watchedZone && watchedZone.trim() !== '' ? Number(watchedZone) : null;
    return previewClsiRules({
      pathogen: watchedPathogen,
      specimen_type: watchedSpecimen,
      antibiotic_tested: watchedAntibiotic,
      antibiotic_class: watchedAntibioticClass,
      sir_result: watchedSir,
      mic_value: micNum !== null && !Number.isNaN(micNum) ? micNum : null,
      zone_diameter_mm: zoneNum !== null && !Number.isNaN(zoneNum) ? zoneNum : null,
      esbl_flag: watchedEsbl,
      carbapenemase_flag: watchedCarb,
      breakpoint_standard: watchedBreakpointStd,
      sector: watchedSector,
    });
  }, [
    watchedPathogen,
    watchedSpecimen,
    watchedAntibiotic,
    watchedAntibioticClass,
    watchedSir,
    watchedMic,
    watchedZone,
    watchedEsbl,
    watchedCarb,
    watchedBreakpointStd,
    watchedSector,
  ]);

  const panelPreview = useMemo(() => {
    const valid = panelEntries.filter(
      (e): e is { antibiotic_tested: string; antibiotic_class: string; sir_result: SirResult; mic_value?: number | null; zone_diameter_mm?: number | null } =>
        e.sir_result === 'S' || e.sir_result === 'I' || e.sir_result === 'R'
    );
    return evaluateClientAstPanel({
      pathogen: watchedPathogen,
      specimen_type: watchedSpecimen,
      esbl_flag: watchedEsbl,
      carbapenemase_flag: watchedCarb,
      breakpoint_standard: watchedBreakpointStd,
      sector: watchedSector,
      panel: valid,
    });
  }, [panelEntries, watchedPathogen, watchedSpecimen, watchedEsbl, watchedCarb, watchedBreakpointStd, watchedSector]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      pushToast({ title: 'Geolocation is not supported in this browser.', tone: 'warning' });
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue('latitude', pos.coords.latitude.toFixed(5));
        setValue('longitude', pos.coords.longitude.toFixed(5));
        setCapturingGps(false);
        pushToast({ title: 'Field GPS coordinates attached', tone: 'success' });
      },
      () => {
        setCapturingGps(false);
        pushToast({ title: 'Unable to read GPS coordinates; county centroid will be used.', tone: 'warning' });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const priorEpisodeRecords = useMemo(() => {
    const hash = (result?.patient_id_hash || watchedPatientHash || '').trim();
    if (!hash) return [];
    return (recentQuery.data?.items ?? []).filter((p) => p.patient_id_hash === hash);
  }, [result, watchedPatientHash, recentQuery.data?.items]);

  const predictMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post<PredictionRecord>(API_ENDPOINTS.predictions.create, payload),
    onSuccess: (created) => {
      setCreatedResult(created);
      setSentToLab(false);
      void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.cases.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
      pushToast({
        title: `Prediction generated (${(created.mdr_probability * 100).toFixed(0)}% MDR probability)`,
        tone: created.mdr_flag ? 'warning' : 'success',
      });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to run MDR prediction.',
        tone: 'error',
      });
    },
  });

  const sendToLabMutation = useMutation({
    mutationFn: (predictionId: string) =>
      apiClient.post<LabQueueItem>(API_ENDPOINTS.predictions.sendToLab(predictionId)),
    onSuccess: () => {
      setSentToLab(true);
      void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.labQueue.all });
      pushToast({ title: 'Isolate queued for laboratory confirmation', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to send isolate to lab queue.',
        tone: 'error',
      });
    },
  });

  const onSubmit = async (values: PredictFormValues) => {
    const validPanel = panelEntries.filter((e) => e.sir_result === 'S' || e.sir_result === 'I' || e.sir_result === 'R');
    const usePanel = submissionMode === 'post_ast' && astInputMode === 'panel' && validPanel.length > 0;
    const primaryPanelRow = usePanel ? validPanel[0] : null;

    const payload: Record<string, unknown> = {
      patient_id_hash: values.patient_id_hash,
      submission_mode: submissionMode,
      county: values.county,
      sub_county: values.sub_county,
      facility_name: values.facility_name,
      facility_type: values.facility_type,
      sector: values.sector as SectorType,
      sub_sector: values.sub_sector,
      specimen_type: values.specimen_type,
      pathogen: values.pathogen,
      test_method: submissionMode === 'empiric' ? 'Pre-Culture Bedside Assessment' : values.test_method,
      antibiotic_tested:
        submissionMode === 'empiric'
          ? 'Empiric (Pending Culture)'
          : primaryPanelRow
            ? primaryPanelRow.antibiotic_tested
            : values.antibiotic_tested,
      antibiotic_class:
        submissionMode === 'empiric'
          ? 'Pre-AST Empiric'
          : primaryPanelRow
            ? primaryPanelRow.antibiotic_class
            : values.antibiotic_class,
      sir_result:
        submissionMode === 'empiric'
          ? 'Pending'
          : primaryPanelRow
            ? primaryPanelRow.sir_result
            : (values.sir_result as SirResult),
      breakpoint_standard: values.breakpoint_standard,
      isolate_eligibility: submissionMode === 'empiric' ? 'empiric' : values.isolate_eligibility,
      collection_date: values.collection_date,
      admission_date: values.admission_date || null,
      zone_diameter_mm:
        submissionMode === 'post_ast' && !usePanel && values.zone_diameter_mm
          ? Number(values.zone_diameter_mm)
          : null,
      mic_value:
        submissionMode === 'post_ast' && !usePanel && values.mic_value
          ? Number(values.mic_value)
          : null,
      ast_panel: usePanel ? validPanel : undefined,
      esbl_flag: values.esbl_flag,
      carbapenemase_flag: values.carbapenemase_flag,
      age_years: values.age_years ? Number(values.age_years) : null,
      sex: values.sex,
      ward_type: values.ward_type,
      infection_origin: values.infection_origin,
      recent_hospitalisation_12m: values.recent_hospitalisation_12m,
      prior_antibiotic_exposure: values.prior_antibiotic_exposure,
      prior_antibiotic_drug: values.prior_antibiotic_drug,
      prior_antibiotic_days: values.prior_antibiotic_days ? Number(values.prior_antibiotic_days) : null,
      prior_otc_exposure: values.prior_otc_exposure || 'unknown',
      prior_abx_source: values.prior_abx_source && values.prior_abx_source !== 'unknown' ? values.prior_abx_source : null,
      animal_species: values.animal_species || null,
      herd_management: values.herd_management || null,
      environmental_matrix: values.environmental_matrix || null,
      latitude: values.latitude ? Number(values.latitude) : null,
      longitude: values.longitude ? Number(values.longitude) : null,
      simulate_fallback: Boolean(values.simulate_fallback),
      idempotency_key: generateIdempotencyKey(),
    };

    if (!navigator.onLine) {
      await enqueueIsolate(payload);
      pushToast({
        title: 'Offline isolate queued',
        description: 'Saved in IndexedDB and will auto-sync when connectivity returns.',
        tone: 'info',
      });
      return;
    }

    await predictMutation.mutateAsync(payload);
  };

  const handleSendToLab = () => {
    if (!result || sendToLabMutation.isPending) return;
    sendToLabMutation.mutate(result.id);
  };

  const handleExportPdf = async () => {
    if (!result) return;
    await exportClinicalPdf({
      title: `MDR Prediction Summary (${result.id})`,
      subtitle: `Patient Hash: ${result.patient_id_hash} · ${result.county} County`,
      fallbackNotice: result.fallback_used
        ? 'RULE-BASED ESTIMATE (FALLBACK): Not generated by the primary ML model.'
        : undefined,
      sections: [
        {
          heading: 'Isolate & Susceptibility Profile',
          lines: [
            `Pathogen: ${result.pathogen} | Specimen: ${result.specimen_type} | Sector: ${result.sector}`,
            `Facility: ${result.facility_name} (${result.sub_county}, ${result.county})`,
            `Antibiotic Tested: ${result.antibiotic_tested} (${result.antibiotic_class}) | S/I/R Result: ${result.sir_result}`,
          ],
        },
        {
          heading: 'Decision-Support Assessment',
          lines: [
            `MDR Probability: ${(result.mdr_probability * 100).toFixed(1)}% (Flag: ${result.mdr_flag ? 'MDR Likely' : 'Non-MDR'}; Confidence: ${result.confidence_tier})`,
            `Source: ${result.fallback_used ? 'Rule-based estimate (fallback)' : 'ML model output'}`,
            `Primary Explanation: ${result.shap_summary}`,
          ],
        },
      ],
      filename: `amr-nexus-prediction-${result.id}.pdf`,
    });
  };

  const isBorderline =
    result !== null && result.mdr_probability >= 0.35 && result.mdr_probability <= 0.65;

  const inputClass =
    'mt-1 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]';

  const ptHist = patientHistoryQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Isolate MDR Risk Prediction
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Bedside pre-culture empiric scoring and post-AST lab verification (<code className="font-mono">patient_id_hash</code> only).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 no-print">
          {/* Clinical Submission Mode Switcher */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-tertiary)] text-xs"
            role="group"
            aria-label="Clinical submission workflow"
          >
            <button
              type="button"
              onClick={() => setSubmissionMode('post_ast')}
              aria-pressed={submissionMode === 'post_ast'}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                submissionMode === 'post_ast'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              Post-AST Lab Bench
            </button>
            <button
              type="button"
              onClick={() => setSubmissionMode('empiric')}
              aria-pressed={submissionMode === 'empiric'}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                submissionMode === 'empiric'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
              Pre-Culture Empiric
            </button>
          </div>

          {result && (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => window.print()}
                leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Print
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleExportPdf()}
                leftIcon={<FileDown className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Download PDF
              </Button>
            </div>
          )}
        </div>
      </div>

      <DisclaimerBanner />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form Column */}
        <Card padding="lg" className="xl:col-span-7 no-print">
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
            {/* Section 1: Isolate & Laboratory Profile */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2">
                <h2 className="font-display text-base font-semibold">
                  1. {submissionMode === 'empiric' ? 'Clinical Specimen & Presumptive Organism' : 'Isolate & Laboratory Profile'}
                </h2>
                {submissionMode === 'post_ast' ? (
                  <div className="inline-flex rounded-[var(--radius-btn)] border border-[var(--border-secondary)] overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setAstInputMode('single')}
                      aria-pressed={astInputMode === 'single'}
                      className={`px-2.5 py-1 cursor-pointer ${
                        astInputMode === 'single'
                          ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                          : 'bg-[var(--bg-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Single Agent
                    </button>
                    <button
                      type="button"
                      onClick={() => setAstInputMode('panel')}
                      aria-pressed={astInputMode === 'panel'}
                      className={`px-2.5 py-1 cursor-pointer ${
                        astInputMode === 'panel'
                          ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                          : 'bg-[var(--bg-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Multi-Drug Panel
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-medium text-[var(--accent-teal-text)]">
                    AST deferred until culture results return
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sector" className="block text-xs font-medium text-[var(--text-secondary)]">
                    One Health Sector *
                  </label>
                  <select id="sector" {...register('sector')} className={inputClass}>
                    <option value="Human">Human</option>
                    <option value="Animal">Animal</option>
                    <option value="Environment">Environment</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="county" className="block text-xs font-medium text-[var(--text-secondary)]">
                    County *
                  </label>
                  <select id="county" {...register('county')} className={inputClass}>
                    {KENYA_COUNTIES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sub_county" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Sub-county *
                  </label>
                  <input id="sub_county" type="text" {...register('sub_county')} className={inputClass} />
                  {errors.sub_county && (
                    <p className="mt-1 text-xs text-[var(--status-critical-text)]">{errors.sub_county.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="facility_name" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Facility / Site Name *
                  </label>
                  <input id="facility_name" type="text" {...register('facility_name')} className={inputClass} />
                  {errors.facility_name && (
                    <p className="mt-1 text-xs text-[var(--status-critical-text)]">{errors.facility_name.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="facility_type" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Facility Type *
                  </label>
                  <select id="facility_type" {...register('facility_type')} className={inputClass}>
                    <option value="National Referral Hospital">National Referral Hospital</option>
                    <option value="County Referral Hospital">County Referral Hospital</option>
                    <option value="Sub-County Hospital">Sub-County Hospital</option>
                    <option value="Veterinary Diagnostic Lab">Veterinary Diagnostic Lab</option>
                    <option value="Environmental Sentinel">Environmental Sentinel</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="collection_date" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Collection Date *
                  </label>
                  <input id="collection_date" type="date" {...register('collection_date')} className={inputClass} />
                </div>

                {watchedSector === 'Human' && (
                  <div>
                    <label htmlFor="admission_date" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Admission Date (derives &le;2d / &gt;2d origin)
                    </label>
                    <input id="admission_date" type="date" {...register('admission_date')} className={inputClass} />
                  </div>
                )}

                {submissionMode === 'post_ast' && (
                  <div>
                    <label htmlFor="isolate_eligibility" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Isolate Eligibility (GLASS) *
                    </label>
                    <select id="isolate_eligibility" {...register('isolate_eligibility')} className={inputClass}>
                      <option value="diagnostic">Diagnostic specimen (CLSI M39 eligible)</option>
                      <option value="screening">Active surveillance / carriage screening</option>
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="pathogen" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {submissionMode === 'empiric' ? 'Suspected / Target Pathogen *' : 'Pathogen *'}
                  </label>
                  <select id="pathogen" {...register('pathogen')} className={inputClass}>
                    <option value="Klebsiella pneumoniae">Klebsiella pneumoniae</option>
                    <option value="Escherichia coli">Escherichia coli</option>
                    <option value="Staphylococcus aureus">Staphylococcus aureus</option>
                    <option value="Acinetobacter baumannii">Acinetobacter baumannii</option>
                    <option value="Pseudomonas aeruginosa">Pseudomonas aeruginosa</option>
                    <option value="Salmonella enterica">Salmonella enterica</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="specimen_type" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Specimen Type *
                  </label>
                  <select id="specimen_type" {...register('specimen_type')} className={inputClass}>
                    <option value="Blood">Blood</option>
                    <option value="Urine">Urine</option>
                    <option value="Wound Swab">Wound Swab</option>
                    <option value="Stool">Stool</option>
                    <option value="Sputum">Sputum</option>
                    <option value="Milk (Mastitis)">Milk (Mastitis)</option>
                    <option value="Wastewater">Wastewater</option>
                  </select>
                </div>

                {/* Single-Agent AST fields */}
                {submissionMode === 'post_ast' && astInputMode === 'single' && (
                  <>
                    <div>
                      <label htmlFor="antibiotic_tested" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Antibiotic Tested *
                      </label>
                      <select id="antibiotic_tested" {...register('antibiotic_tested')} className={inputClass}>
                        <option value="Ceftriaxone">Ceftriaxone</option>
                        <option value="Ciprofloxacin">Ciprofloxacin</option>
                        <option value="Meropenem">Meropenem</option>
                        <option value="Cefoxitin">Cefoxitin</option>
                        <option value="Gentamicin">Gentamicin</option>
                        <option value="Amikacin">Amikacin</option>
                        <option value="Nitrofurantoin">Nitrofurantoin</option>
                        <option value="Ampicillin">Ampicillin</option>
                        <option value="Vancomycin">Vancomycin</option>
                        <option value="Ceftazidime">Ceftazidime</option>
                        <option value="Azithromycin">Azithromycin</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="antibiotic_class" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Antibiotic Class *
                      </label>
                      <select id="antibiotic_class" {...register('antibiotic_class')} className={inputClass}>
                        <option value="3rd Gen Cephalosporin">3rd Gen Cephalosporin</option>
                        <option value="Fluoroquinolone">Fluoroquinolone</option>
                        <option value="Carbapenem">Carbapenem</option>
                        <option value="Penicillin">Penicillin</option>
                        <option value="Glycopeptide">Glycopeptide</option>
                        <option value="2nd Gen Cephalosporin">2nd Gen Cephalosporin</option>
                        <option value="Aminoglycoside">Aminoglycoside</option>
                        <option value="Nitrofuran">Nitrofuran</option>
                        <option value="Macrolide">Macrolide</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="mic_value" className="block text-xs font-medium text-[var(--text-secondary)]">
                        MIC Value (mg/L)
                      </label>
                      <input
                        id="mic_value"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="e.g., 8"
                        {...register('mic_value')}
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div>
                      <label htmlFor="zone_diameter_mm" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Disk Zone Diameter (mm)
                      </label>
                      <input
                        id="zone_diameter_mm"
                        type="number"
                        step="1"
                        min="6"
                        max="60"
                        placeholder="e.g., 14"
                        {...register('zone_diameter_mm')}
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div>
                      <label htmlFor="sir_result" className="block text-xs font-medium text-[var(--text-secondary)]">
                        S / I / R Susceptibility Result *
                      </label>
                      <select id="sir_result" {...register('sir_result')} className={inputClass}>
                        <option value="R">R: Resistant</option>
                        <option value="I">I: Intermediate</option>
                        <option value="S">S: Susceptible</option>
                      </select>
                    </div>
                  </>
                )}

                {submissionMode === 'post_ast' && (
                  <>
                    <div>
                      <label htmlFor="test_method" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Test Method *
                      </label>
                      <select id="test_method" {...register('test_method')} className={inputClass}>
                        <option value="Vitek 2 Automated MIC">Vitek 2 Automated MIC</option>
                        <option value="Kirby-Bauer Disk Diffusion">Kirby-Bauer Disk Diffusion</option>
                        <option value="Broth Microdilution">Broth Microdilution</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="breakpoint_standard" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Breakpoint Standard *
                      </label>
                      <select id="breakpoint_standard" {...register('breakpoint_standard')} className={inputClass}>
                        <option value="CLSI">CLSI M100 36th Ed. (2026)</option>
                        <option value="EUCAST">EUCAST v16.1 (2026)</option>
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="esbl_flag" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {submissionMode === 'empiric' ? 'Prior ESBL Colonization' : 'ESBL Flag'}
                  </label>
                  <select id="esbl_flag" {...register('esbl_flag')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown (explicit)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="carbapenemase_flag" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {submissionMode === 'empiric' ? 'Prior Carbapenemase Colonization' : 'Carbapenemase Flag'}
                  </label>
                  <select id="carbapenemase_flag" {...register('carbapenemase_flag')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown (explicit)</option>
                  </select>
                </div>
              </div>

              {/* Multi-Drug AST Panel Grid */}
              {submissionMode === 'post_ast' && astInputMode === 'panel' && (
                <div className="p-3.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold">Multi-Drug AST Panel Grid (Magiorakos &ge;3-Class Engine)</h3>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Enter S/I/R, MIC, or zone across tested classes for deterministic MDR/XDR/PDR classification.
                      </p>
                    </div>
                    <Button type="button" variant="secondary" size="sm" onClick={loadPanelPreset}>
                      Load {watchedPathogen.split(' ')[0]} Preset
                    </Button>
                  </div>

                  <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-2.5 py-2 font-medium">Agent (Class)</th>
                          <th className="px-2.5 py-2 font-medium">MIC (mg/L)</th>
                          <th className="px-2.5 py-2 font-medium">Zone (mm)</th>
                          <th className="px-2.5 py-2 font-medium">S / I / R</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        {panelEntries.map((row, idx) => (
                          <tr key={`${row.antibiotic_tested}-${idx}`}>
                            <td className="px-2.5 py-2">
                              <p className="font-medium">{row.antibiotic_tested}</p>
                              <p className="text-[10px] text-[var(--text-muted)]">{row.antibiotic_class}</p>
                            </td>
                            <td className="px-2.5 py-2">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                aria-label={`${row.antibiotic_tested} MIC`}
                                value={row.mic_value ?? ''}
                                onChange={(e) => {
                                  const next = [...panelEntries];
                                  next[idx] = { ...row, mic_value: e.target.value ? Number(e.target.value) : null };
                                  setPanelEntries(next);
                                }}
                                className="w-20 px-2 py-1 text-xs font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded"
                              />
                            </td>
                            <td className="px-2.5 py-2">
                              <input
                                type="number"
                                step="1"
                                min="6"
                                max="60"
                                aria-label={`${row.antibiotic_tested} Zone`}
                                value={row.zone_diameter_mm ?? ''}
                                onChange={(e) => {
                                  const next = [...panelEntries];
                                  next[idx] = { ...row, zone_diameter_mm: e.target.value ? Number(e.target.value) : null };
                                  setPanelEntries(next);
                                }}
                                className="w-20 px-2 py-1 text-xs font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded"
                              />
                            </td>
                            <td className="px-2.5 py-2">
                              <select
                                aria-label={`${row.antibiotic_tested} SIR`}
                                value={row.sir_result}
                                onChange={(e) => {
                                  const next = [...panelEntries];
                                  next[idx] = { ...row, sir_result: e.target.value as SirResult | '' };
                                  setPanelEntries(next);
                                }}
                                className="px-2 py-1 text-xs font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded"
                              >
                                <option value="">Not tested</option>
                                <option value="S">S</option>
                                <option value="I">I</option>
                                <option value="R">R</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      Non-susceptible classes: <strong>{panelPreview.nonSusceptibleClasses}/{panelPreview.testedClasses}</strong>
                    </span>
                    <Badge
                      tone={panelPreview.predictedProfile === 'Susceptible' ? 'success' : panelPreview.predictedProfile === 'Non-MDR Resistant' ? 'warning' : 'critical'}
                      label={`Preview: ${panelPreview.predictedProfile}`}
                    />
                  </div>
                  {panelPreview.flags.map((flag, i) => (
                    <div
                      key={`${flag.code}-${i}`}
                      role="alert"
                      className="flex items-start gap-2 p-2.5 rounded border bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)] text-xs"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{flag.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {watchedSector !== 'Human' && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Non-human sector ({watchedSector}): veterinary/environmental isolates apply{' '}
                    <strong>CLSI VET01 / EUCAST ECOFF</strong> epidemiological cut-offs; human clinical
                    breakpoints do not imply clinical therapy efficacy in animals or water matrices.
                  </span>
                </div>
              )}

              {/* Automated Single-Agent Breakpoint & Expert Rule Validator */}
              {submissionMode === 'post_ast' && astInputMode === 'single' && (
                <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
                      <span className="font-semibold">
                        Breakpoint &amp; Expert Validator ({clsiPreview.breakpoint_standard})
                      </span>
                    </div>
                    {clsiPreview.auto_interpreted_sir && (
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={clsiPreview.auto_interpreted_sir === watchedSir ? 'success' : 'warning'}
                          label={`Auto S/I/R: ${clsiPreview.auto_interpreted_sir}`}
                        />
                        {clsiPreview.auto_interpreted_sir !== watchedSir && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setValue('sir_result', clsiPreview.auto_interpreted_sir!)}
                          >
                            Apply &apos;{clsiPreview.auto_interpreted_sir}&apos;
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {clsiPreview.breakpoint_basis && (
                    <p className="text-[var(--text-muted)] font-mono">{clsiPreview.breakpoint_basis}</p>
                  )}
                  {clsiPreview.exposure_note && (
                    <p className="text-[var(--accent-teal-text)] font-medium">{clsiPreview.exposure_note}</p>
                  )}
                  {clsiPreview.flags.map((flag) => (
                    <div
                      key={flag.code}
                      role="alert"
                      className={`flex items-start gap-2 p-2.5 rounded border ${
                        flag.severity === 'critical'
                          ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]'
                          : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]'
                      }`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{flag.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Section 2: Pseudonymous Host / Patient Context */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
                <h2 className="font-display text-base font-semibold">2. Pseudonymous Patient / Host Context</h2>
                <span className="text-xs text-[var(--text-muted)]">No names or national IDs</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="patient_id_hash" className="block text-xs font-medium text-[var(--text-secondary)]">
                    patient_id_hash *
                  </label>
                  <input
                    id="patient_id_hash"
                    type="text"
                    {...register('patient_id_hash')}
                    className={`${inputClass} font-mono`}
                  />
                  {errors.patient_id_hash && (
                    <p className="mt-1 text-xs text-[var(--status-critical-text)]">
                      {errors.patient_id_hash.message}
                    </p>
                  )}
                </div>

                {watchedSector === 'Human' && (
                  <>
                    <div>
                      <label htmlFor="age_years" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Age (years)
                      </label>
                      <input id="age_years" type="number" min={0} max={120} {...register('age_years')} className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="sex" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Sex
                      </label>
                      <select id="sex" {...register('sex')} className={inputClass}>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="unknown">Unknown</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ward_type" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Ward Type
                      </label>
                      <select id="ward_type" {...register('ward_type')} className={inputClass}>
                        <option value="ICU">ICU</option>
                        <option value="NICU">NICU</option>
                        <option value="Medical">Medical</option>
                        <option value="Surgical">Surgical</option>
                        <option value="Paediatric">Paediatric</option>
                        <option value="OPD">OPD</option>
                      </select>
                    </div>
                  </>
                )}

                {watchedSector === 'Animal' && (
                  <>
                    <div>
                      <label htmlFor="animal_species" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Animal Species
                      </label>
                      <input id="animal_species" type="text" placeholder="e.g., Dairy Cattle, Poultry" {...register('animal_species')} className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="herd_management" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Production System
                      </label>
                      <input id="herd_management" type="text" placeholder="e.g., Intensive Zero-Grazing" {...register('herd_management')} className={inputClass} />
                    </div>
                  </>
                )}

                {watchedSector === 'Environment' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="environmental_matrix" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Environmental Matrix &amp; Discharge Context
                    </label>
                    <input
                      id="environmental_matrix"
                      type="text"
                      placeholder="e.g., Downstream hospital wastewater effluent"
                      {...register('environmental_matrix')}
                      className={inputClass}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="infection_origin" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Infection Origin
                  </label>
                  <select id="infection_origin" {...register('infection_origin')} className={inputClass}>
                    <option value="hospital">Hospital-acquired</option>
                    <option value="community">Community-onset</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="recent_hospitalisation_12m" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Hospitalised in past 12 months
                  </label>
                  <select id="recent_hospitalisation_12m" {...register('recent_hospitalisation_12m')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="prior_antibiotic_exposure" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Prior Antibiotic Exposure (90d)
                  </label>
                  <select id="prior_antibiotic_exposure" {...register('prior_antibiotic_exposure')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>

                {watchedPriorAbx === 'yes' && (
                  <>
                    <div>
                      <label htmlFor="prior_antibiotic_drug" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Prior Drug &amp; Days
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          id="prior_antibiotic_drug"
                          type="text"
                          placeholder="Drug"
                          {...register('prior_antibiotic_drug')}
                          className={inputClass}
                        />
                        <input
                          type="number"
                          placeholder="Days"
                          {...register('prior_antibiotic_days')}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="prior_otc_exposure" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Over-the-Counter / No Prescription?
                      </label>
                      <select id="prior_otc_exposure" {...register('prior_otc_exposure')} className={inputClass}>
                        <option value="unknown">Unknown / not asked</option>
                        <option value="yes">Yes — obtained without prescription</option>
                        <option value="no">No — prescribed course</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="prior_abx_source" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Antibiotic Source (Optional, for PPB/AMS trends)
                      </label>
                      <select id="prior_abx_source" {...register('prior_abx_source')} className={inputClass}>
                        <option value="unknown">Unknown</option>
                        <option value="pharmacy_otc">Retail pharmacy (OTC)</option>
                        <option value="clinic_rx">Outpatient clinic (Rx)</option>
                        <option value="hospital_rx">Hospital / inpatient (Rx)</option>
                        <option value="agrovet">Agrovet (One Health)</option>
                        <option value="leftover_shared">Leftover / shared doses</option>
                      </select>
                    </div>
                  </>
                )}

                {/* Prospective Patient Colonization & Ward Cluster Lookup */}
                {ptHist && (ptHist.patient_found || ptHist.matching_ward_clusters.length > 0) && (
                  <div className="sm:col-span-2 space-y-2">
                    {ptHist.patient_found && (
                      <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            Prior Surveillance History Detected ({ptHist.prior_count} prior {ptHist.prior_count === 1 ? 'isolate' : 'isolates'})
                          </span>
                          {(ptHist.prior_esbl || ptHist.prior_carbapenemase) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                if (ptHist.prior_esbl) setValue('esbl_flag', 'yes');
                                if (ptHist.prior_carbapenemase) setValue('carbapenemase_flag', 'yes');
                                pushToast({ title: 'Applied prior colonization risk flags', tone: 'info' });
                              }}
                            >
                              Apply Prior ESBL/CRE Flags
                            </Button>
                          )}
                        </div>
                        <p>
                          Prior MDR episodes: <strong className="font-mono">{ptHist.prior_mdr_count}</strong> ·
                          Pathogens: <span className="italic">{ptHist.prior_pathogens.join(', ')}</span>
                          {ptHist.last_seen ? ` · Last seen ${ptHist.last_seen}` : ''}
                        </p>
                      </div>
                    )}

                    {ptHist.matching_ward_clusters.length > 0 && (
                      <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs">
                        <p className="font-semibold">
                          Active 14-Day Ward Outbreak Cluster in {watchedFacility} ({watchedWard || 'Target Ward'})
                        </p>
                        {ptHist.matching_ward_clusters.map((cl) => (
                          <p key={cl.cluster_id} className="mt-1">
                            <span className="italic">{cl.pathogen}</span> ({cl.mechanism}) · {cl.patient_count} patients ·{' '}
                            {cl.first_seen} to {cl.last_seen}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="sm:col-span-2 flex flex-wrap items-end gap-3 pt-1">
                  <div className="flex-1 min-w-[140px]">
                    <label htmlFor="latitude" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Field Latitude (optional)
                    </label>
                    <input
                      id="latitude"
                      type="text"
                      placeholder="-1.29210"
                      {...register('latitude')}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div className="flex-1 min-w-[140px]">
                    <label htmlFor="longitude" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Field Longitude (optional)
                    </label>
                    <input
                      id="longitude"
                      type="text"
                      placeholder="36.82190"
                      {...register('longitude')}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={capturingGps}
                    onClick={handleCaptureGps}
                    leftIcon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Capture GPS
                  </Button>
                </div>
              </div>
            </section>

            {piiWarnings.length > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Potential PII detected in free-text fields (Kenya DPA 2019)</p>
                  <p className="mt-0.5">{piiWarnings.join(' · ')}. Remove names, phone numbers, or national IDs before submitting.</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[var(--border-primary)]">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input type="checkbox" {...register('simulate_fallback')} className="accent-[var(--accent-teal)]" />
                <span>Simulate fallback engine response (rule-based estimate)</span>
              </label>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isSubmitting}
                leftIcon={
                  isOnline ? (
                    <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-4 w-4" aria-hidden="true" />
                  )
                }
              >
                {!isOnline
                  ? 'Queue offline for sync'
                  : submissionMode === 'empiric'
                    ? 'Score Pre-Culture Empiric Risk'
                    : 'Run MDR Prediction'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Result + Side Panels Column */}
        <div className="xl:col-span-5 space-y-4">
          {submissionMode === 'empiric' && (
            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent-teal-text)]">
                    Local CLSI M39 Antibiogram Guide
                  </p>
                  <h2 className="font-display text-sm font-semibold">
                    {watchedCounty} · <span className="italic">{watchedPathogen}</span>
                  </h2>
                </div>
                <Link to="/antibiogram" className="text-xs text-[var(--accent-teal-text)] hover:underline">
                  Full Matrix
                </Link>
              </div>
              {localEmpiricOptions.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Insufficient local diagnostic isolates in {watchedCounty} for <span className="italic">{watchedPathogen}</span>; draw paired cultures prior to empiric dosing.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)] text-xs">
                  {localEmpiricOptions.slice(0, 5).map((opt) => (
                    <div key={opt.antibiotic} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-medium">{opt.antibiotic}</span>
                        <span className="ml-2 text-[11px] text-[var(--text-muted)]">WHO {opt.aware}</span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold">
                        {opt.pctSusceptible.toFixed(0)}% S{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          (n={opt.n}{opt.lowNCaution ? ', <30' : ''})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <EmpiricSafetyChecklist
            storageKey={result?.id ? `pred-${result.id}` : `draft-${watchedCounty}-${watchedPathogen}`}
            contextLabel={`${watchedCounty} · ${watchedPathogen}`}
          />

          {result && (
            <>
              {/* Panel A: Deterministic Classification or Pending AST Notice (clean hairline card) */}
              <Card padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent-teal-text)]">
                      {result.submission_mode === 'empiric' || result.sir_result === 'Pending'
                        ? 'Pre-Culture Bedside Episode'
                        : 'Deterministic AST Classification'}
                    </p>
                    <h2 className="mt-0.5 font-display text-base font-semibold">
                      Phenotype: {result.resistance_profile || (result.mdr_flag ? 'MDR (Presumptive)' : 'Non-MDR')}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      tone={
                        result.resistance_profile === 'Pending AST (Empiric Pre-Culture)'
                          ? 'info'
                          : result.resistance_profile && !['Susceptible', 'Non-MDR'].includes(result.resistance_profile)
                            ? 'critical'
                            : 'success'
                      }
                      label={result.resistance_profile || (result.mdr_flag ? 'MDR' : 'Non-MDR')}
                    />
                    {result.isolate_eligibility && (
                      <Badge
                        tone={result.isolate_eligibility === 'diagnostic' ? 'info' : 'neutral'}
                        label={
                          result.isolate_eligibility === 'empiric'
                            ? 'Empiric Pre-AST'
                            : result.isolate_eligibility === 'diagnostic'
                              ? 'Diagnostic'
                              : 'Screening'
                        }
                      />
                    )}
                  </div>
                </div>
                {result.priority_phenotypes && result.priority_phenotypes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[var(--text-muted)]">WHO BPPL 2024:</span>
                    {result.priority_phenotypes.map((pp) => (
                      <Badge
                        key={pp.code}
                        tone={pp.tier === 'Critical' ? 'critical' : 'warning'}
                        label={`${pp.code} (${pp.tier})`}
                      />
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-[var(--text-muted)] font-mono">
                  {result.breakpoint_standard || 'CLSI M100 36th Ed. (2026)'}
                  {result.breakpoint_version ? ` · v${result.breakpoint_version}` : ''}
                  {result.interpreted_at ? ` · ${result.interpreted_at.slice(0, 10)}` : ''}
                </p>
              </Card>

              {/* Panel B: Pre-AST Empiric Risk Score */}
              <Card padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Pre-AST Empiric Risk Score ({result.model_scope === 'empiric_pre_ast' ? 'Leak-Free ML' : 'Decision Support'})
                    </p>
                    <p className="text-xs font-mono text-[var(--text-muted)]">
                      {result.id} · {result.patient_id_hash}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold tabular-nums">
                      Empiric MDR Risk: {((result.empiric_mdr_probability ?? result.mdr_probability) * 100).toFixed(0)}%
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={result.mdr_flag ? 'critical' : 'success'}
                      label={
                        result.mdr_flag
                          ? `MDR Flag (>= ${(result.cost_threshold ?? 0.5).toFixed(2)})`
                          : `Non-MDR (< ${(result.cost_threshold ?? 0.5).toFixed(2)})`
                      }
                    />
                    <SourceBadge source={result.source} fallbackUsed={result.fallback_used} />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs">
                  <div>
                    <p className="text-[var(--text-muted)]">Confidence tier</p>
                    <p className="mt-0.5 font-semibold">{result.confidence_tier}</p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)]">Conformal set ({Math.round((result.conformal_coverage_target ?? 0.9) * 100)}%)</p>
                    <p className="mt-0.5 font-mono tabular-nums font-semibold">
                      {result.conformal_set && result.conformal_set.length > 0
                        ? `{${result.conformal_set.join(', ')}}`
                        : result.mdr_flag
                          ? '{MDR}'
                          : '{Non-MDR}'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)]">IF OOD anomaly</p>
                    <p className="mt-0.5 font-mono tabular-nums font-semibold">
                      {result.anomaly_score.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)]">Syndrome cutoff</p>
                    <p className="mt-0.5 font-mono tabular-nums font-semibold">
                      {(result.cost_threshold ?? 0.5).toFixed(2)}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] truncate" title={result.syndrome_profile || 'Standard Surveillance'}>
                      {result.syndrome_profile || 'Standard Surveillance'}
                    </p>
                  </div>
                </div>

                {(result.anomaly_drivers?.length ?? 0) > 0 && result.anomaly_score >= 0.45 && (
                  <div
                    role="note"
                    className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">Isolation Forest OOD Drivers:</span>{' '}
                    {result.anomaly_drivers?.join(' · ')}
                  </div>
                )}

                {result.ast_flags && result.ast_flags.length > 0 && (
                  <div className="space-y-2">
                    {result.ast_flags.map((flag, idx) => (
                      <div
                        key={`${flag.code}-${idx}`}
                        role="alert"
                        className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
                      >
                        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="font-semibold">{flag.code} · Auto-routed to Lab Queue</p>
                          <p className="mt-0.5">{flag.message}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(isBorderline || result.conformal_abstain) && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {result.conformal_abstain
                        ? 'Uncertainty set {MDR, Non-MDR} (90% marginal coverage): the estimate is too uncertain to call either way, so wait for phenotypic AST before de-escalating.'
                        : 'Borderline probability (0.35–0.65). Recommend culture-directed therapy and confirm with full phenotypic susceptibility testing before changing regimen.'}
                    </span>
                  </div>
                )}

                {result.agent_susceptibilities && result.agent_susceptibilities.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <h3 className="font-display text-sm font-semibold">
                        Personalized WISCA Agent Susceptibility P(S | X)
                      </h3>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {result.facility_calibration_applied ? 'Facility EB calibrated' : 'National prior'} · {result.data_quality_score}% complete
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                      {result.agent_susceptibilities.map((ag) => (
                        <div
                          key={ag.antibiotic}
                          className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{ag.antibiotic}</p>
                            <p className="text-[10px] text-[var(--text-muted)]">WHO {ag.aware_class}</p>
                          </div>
                          <span className="font-mono tabular-nums font-semibold shrink-0">
                            {ag.predicted_pct_s.toFixed(0)}% S
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="font-display text-sm font-semibold">SHAP feature explanation</h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{result.shap_summary}</p>
                  <div className="h-44 w-full mt-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={result.shap_contributions}
                        layout="vertical"
                        margin={{ left: 10, right: 20, top: 4, bottom: 4 }}
                      >
                        <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                        <XAxis type="number" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={135}
                          stroke={palette.axisStroke}
                          tick={{ fill: palette.tickText, fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: palette.tooltipBg,
                            borderColor: palette.tooltipBorder,
                            color: palette.tooltipText,
                            fontSize: 12,
                          }}
                        />
                        <Bar dataKey="value" name="SHAP contribution">
                          {result.shap_contributions.map((entry) => (
                            <Cell
                              key={entry.feature}
                              fill={
                                entry.value >= 0 ? palette.criticalRed : palette.primaryTeal
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-primary)] no-print">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={sentToLab || result.lab_status === 'in_queue' || result.lab_status === 'confirmed'}
                    onClick={handleSendToLab}
                    leftIcon={
                      sentToLab ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    {sentToLab ? 'Sent to Lab Queue' : 'Send to Lab Queue'}
                  </Button>
                  <Link to={`/history?record=${encodeURIComponent(result.id)}`}>
                    <Button variant="secondary" size="sm">
                      Open in History
                    </Button>
                  </Link>
                  <Link to="/root-causes">
                    <Button variant="ghost" size="sm">
                      Explore Root Causes
                    </Button>
                  </Link>
                </div>
              </Card>

              {/* Next Actions & Outbreak Context */}
              <Card padding="md" className="space-y-3">
                <h3 className="font-display text-sm font-semibold">Recommended clinical &amp; surveillance actions</h3>
                <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--text-secondary)]">
                  {result.mdr_flag ? (
                    <>
                      <li>Initiate culture confirmation in Lab Queue and verify infection control precautions.</li>
                      <li>Review empirical regimen against local AWaRe guidance before escalation.</li>
                    </>
                  ) : (
                    <li>Continue routine susceptibility surveillance and record final lab confirmation.</li>
                  )}
                </ul>
                <div className="pt-2 border-t border-[var(--border-primary)] text-xs text-[var(--text-muted)]">
                  Outbreak context: {result.county} County currently shows active{' '}
                  <span className="italic">{result.pathogen}</span> monitoring.
                </div>
              </Card>

              {/* Patient Episode Panel */}
              <Card padding="md" className="space-y-2.5">
                <h3 className="font-display text-sm font-semibold">
                  Patient episode history ({result.patient_id_hash})
                </h3>
                {priorEpisodeRecords.length <= 1 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No prior predictions linked to this pseudonymous patient_id_hash.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                    {priorEpisodeRecords.slice(0, 4).map((item) => (
                      <Link
                        key={item.id}
                        to={`/history?record=${encodeURIComponent(item.id)}`}
                        className="px-3 py-2 flex items-center justify-between text-xs hover:bg-[var(--bg-tertiary)]"
                      >
                        <span>
                          {item.collection_date} · <span className="italic">{item.pathogen}</span> ({item.antibiotic_tested}: {item.sir_result})
                        </span>
                        <span className="font-mono tabular-nums font-medium">
                          {(item.mdr_probability * 100).toFixed(0)}%
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

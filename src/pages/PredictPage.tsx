import React, { useMemo, useState } from 'react';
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
import { AlertTriangle, CheckCircle2, FileDown, FlaskConical, Printer, Send } from 'lucide-react';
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
import { getChartTheme } from '@/src/lib/chartTheme';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { LabQueueItem, PredictionRecord, SectorType, SirResult } from '@/src/types/amr';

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
  antibiotic_tested: z.string().min(1, 'Antibiotic tested is required.'),
  antibiotic_class: z.string().min(1, 'Antibiotic class is required.'),
  sir_result: z.enum(['S', 'I', 'R'], { message: 'S/I/R result is mandatory.' }),
  collection_date: z.string().min(1, 'Collection date is required.'),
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
  animal_species: z.string().optional(),
  herd_management: z.string().optional(),
  environmental_matrix: z.string().optional(),
  simulate_fallback: z.boolean().optional(),
});

type PredictFormValues = z.infer<typeof predictSchema>;

export function PredictPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [createdResult, setCreatedResult] = useState<PredictionRecord | null>(null);
  const [sentToLab, setSentToLab] = useState(false);

  const recentQuery = useQuery({
    queryKey: queryKeys.predictions.list(),
    queryFn: () => apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list),
    staleTime: STALE_TIMES.predictions,
  });

  const result = createdResult ?? recentQuery.data?.items[0] ?? null;

  const {
    register,
    watch,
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
      collection_date: '2026-11-29',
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
      simulate_fallback: false,
    },
  });

  const watchedSector = watch('sector');
  const watchedPriorAbx = watch('prior_antibiotic_exposure');
  const watchedPatientHash = watch('patient_id_hash');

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
    await predictMutation.mutateAsync({
      patient_id_hash: values.patient_id_hash,
      county: values.county,
      sub_county: values.sub_county,
      facility_name: values.facility_name,
      facility_type: values.facility_type,
      sector: values.sector as SectorType,
      sub_sector: values.sub_sector,
      specimen_type: values.specimen_type,
      pathogen: values.pathogen,
      test_method: values.test_method,
      antibiotic_tested: values.antibiotic_tested,
      antibiotic_class: values.antibiotic_class,
      sir_result: values.sir_result as SirResult,
      collection_date: values.collection_date,
      zone_diameter_mm: values.zone_diameter_mm ? Number(values.zone_diameter_mm) : null,
      mic_value: values.mic_value ? Number(values.mic_value) : null,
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
      simulate_fallback: Boolean(values.simulate_fallback),
    });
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
            `Antibiotic Tested: ${result.antibiotic_tested} (${result.antibiotic_class}) — S/I/R Result: ${result.sir_result}`,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Clinical Decision Support</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Isolate MDR Risk Prediction
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Submit pseudonymous isolate data (<code className="font-mono">patient_id_hash</code> only; no names or national IDs).
          </p>
        </div>

        {result && (
          <div className="flex items-center gap-2 no-print">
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

      <DisclaimerBanner />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form Column */}
        <Card padding="lg" className="xl:col-span-7 no-print">
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
            {/* Section 1: Isolate Details */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
                <h2 className="font-display text-base font-semibold">1. Isolate & Laboratory Profile</h2>
                <span className="text-xs text-[var(--text-muted)]">* Required fields</span>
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

                <div>
                  <label htmlFor="pathogen" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Pathogen *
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

                <div>
                  <label htmlFor="antibiotic_tested" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Antibiotic Tested *
                  </label>
                  <select id="antibiotic_tested" {...register('antibiotic_tested')} className={inputClass}>
                    <option value="Ceftriaxone">Ceftriaxone</option>
                    <option value="Ciprofloxacin">Ciprofloxacin</option>
                    <option value="Meropenem">Meropenem</option>
                    <option value="Cefoxitin">Cefoxitin</option>
                    <option value="Amikacin">Amikacin</option>
                    <option value="Nitrofurantoin">Nitrofurantoin</option>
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
                    <option value="2nd Gen Cephalosporin">2nd Gen Cephalosporin</option>
                    <option value="Aminoglycoside">Aminoglycoside</option>
                    <option value="Nitrofuran">Nitrofuran</option>
                    <option value="Macrolide">Macrolide</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sir_result" className="block text-xs font-medium text-[var(--text-secondary)]">
                    S / I / R Susceptibility Result *
                  </label>
                  <select id="sir_result" {...register('sir_result')} className={inputClass}>
                    <option value="R">R — Resistant</option>
                    <option value="I">I — Intermediate</option>
                    <option value="S">S — Susceptible</option>
                  </select>
                  {errors.sir_result && (
                    <p className="mt-1 text-xs text-[var(--status-critical-text)]">{errors.sir_result.message}</p>
                  )}
                </div>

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
                  <label htmlFor="esbl_flag" className="block text-xs font-medium text-[var(--text-secondary)]">
                    ESBL Flag
                  </label>
                  <select id="esbl_flag" {...register('esbl_flag')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown (explicit)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="carbapenemase_flag" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Carbapenemase Flag
                  </label>
                  <select id="carbapenemase_flag" {...register('carbapenemase_flag')} className={inputClass}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                    <option value="unknown">Unknown (explicit)</option>
                  </select>
                </div>
              </div>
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
                      Environmental Matrix & Discharge Context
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
                  <div>
                    <label htmlFor="prior_antibiotic_drug" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Prior Drug & Days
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
                )}
              </div>
            </section>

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
                leftIcon={<FlaskConical className="h-4 w-4" aria-hidden="true" />}
              >
                Run MDR prediction
              </Button>
            </div>
          </form>
        </Card>

        {/* Result + Side Panels Column */}
        <div className="xl:col-span-5 space-y-4">
          {result && (
            <>
              <Card padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-[var(--text-muted)]">
                      {result.id} · {result.patient_id_hash}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold">
                      MDR Probability: {(result.mdr_probability * 100).toFixed(0)}%
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={result.mdr_flag ? 'critical' : 'success'}
                      label={result.mdr_flag ? 'MDR Flag (>= 0.50)' : 'Non-MDR (< 0.50)'}
                    />
                    <SourceBadge source={result.source} fallbackUsed={result.fallback_used} />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs">
                  <div>
                    <p className="text-[var(--text-muted)]">Confidence tier</p>
                    <p className="mt-0.5 font-semibold">{result.confidence_tier}</p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)]">Anomaly score</p>
                    <p className="mt-0.5 font-mono tabular-nums font-semibold">
                      {result.anomaly_score.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)]">Data quality</p>
                    <p className="mt-0.5 font-mono tabular-nums font-semibold">
                      {result.data_quality_score}%
                    </p>
                  </div>
                </div>

                {isBorderline && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Borderline probability (0.35–0.65). Recommend culture-directed therapy and
                      confirm with full phenotypic susceptibility testing before changing regimen.
                    </span>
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
                <h3 className="font-display text-sm font-semibold">Recommended clinical & surveillance actions</h3>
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

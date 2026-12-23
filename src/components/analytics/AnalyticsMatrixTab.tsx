import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Columns3, Download, Search } from 'lucide-react';
import {
  Button,
  Card,
  ConfidenceInterval,
  EmptyState,
} from '@/src/design-system/primitives';
import type { CountyMetric, HotspotClass, PathogenProfile } from '@/src/types/amr';

type SortKey =
  | 'county'
  | 'isolates_n'
  | 'mdr_rate'
  | 'eb_shrunk_rate'
  | 'exceedance_prob'
  | 'fdr_q_value'
  | 'cultures_per_1000_admissions'
  | 'completeness_rate';

interface AnalyticsMatrixTabProps {
  counties: CountyMetric[];
  pathogens: PathogenProfile[];
  activePathogen: string;
  onSelectPathogen: (pathogenName: string) => void;
  onScopeCounty?: (countyName: string) => void;
  onInspectCounty: (county: CountyMetric) => void;
  canScopeCounty: boolean;
  onExportCountyMatrixCsv: (rows: CountyMetric[]) => void;
}

const HEATMAP_ANTIBIOTICS = [
  'Ceftriaxone',
  'Ceftazidime',
  'Ciprofloxacin',
  'Gentamicin',
  'Amikacin',
  'Meropenem',
  'Piperacillin-Tazobactam',
  'Nitrofurantoin',
  'Vancomycin',
];

function resistanceCellTone(pctR: number, lowN: boolean): string {
  if (lowN) {
    return 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]';
  }
  if (pctR >= 55) {
    return 'bg-[#f8e4df] text-[#8f2d1b] dark:bg-[#3f1e18] dark:text-[#f2a898]';
  }
  if (pctR >= 25) {
    return 'bg-[#faf0df] text-[#824912] dark:bg-[#382716] dark:text-[#ecc083]';
  }
  return 'bg-[#edf3e7] text-[#3a522d] dark:bg-[#22301c] dark:text-[#b6d1a6]';
}

export function AnalyticsMatrixTab({
  counties,
  pathogens,
  activePathogen,
  onSelectPathogen,
  onScopeCounty,
  onInspectCounty,
  canScopeCounty,
  onExportCountyMatrixCsv,
}: AnalyticsMatrixTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [hotspotFilter, setHotspotFilter] = useState<'all' | HotspotClass>('all');
  const [showStatsColumns, setShowStatsColumns] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('mdr_rate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'county' || key === 'fdr_q_value' ? 'asc' : 'desc');
    }
  };

  const filteredAndSortedCounties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = counties.filter((c) => {
      if (hotspotFilter !== 'all' && c.hotspot_class !== hotspotFilter) return false;
      if (!q) return true;
      const inCounty = c.county.toLowerCase().includes(q);
      const inSub = (c.sub_counties ?? []).some((sc) => sc.sub_county.toLowerCase().includes(q));
      return inCounty || inSub;
    });

    return [...rows].sort((a, b) => {
      let va: number | string = 0;
      let vb: number | string = 0;
      switch (sortKey) {
        case 'county':
          va = a.county;
          vb = b.county;
          return sortDir === 'asc'
            ? String(va).localeCompare(String(vb))
            : String(vb).localeCompare(String(va));
        case 'isolates_n':
          va = a.isolates_n ?? 0;
          vb = b.isolates_n ?? 0;
          break;
        case 'mdr_rate':
          va = a.mdr_rate ?? 0;
          vb = b.mdr_rate ?? 0;
          break;
        case 'eb_shrunk_rate':
          va = a.eb_shrunk_rate ?? a.mdr_rate ?? 0;
          vb = b.eb_shrunk_rate ?? b.mdr_rate ?? 0;
          break;
        case 'exceedance_prob':
          va = a.exceedance_prob ?? 0;
          vb = b.exceedance_prob ?? 0;
          break;
        case 'fdr_q_value':
          va = a.fdr_q_value ?? 1;
          vb = b.fdr_q_value ?? 1;
          break;
        case 'cultures_per_1000_admissions':
          va = a.cultures_per_1000_admissions ?? 0;
          vb = b.cultures_per_1000_admissions ?? 0;
          break;
        case 'completeness_rate':
          va = a.completeness_rate ?? 0;
          vb = b.completeness_rate ?? 0;
          break;
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
  }, [counties, hotspotFilter, searchQuery, sortDir, sortKey]);

  const SortIndicator = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="inline h-3 w-3 ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="inline h-3 w-3 ml-1" aria-hidden="true" />
    );
  };

  return (
    <div className="space-y-5">
      {/* County Epidemiological League Table */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              County League Table
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Ranked MDR burden with Empirical-Bayes shrinkage and hotspot tiers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStatsColumns((prev) => !prev)}
              aria-pressed={showStatsColumns}
              className={`min-h-[34px] px-3 py-1.5 text-xs rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                showStatsColumns
                  ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                  : 'border-[var(--border-secondary)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showStatsColumns ? 'Hide stats' : 'Show stats'}</span>
            </button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => onExportCountyMatrixCsv(filteredAndSortedCounties)}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Export CSV
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search county or sub-county..."
              aria-label="Search county or sub-county"
              className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-tertiary)] rounded-full"
            role="group"
            aria-label="Filter by hotspot classification"
          >
            {(['all', 'Persistent', 'Emerging', 'Episodic', 'Baseline'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setHotspotFilter(tier)}
                aria-pressed={hotspotFilter === tier}
                className={`px-3 py-1 text-xs rounded-full whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  hotspotFilter === tier
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tier === 'all' ? 'All tiers' : tier}
              </button>
            ))}
          </div>
        </div>

        {filteredAndSortedCounties.length === 0 ? (
          <EmptyState
            title="No counties match this filter"
            description="Adjust the county search query, hotspot tier filter, or global cohort controls above."
          />
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                  <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('county')} className="cursor-pointer hover:text-[var(--text-primary)]">
                      County <SortIndicator column="county" />
                    </button>
                  </th>
                  <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('isolates_n')} className="cursor-pointer hover:text-[var(--text-primary)]">
                      Isolates <SortIndicator column="isolates_n" />
                    </button>
                  </th>
                  <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('mdr_rate')} className="cursor-pointer hover:text-[var(--text-primary)]">
                      MDR % (95% CI) <SortIndicator column="mdr_rate" />
                    </button>
                  </th>
                  <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('eb_shrunk_rate')} className="cursor-pointer hover:text-[var(--text-primary)]">
                      EB-Shrunk % <SortIndicator column="eb_shrunk_rate" />
                    </button>
                  </th>
                  {showStatsColumns && (
                    <>
                      <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                        <button type="button" onClick={() => toggleSort('exceedance_prob')} className="cursor-pointer hover:text-[var(--text-primary)]">
                          Exceedance P <SortIndicator column="exceedance_prob" />
                        </button>
                      </th>
                      <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                        <button type="button" onClick={() => toggleSort('fdr_q_value')} className="cursor-pointer hover:text-[var(--text-primary)]">
                          FDR q <SortIndicator column="fdr_q_value" />
                        </button>
                      </th>
                      <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                        <button type="button" onClick={() => toggleSort('cultures_per_1000_admissions')} className="cursor-pointer hover:text-[var(--text-primary)]">
                          Cultures / 1k <SortIndicator column="cultures_per_1000_admissions" />
                        </button>
                      </th>
                    </>
                  )}
                  <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">Tier &amp; Readiness</th>
                  <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {filteredAndSortedCounties.map((c) => {
                  const isBlindSpot = c.readiness_status === 'stockout' || c.diagnostic_blind_spot;
                  const isLowStock = c.readiness_status === 'low_stock';
                  return (
                    <tr key={c.county} className="hover:bg-[var(--bg-tertiary)]/70 transition-colors">
                      <td className="px-2.5 py-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                        {c.county}
                        {c.low_n_caution && (
                          <span className="ml-1.5 text-[11px] font-normal text-[var(--status-warning-text)]">
                            · n&lt;30
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {(c.isolates_n ?? 0).toLocaleString()}
                      </td>
                      <td className="px-2.5 py-3 text-right whitespace-nowrap">
                        {c.small_cell_suppressed ? (
                          <span className="text-[var(--text-muted)]">Suppressed (n&lt;5)</span>
                        ) : (
                          <ConfidenceInterval
                            rate={c.mdr_rate ?? 0}
                            low={c.ci_low ?? 0}
                            high={c.ci_high ?? 0}
                            n={c.isolates_n ?? 0}
                          />
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        {(c.eb_shrunk_rate ?? c.mdr_rate ?? 0).toFixed(1)}%
                      </td>
                      {showStatsColumns && (
                        <>
                          <td className="px-2.5 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                            {((c.exceedance_prob ?? 0) * 100).toFixed(0)}%
                          </td>
                          <td className="px-2.5 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                            {(c.fdr_q_value ?? 1).toFixed(3)}
                          </td>
                          <td className="px-2.5 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                            {(c.cultures_per_1000_admissions ?? 0).toFixed(1)}
                          </td>
                        </>
                      )}
                      <td className="px-2.5 py-3 whitespace-nowrap text-[var(--text-secondary)]">
                        <span
                          className={
                            c.hotspot_class === 'Persistent'
                              ? 'font-medium text-[var(--status-critical-text)]'
                              : c.hotspot_class === 'Emerging'
                                ? 'font-medium text-[var(--status-warning-text)]'
                                : ''
                          }
                        >
                          {c.hotspot_class}
                        </span>
                        {isBlindSpot && (
                          <span className="text-[var(--status-critical-text)]"> · Stockout</span>
                        )}
                        {!isBlindSpot && isLowStock && (
                          <span className="text-[var(--status-warning-text)]"> · Low stock</span>
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => onInspectCounty(c)}
                          className="text-xs font-medium text-[var(--accent-teal-text)] hover:underline cursor-pointer"
                        >
                          Inspect
                        </button>
                        {canScopeCounty && onScopeCounty && (
                          <button
                            type="button"
                            onClick={() => onScopeCounty(c.county)}
                            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                          >
                            Scope
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Pathogen x Antibiotic Cross-Tabulation Resistance Heatmap */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Pathogen × Antibiotic Matrix
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Percentage resistant (%R) with tested denominator (n). Click any pathogen row to filter the workbench.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#edf3e7] dark:bg-[#22301c] border border-[var(--border-primary)]" />
              &lt;25%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#faf0df] dark:bg-[#382716] border border-[var(--border-primary)]" />
              25–54%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#f8e4df] dark:bg-[#3f1e18] border border-[var(--border-primary)]" />
              ≥55%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[var(--bg-tertiary)] border border-[var(--border-primary)]" />
              n&lt;30
            </span>
            {activePathogen && (
              <Button variant="ghost" size="sm" onClick={() => onSelectPathogen('')}>
                Clear ({activePathogen})
              </Button>
            )}
          </div>
        </div>

        {pathogens.length === 0 ? (
          <EmptyState
            title="No pathogen antibiogram data"
            description="Submit or import laboratory isolates to populate the pathogen × antimicrobial matrix."
          />
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                  <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">Pathogen (WHO BPPL)</th>
                  <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">MDR %</th>
                  {HEATMAP_ANTIBIOTICS.map((abx) => (
                    <th key={abx} className="text-center font-medium px-2 py-2.5 whitespace-nowrap">
                      {abx.replace('Piperacillin-Tazobactam', 'Pip-Tazo')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {pathogens.map((p) => {
                  const isActive = activePathogen.toLowerCase() === p.name.toLowerCase();
                  return (
                    <tr
                      key={p.code}
                      className={`transition-colors ${
                        isActive ? 'bg-[var(--accent-teal-surface)]' : 'hover:bg-[var(--bg-tertiary)]/50'
                      }`}
                    >
                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectPathogen(isActive ? '' : p.name)}
                          className="text-left cursor-pointer hover:underline"
                        >
                          <span className="font-medium italic text-[var(--text-primary)]">{p.name}</span>
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            {p.who_priority} · n={(p.isolates_n ?? 0).toLocaleString()}
                          </span>
                        </button>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap text-[var(--text-primary)]">
                        {(p.mdr_rate ?? 0).toFixed(1)}%
                      </td>
                      {HEATMAP_ANTIBIOTICS.map((abx) => {
                        const cell = (p.antibiogram ?? []).find(
                          (item) => item.antibiotic.toLowerCase() === abx.toLowerCase()
                        );
                        if (!cell || cell.total_n === 0) {
                          return (
                            <td key={abx} className="px-2 py-2 text-center font-mono tabular-nums text-[var(--text-muted)]">
                              N/A
                            </td>
                          );
                        }
                        const pctR = cell.pct_r ?? Math.round((cell.resistant_n / cell.total_n) * 1000) / 10;
                        const lowN = cell.total_n < 30;
                        return (
                          <td
                            key={abx}
                            title={`${p.name} · ${abx}: ${pctR.toFixed(1)}% R (${cell.resistant_n}/${cell.total_n})`}
                            className={`px-2 py-2 text-center font-mono tabular-nums whitespace-nowrap border-l border-[var(--bg-secondary)] ${resistanceCellTone(
                              pctR,
                              lowN
                            )}`}
                          >
                            <span className="font-semibold">{pctR.toFixed(0)}%</span>
                            <span className="block text-[10px] opacity-80">n={cell.total_n}</span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

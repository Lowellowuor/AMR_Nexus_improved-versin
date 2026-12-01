import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Pause, Play } from 'lucide-react';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Button } from '@/src/design-system/primitives';
import { MONTHS_SERIES } from '@/src/constants/kenya';
import type { CountyMetric, SamplingSite } from '@/src/types/amr';

export interface KenyaSurveillanceMapProps {
  counties: CountyMetric[];
  selectedCounty?: string | null;
  onSelectCounty: (county: CountyMetric) => void;
  samplingSites?: SamplingSite[];
  showTimeSlider?: boolean;
  heightClass?: string;
}

function colorForRate(rate: number): string {
  if (rate >= 48) return '#dc2626';
  if (rate >= 40) return '#d97706';
  return '#0d9488';
}

export function KenyaSurveillanceMap({
  counties,
  selectedCounty,
  onSelectCounty,
  samplingSites,
  showTimeSlider = true,
  heightClass = 'h-[380px]',
}: KenyaSurveillanceMapProps) {
  const { reducedMotion } = useTheme();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [monthIndex, setMonthIndex] = useState<number>(MONTHS_SERIES.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);

  const activeMonth = MONTHS_SERIES[monthIndex] ?? MONTHS_SERIES[MONTHS_SERIES.length - 1];

  useEffect(() => {
    if (!isPlaying || reducedMotion) return;
    const timer = window.setInterval(() => {
      setMonthIndex((prev) => (prev + 1) % MONTHS_SERIES.length);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [isPlaying, reducedMotion]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [0.2, 37.6],
      zoom: 6,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  const displayCounties = useMemo(() => {
    return (counties ?? []).map((c) => {
      const monthPoint = (c.monthly_rates ?? []).find((m) => m.month === activeMonth);
      const rate = showTimeSlider && monthPoint ? (monthPoint.county_rate ?? 0) : (c.mdr_rate ?? 0);
      return { countyMetric: c, rate };
    });
  }, [counties, activeMonth, showTimeSlider]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const { countyMetric, rate } of displayCounties) {
      const isSelected = selectedCounty === countyMetric.county;
      const radius = Math.max(9, Math.min(24, Math.sqrt(countyMetric.isolates_n ?? 0) * 1.1));
      const color = colorForRate(rate);

      const marker = L.circleMarker([countyMetric.latitude, countyMetric.longitude], {
        radius,
        color: isSelected ? '#ffffff' : color,
        weight: isSelected ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.72,
      });

      marker.bindTooltip(
        `<div style="font-family: sans-serif; font-size: 12px;">
          <strong>${countyMetric.county}</strong><br/>
          MDR: <strong>${rate.toFixed(1)}%</strong> (n=${countyMetric.isolates_n ?? 0})<br/>
          Hotspot: ${countyMetric.hotspot_class ?? 'Baseline'}
        </div>`,
        { direction: 'top' }
      );

      marker.on('click', () => {
        onSelectCounty(countyMetric);
      });

      marker.addTo(group);
    }

    if (samplingSites && samplingSites.length > 0) {
      for (const site of samplingSites) {
        const siteMarker = L.circleMarker([site.latitude, site.longitude], {
          radius: 5,
          color: '#0f172a',
          weight: 1.5,
          fillColor:
            site.sector === 'Human'
              ? '#38bdf8'
              : site.sector === 'Animal'
                ? '#f59e0b'
                : '#10b981',
          fillOpacity: 0.95,
        });
        siteMarker.bindTooltip(`${site.name} (${site.sector} · ${site.site_type})`);
        siteMarker.addTo(group);
      }
    }
  }, [displayCounties, selectedCounty, onSelectCounty, samplingSites]);

  return (
    <div className="space-y-3">
      {showTimeSlider && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-btn)] bg-[var(--bg-tertiary)] border border-[var(--border-primary)]">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={reducedMotion}
              onClick={() => setIsPlaying((p) => !p)}
              leftIcon={
                isPlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )
              }
            >
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
            <span className="text-xs font-mono tabular-nums text-[var(--text-primary)]">
              Period: {activeMonth}
            </span>
            {reducedMotion && (
              <span className="text-[11px] text-[var(--text-muted)]">
                (Auto-play disabled for reduced motion)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-xs">
            <label htmlFor="map-month-slider" className="sr-only">
              Select surveillance month
            </label>
            <input
              id="map-month-slider"
              type="range"
              min={0}
              max={MONTHS_SERIES.length - 1}
              value={monthIndex}
              onChange={(e) => {
                setIsPlaying(false);
                setMonthIndex(Number(e.target.value));
              }}
              className="w-full accent-[var(--accent-teal)] cursor-pointer"
            />
          </div>
        </div>
      )}

      <div
        ref={mapContainerRef}
        className={`w-full ${heightClass} rounded-[var(--radius-card)] border border-[var(--border-primary)] overflow-hidden z-10`}
        aria-label="Kenya antimicrobial resistance county surveillance map"
      />

      {/* Keyboard-accessible county quick-select list */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select county on map">
        {displayCounties.map(({ countyMetric, rate }) => {
          const isSelected = selectedCounty === countyMetric.county;
          return (
            <button
              key={countyMetric.county}
              type="button"
              onClick={() => onSelectCounty(countyMetric)}
              aria-pressed={isSelected}
              className={`px-2.5 py-1 text-xs rounded-[var(--radius-btn)] border tabular-nums transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-medium'
                  : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)]'
              }`}
            >
              {countyMetric.county} ({rate.toFixed(0)}%, n={countyMetric.isolates_n})
            </button>
          );
        })}
      </div>
    </div>
  );
}

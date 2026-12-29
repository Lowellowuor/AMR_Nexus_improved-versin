import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, Map as MapIcon, Pause, Play, RotateCcw } from 'lucide-react';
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

type MetricKey = 'mdr_rate' | 'isolates_n' | 'eb_shrunk_rate' | 'delta_pp';
type DisplayMode = 'hybrid' | 'choropleth' | 'bubbles';
type BasemapMode = 'clean_nlm' | 'offline_grid' | 'street_osm';

interface CountyGeoFeatureProps {
  name: string;
  iso?: string;
}

type CountyGeoCollection = GeoJSON.FeatureCollection<GeoJSON.Geometry, CountyGeoFeatureProps>;

const KENYA_CENTER: L.LatLngExpression = [0.25, 37.85];
const KENYA_BOUNDS: L.LatLngBoundsExpression = [
  [-5.1, 33.4],
  [5.7, 42.3],
];

const METRIC_OPTIONS: Array<{ id: MetricKey; label: string; shortLabel: string }> = [
  { id: 'mdr_rate', label: 'MDR Rate (%)', shortLabel: 'MDR %' },
  { id: 'isolates_n', label: 'Isolate Volume (n)', shortLabel: 'Isolates' },
  { id: 'eb_shrunk_rate', label: 'EB Shrunk (%)', shortLabel: 'EB %' },
  { id: 'delta_pp', label: 'Delta vs National (pp)', shortLabel: 'Delta pp' },
];

const CLASS_COLORS: Record<string, string> = {
  'Third-gen Cephalosporins': '#d97706',
  Cephalosporins: '#d97706',
  Carbapenems: '#dc2626',
  Fluoroquinolones: '#2563eb',
  Aminoglycosides: '#0d9488',
  Penicillins: '#7c3aed',
  Macrolides: '#db2777',
  Tetracyclines: '#ca8a04',
  Sulfonamides: '#0891b2',
  Glycopeptides: '#4f46e5',
  Polymyxins: '#be123c',
};

const CLASS_FALLBACK_PALETTE = [
  '#0d9488',
  '#2563eb',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
];

let cachedGeoJsonPromise: Promise<CountyGeoCollection> | null = null;

function loadKenyaGeoJson(): Promise<CountyGeoCollection> {
  if (!cachedGeoJsonPromise) {
    cachedGeoJsonPromise = fetch('/assets/kenya_counties.geojson').then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to load Kenya county boundaries (HTTP ${res.status})`);
      }
      return res.json() as Promise<CountyGeoCollection>;
    });
  }
  return cachedGeoJsonPromise;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeCountyName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function lerpHex(hexA: string, hexB: string, tRaw: number): string {
  const t = Math.max(0, Math.min(1, tRaw));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const rr = Math.round(ar + (br - ar) * t);
  const rg = Math.round(ag + (bg - ag) * t);
  const rb = Math.round(ab + (bb - ab) * t);
  return `#${((1 << 24) | (rr << 16) | (rg << 8) | rb).toString(16).slice(1)}`;
}

function sampleStops(stops: Array<{ at: number; hex: string }>, value: number): string {
  if (value <= stops[0].at) return stops[0].hex;
  for (let i = 1; i < stops.length; i += 1) {
    if (value <= stops[i].at) {
      const prev = stops[i - 1];
      const curr = stops[i];
      const span = curr.at - prev.at || 1;
      return lerpHex(prev.hex, curr.hex, (value - prev.at) / span);
    }
  }
  return stops[stops.length - 1].hex;
}

function getMetricColor(
  metricKey: MetricKey,
  value: number,
  maxIsolates: number,
  isDark: boolean
): string {
  if (metricKey === 'isolates_n') {
    const ratio = maxIsolates > 0 ? Math.min(1, value / maxIsolates) : 0;
    return sampleStops(
      isDark
        ? [
            { at: 0, hex: '#1e3a5f' },
            { at: 0.35, hex: '#1d4ed8' },
            { at: 0.7, hex: '#38bdf8' },
            { at: 1, hex: '#bae6fd' },
          ]
        : [
            { at: 0, hex: '#dbeafe' },
            { at: 0.35, hex: '#60a5fa' },
            { at: 0.7, hex: '#1d4ed8' },
            { at: 1, hex: '#1e3a8a' },
          ],
      ratio
    );
  }

  if (metricKey === 'delta_pp') {
    const clamped = Math.max(-15, Math.min(15, value));
    const norm = (clamped + 15) / 30;
    return sampleStops(
      isDark
        ? [
            { at: 0, hex: '#38bdf8' },
            { at: 0.5, hex: '#475569' },
            { at: 1, hex: '#f87171' },
          ]
        : [
            { at: 0, hex: '#1d4ed8' },
            { at: 0.5, hex: '#e2e8f0' },
            { at: 1, hex: '#b91c1c' },
          ],
      norm
    );
  }

  // Sequential clinical rate ramp (MDR % and Empirical Bayes shrunk %)
  return sampleStops(
    isDark
      ? [
          { at: 20, hex: '#0f766e' },
          { at: 38, hex: '#14b8a6' },
          { at: 46, hex: '#f59e0b' },
          { at: 58, hex: '#ef4444' },
        ]
      : [
          { at: 20, hex: '#ccfbf1' },
          { at: 38, hex: '#0d9488' },
          { at: 46, hex: '#d97706' },
          { at: 58, hex: '#b91c1c' },
        ],
    value
  );
}

function getLegendSpec(metricKey: MetricKey, maxIsolates: number, isDark: boolean): {
  gradient: string;
  ticks: [string, string, string];
} {
  if (metricKey === 'isolates_n') {
    return {
      gradient: isDark
        ? 'linear-gradient(to right, #1e3a5f, #1d4ed8, #38bdf8, #bae6fd)'
        : 'linear-gradient(to right, #dbeafe, #60a5fa, #1d4ed8, #1e3a8a)',
      ticks: ['0', `${Math.round(maxIsolates / 2)}`, `${maxIsolates}`],
    };
  }
  if (metricKey === 'delta_pp') {
    return {
      gradient: isDark
        ? 'linear-gradient(to right, #38bdf8, #475569, #f87171)'
        : 'linear-gradient(to right, #1d4ed8, #e2e8f0, #b91c1c)',
      ticks: ['-15 pp', '0 pp', '+15 pp'],
    };
  }
  return {
    gradient: isDark
      ? 'linear-gradient(to right, #0f766e, #14b8a6, #f59e0b, #ef4444)'
      : 'linear-gradient(to right, #ccfbf1, #0d9488, #d97706, #b91c1c)',
    ticks: ['<= 20%', '40%', '>= 58%'],
  };
}

function formatMetricValue(metricKey: MetricKey, value: number): string {
  if (metricKey === 'isolates_n') return `${Math.round(value)}`;
  if (metricKey === 'delta_pp') return `${value >= 0 ? '+' : ''}${value.toFixed(1)} pp`;
  return `${value.toFixed(1)}%`;
}

function formatCompactMarkerValue(metricKey: MetricKey, value: number): string {
  if (metricKey === 'isolates_n') return `${Math.round(value)}`;
  if (metricKey === 'delta_pp') return `${value >= 0 ? '+' : ''}${Math.round(value)}`;
  return `${Math.round(value)}%`;
}

function classColor(className: string, idx: number): string {
  return CLASS_COLORS[className] ?? CLASS_FALLBACK_PALETTE[idx % CLASS_FALLBACK_PALETTE.length];
}

export function KenyaSurveillanceMap({
  counties,
  selectedCounty,
  onSelectCounty,
  samplingSites,
  showTimeSlider = true,
  heightClass = 'h-[430px]',
}: KenyaSurveillanceMapProps) {
  const { theme, reducedMotion } = useTheme();
  const isDark = theme === 'dark';

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);
  const markerLayerRef = useRef<L.FeatureGroup | null>(null);

  const [geoData, setGeoData] = useState<CountyGeoCollection | null>(null);
  const [monthIndex, setMonthIndex] = useState<number>(MONTHS_SERIES.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [metricKey, setMetricKey] = useState<MetricKey>('mdr_rate');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('hybrid');
  const [basemap, setBasemap] = useState<BasemapMode>('clean_nlm');

  const activeMonth = MONTHS_SERIES[monthIndex] ?? MONTHS_SERIES[MONTHS_SERIES.length - 1];

  // Load bundled CC-BY-4.0 47-county Kenya boundaries once
  useEffect(() => {
    let cancelled = false;
    loadKenyaGeoJson()
      .then((fc) => {
        if (!cancelled) setGeoData(fc);
      })
      .catch(() => {
        // Degrade gracefully to bubble-only mode if GeoJSON cannot be fetched
        if (!cancelled) setGeoData(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || reducedMotion) return;
    const timer = window.setInterval(() => {
      setMonthIndex((prev) => (prev + 1) % MONTHS_SERIES.length);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [isPlaying, reducedMotion]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: KENYA_CENTER,
      zoom: 6,
      minZoom: 5,
      maxZoom: 14,
      maxBounds: KENYA_BOUNDS,
      maxBoundsViscosity: 0.65,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    const markers = L.featureGroup().addTo(map);
    mapInstanceRef.current = map;
    markerLayerRef.current = markers;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      geoLayerRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  // Sync basemap tiles cleanly with selected basemap and light/dark theme
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    if (basemap === 'offline_grid') {
      return;
    }

    const url =
      basemap === 'street_osm'
        ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        : isDark
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    const attribution =
      basemap === 'street_osm'
        ? '&copy; OpenStreetMap contributors'
        : '&copy; OpenStreetMap &copy; CARTO';

    const layer = L.tileLayer(url, {
      attribution,
      maxZoom: 18,
      subdomains: basemap === 'street_osm' ? 'abc' : 'abcd',
    }).addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;
  }, [basemap, isDark]);

  // Compute display rows and active metric per county
  const displayCounties = useMemo(() => {
    return (counties ?? []).map((c) => {
      const monthPoint = (c.monthly_rates ?? []).find((m) => m.month === activeMonth);
      const monthRate =
        showTimeSlider && monthPoint ? (monthPoint.county_rate ?? 0) : (c.mdr_rate ?? 0);
      const nationalRate =
        showTimeSlider && monthPoint && typeof monthPoint.national_rate === 'number'
          ? monthPoint.national_rate
          : null;
      const ebRate = typeof c.eb_shrunk_rate === 'number' ? c.eb_shrunk_rate : monthRate;
      const deltaPp =
        nationalRate !== null ? monthRate - nationalRate : (c.delta_vs_national_pp ?? 0);
      const isolatesN =
        showTimeSlider && monthPoint && typeof monthPoint.n === 'number' && monthPoint.n > 0
          ? monthPoint.n
          : (c.isolates_n ?? 0);

      let metricValue = monthRate;
      if (metricKey === 'isolates_n') metricValue = isolatesN;
      else if (metricKey === 'eb_shrunk_rate') metricValue = ebRate;
      else if (metricKey === 'delta_pp') metricValue = deltaPp;

      return {
        countyMetric: c,
        rate: monthRate,
        ebRate,
        deltaPp,
        isolatesN,
        metricValue,
      };
    });
  }, [counties, activeMonth, showTimeSlider, metricKey]);

  const countyByNormName = useMemo(() => {
    const map = new Map<string, (typeof displayCounties)[number]>();
    for (const row of displayCounties) {
      map.set(normalizeCountyName(row.countyMetric.county), row);
    }
    return map;
  }, [displayCounties]);

  const maxIsolates = useMemo(() => {
    let maxVal = 0;
    for (const row of displayCounties) {
      if (row.isolatesN > maxVal) maxVal = row.isolatesN;
    }
    return Math.max(maxVal, 10);
  }, [displayCounties]);

  const sortedTableRows = useMemo(() => {
    return [...displayCounties].sort((a, b) => b.metricValue - a.metricValue);
  }, [displayCounties]);

  const activeCountyRow = useMemo(() => {
    if (selectedCounty) {
      const found = displayCounties.find((r) => r.countyMetric.county === selectedCounty);
      if (found) return found;
    }
    return sortedTableRows[0] ?? null;
  }, [displayCounties, selectedCounty, sortedTableRows]);

  const buildTooltipHtml = useCallback(
    (row: (typeof displayCounties)[number]) => {
      const c = row.countyMetric;
      const isStockout = c.readiness_status === 'stockout' || c.diagnostic_blind_spot;
      const isLowStock = c.readiness_status === 'low_stock';
      const topPathogen = c.top_pathogens?.[0]?.pathogen;
      const bg = isDark ? '#0f172a' : '#ffffff';
      const fg = isDark ? '#f1f5f9' : '#0f172a';
      const muted = isDark ? '#94a3b8' : '#475569';
      const border = isDark ? '#334155' : '#cbd5e1';

      const readinessLine = isStockout
        ? `<div style="margin-top:4px;color:#dc2626;font-weight:600;">Blind Spot: Reagent stockout${c.missing_agents?.length ? ` (${escapeHtml(c.missing_agents.join(', '))})` : ''}</div>`
        : isLowStock
          ? `<div style="margin-top:4px;color:#d97706;font-weight:600;">Low reagent stock${c.missing_agents?.length ? ` (${escapeHtml(c.missing_agents.join(', '))})` : ''}</div>`
          : '';

      const ciText =
        typeof c.ci_low === 'number' && typeof c.ci_high === 'number'
          ? `${c.ci_low.toFixed(1)}-${c.ci_high.toFixed(1)}%`
          : 'n/a';

      return `
        <div style="min-width:195px;padding:2px 0;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:${fg};background:${bg};border-color:${border};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid ${border};padding-bottom:3px;margin-bottom:4px;">
            <strong style="font-size:13px;">${escapeHtml(c.county)}</strong>
            <span style="font-size:10px;color:${muted};text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(c.hotspot_class ?? 'Baseline')}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr auto;gap:2px 12px;line-height:1.45;">
            <span style="color:${muted};">MDR rate</span><strong style="font-variant-numeric:tabular-nums;">${row.rate.toFixed(1)}%</strong>
            <span style="color:${muted};">EB shrunk</span><span style="font-variant-numeric:tabular-nums;">${row.ebRate.toFixed(1)}%</span>
            <span style="color:${muted};">95% CI</span><span style="font-variant-numeric:tabular-nums;">${ciText}</span>
            <span style="color:${muted};">Isolates (n)</span><strong style="font-variant-numeric:tabular-nums;">${row.isolatesN}${c.small_cell_suppressed ? ' (<5)' : ''}</strong>
            <span style="color:${muted};">Completeness</span><span style="font-variant-numeric:tabular-nums;">${(c.completeness_rate ?? 0).toFixed(0)}%</span>
            ${topPathogen ? `<span style="color:${muted};">Top pathogen</span><span>${escapeHtml(topPathogen)}</span>` : ''}
          </div>
          ${readinessLine}
        </div>
      `;
    },
    [isDark]
  );

  // Render 47-county GeoJSON choropleth layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (geoLayerRef.current) {
      map.removeLayer(geoLayerRef.current);
      geoLayerRef.current = null;
    }

    if (!geoData) return;

    const showShading = displayMode !== 'bubbles';
    const noDataFill = isDark ? '#1e293b' : '#f1f5f9';
    const borderStroke = isDark ? '#475569' : '#94a3b8';
    const selectedStroke = isDark ? '#f8fafc' : '#0f172a';

    const geoLayer = L.geoJSON(geoData, {
      style: (feature) => {
        const fname = feature?.properties?.name ?? '';
        const row = countyByNormName.get(normalizeCountyName(fname));
        const isSelected = Boolean(row && selectedCounty === row.countyMetric.county);
        const isStockout = Boolean(
          row && (row.countyMetric.readiness_status === 'stockout' || row.countyMetric.diagnostic_blind_spot)
        );

        if (!row) {
          return {
            fillColor: noDataFill,
            fillOpacity: basemap === 'offline_grid' ? 0.92 : showShading ? 0.38 : 0.14,
            color: borderStroke,
            weight: 0.7,
            opacity: 0.75,
          };
        }

        const fill = showShading
          ? getMetricColor(metricKey, row.metricValue, maxIsolates, isDark)
          : noDataFill;

        return {
          fillColor: fill,
          fillOpacity: showShading
            ? isSelected
              ? 0.9
              : isStockout && row.isolatesN === 0
                ? 0.3
                : 0.74
            : 0.25,
          color: isSelected ? selectedStroke : isStockout ? '#dc2626' : borderStroke,
          weight: isSelected ? 2.6 : isStockout ? 1.8 : 1.0,
          dashArray: isStockout && !isSelected ? '4 3' : undefined,
          opacity: 0.95,
        };
      },
      onEachFeature: (feature, layer) => {
        const fname = feature?.properties?.name ?? 'Unknown';
        const row = countyByNormName.get(normalizeCountyName(fname));
        if (!row) {
          layer.bindTooltip(
            `<div style="font-family:system-ui,sans-serif;font-size:12px;"><strong>${escapeHtml(fname)}</strong><br/><span style="color:#64748b;">No reported surveillance isolates</span></div>`,
            { sticky: true, direction: 'top' }
          );
          return;
        }

        layer.bindTooltip(buildTooltipHtml(row), { sticky: true, direction: 'top' });
        layer.on({
          mouseover: (e) => {
            const target = e.target as L.Path;
            target.setStyle({ weight: 2.5, opacity: 1 });
          },
          mouseout: () => {
            geoLayer.resetStyle(layer);
          },
          click: () => {
            onSelectCounty(row.countyMetric);
          },
        });
      },
    }).addTo(map);

    if (tileLayerRef.current) {
      tileLayerRef.current.bringToBack();
    }
    if (markerLayerRef.current) {
      markerLayerRef.current.bringToFront();
    }
    geoLayerRef.current = geoLayer;
  }, [
    geoData,
    countyByNormName,
    selectedCounty,
    metricKey,
    displayMode,
    basemap,
    maxIsolates,
    isDark,
    buildTooltipHtml,
    onSelectCounty,
  ]);

  // Render proportional bubble markers + value readouts + stockout rings + One Health sites
  useEffect(() => {
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    const showBubbles = displayMode !== 'choropleth';

    for (const row of displayCounties) {
      const { countyMetric, isolatesN, metricValue } = row;
      const isSelected = selectedCounty === countyMetric.county;
      const isStockout =
        countyMetric.readiness_status === 'stockout' || countyMetric.diagnostic_blind_spot;
      const isLowStock = countyMetric.readiness_status === 'low_stock';
      const fill =
        isStockout && isolatesN === 0
          ? '#64748b'
          : getMetricColor(metricKey, metricValue, maxIsolates, isDark);

      if (showBubbles) {
        const radius = Math.max(12, Math.min(24, Math.sqrt(Math.max(isolatesN, 9)) * 1.15));

        if (isStockout || isLowStock) {
          L.circleMarker([countyMetric.latitude, countyMetric.longitude], {
            radius: radius + 5,
            color: isStockout ? '#dc2626' : '#d97706',
            weight: 2,
            dashArray: '4 3',
            fillOpacity: 0.08,
            fillColor: isStockout ? '#dc2626' : '#d97706',
            interactive: false,
          }).addTo(group);
        }

        const bubble = L.circleMarker([countyMetric.latitude, countyMetric.longitude], {
          radius,
          color: isSelected
            ? isDark
              ? '#f8fafc'
              : '#0f172a'
            : isStockout
              ? '#dc2626'
              : isDark
                ? '#0f172a'
                : '#ffffff',
          weight: isSelected ? 3 : 2,
          dashArray: isStockout ? '3 2' : undefined,
          fillColor: fill,
          fillOpacity: isStockout && isolatesN === 0 ? 0.5 : 0.9,
        });

        bubble.bindTooltip(buildTooltipHtml(row), { direction: 'top' });
        bubble.on('click', () => onSelectCounty(countyMetric));
        bubble.addTo(group);

        // Crisp NLM/NCBI-style inline numeric readout centered on the marker
        const lightText =
          (metricKey === 'isolates_n' && isolatesN / maxIsolates > 0.45 && !isDark) ||
          (metricKey === 'isolates_n' && isolatesN / maxIsolates <= 0.45 && isDark) ||
          (metricKey !== 'isolates_n' && metricKey !== 'delta_pp' && metricValue >= 38) ||
          (metricKey === 'delta_pp' && Math.abs(metricValue) >= 8 && !isDark);

        const labelIcon = L.divIcon({
          className: 'pointer-events-none',
          iconSize: [44, 16],
          iconAnchor: [22, 8],
          html: `<div style="width:44px;text-align:center;font-family:ui-monospace,SFMono-Regular,monospace;font-size:10px;font-weight:700;line-height:16px;color:${lightText ? '#ffffff' : '#0f172a'};text-shadow:${lightText ? '0 1px 2px rgba(0,0,0,0.45)' : '0 1px 1px rgba(255,255,255,0.75)'};">${escapeHtml(formatCompactMarkerValue(metricKey, metricValue))}</div>`,
        });

        L.marker([countyMetric.latitude, countyMetric.longitude], {
          icon: labelIcon,
          interactive: false,
        }).addTo(group);
      } else if (isStockout) {
        // Still mark stockouts subtly in pure choropleth mode
        L.circleMarker([countyMetric.latitude, countyMetric.longitude], {
          radius: 5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: '#dc2626',
          fillOpacity: 0.95,
          interactive: false,
        }).addTo(group);
      }
    }

    if (samplingSites && samplingSites.length > 0) {
      for (const site of samplingSites) {
        const siteColor =
          site.sector === 'Human'
            ? '#0284c7'
            : site.sector === 'Animal'
              ? '#d97706'
              : '#059669';
        const siteMarker = L.circleMarker([site.latitude, site.longitude], {
          radius: 5,
          color: isDark ? '#0f172a' : '#ffffff',
          weight: 1.5,
          fillColor: siteColor,
          fillOpacity: 0.95,
        });
        siteMarker.bindTooltip(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;"><strong>${escapeHtml(site.name)}</strong><br/>${escapeHtml(site.sector)} &middot; ${escapeHtml(site.site_type)}</div>`,
          { direction: 'top' }
        );
        siteMarker.addTo(group);
      }
    }

    group.bringToFront();
  }, [
    displayCounties,
    selectedCounty,
    metricKey,
    displayMode,
    maxIsolates,
    isDark,
    samplingSites,
    buildTooltipHtml,
    onSelectCounty,
  ]);

  const handleResetView = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView(KENYA_CENTER, 6, { animate: !reducedMotion });
  }, [reducedMotion]);

  const handleFocusCounty = useCallback(
    (countyMetric: CountyMetric) => {
      onSelectCounty(countyMetric);
      const map = mapInstanceRef.current;
      if (!map) return;
      map.setView([countyMetric.latitude, countyMetric.longitude], Math.max(map.getZoom(), 7), {
        animate: !reducedMotion,
      });
    },
    [onSelectCounty, reducedMotion]
  );

  const legend = useMemo(
    () => getLegendSpec(metricKey, maxIsolates, isDark),
    [metricKey, maxIsolates, isDark]
  );

  const activeCountyClasses = activeCountyRow?.countyMetric.class_resistance ?? [];
  const activeCountySectors = activeCountyRow?.countyMetric.sector_split ?? [];
  const totalSectorN = activeCountySectors.reduce((acc, s) => acc + (s.n ?? 0), 0);

  return (
    <div className="space-y-3">
      {/* Top scientific control strip (NLM / NCBI MicroBIGG-E layout) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-tertiary)] border border-[var(--border-primary)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Select map metric">
            {METRIC_OPTIONS.map((opt) => {
              const active = metricKey === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMetricKey(opt.id)}
                  aria-pressed={active}
                  className={`px-2 py-1 text-[11px] rounded-[var(--radius-btn)] border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-semibold'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1 border-l border-[var(--border-primary)] pl-2"
            role="group"
            aria-label="Select visualization layer"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--text-muted)] mr-0.5" aria-hidden="true" />
            {(
              [
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'choropleth', label: 'Choropleth' },
                { id: 'bubbles', label: 'Bubbles' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setDisplayMode(mode.id)}
                aria-pressed={displayMode === mode.id}
                className={`px-2 py-1 text-[11px] rounded-[var(--radius-btn)] border transition-colors cursor-pointer ${
                  displayMode === mode.id
                    ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] border-[var(--text-secondary)] font-semibold'
                    : 'bg-transparent text-[var(--text-muted)] border-transparent hover:text-[var(--text-primary)]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Select basemap style">
            <MapIcon className="h-3.5 w-3.5 text-[var(--text-muted)] mr-0.5" aria-hidden="true" />
            {(
              [
                { id: 'clean_nlm', label: 'Clean NLM' },
                { id: 'offline_grid', label: 'Offline' },
                { id: 'street_osm', label: 'Street' },
              ] as const
            ).map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => setBasemap(bm.id)}
                aria-pressed={basemap === bm.id}
                className={`px-2 py-1 text-[11px] rounded-[var(--radius-btn)] border transition-colors cursor-pointer ${
                  basemap === bm.id
                    ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] border-[var(--text-secondary)] font-semibold'
                    : 'bg-transparent text-[var(--text-muted)] border-transparent hover:text-[var(--text-primary)]'
                }`}
              >
                {bm.label}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetView}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Temporal scrubber */}
      {showTimeSlider && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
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
                (Auto-play paused for reduced motion)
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

      {/* Main map canvas */}
      <div
        ref={mapContainerRef}
        className={`w-full ${heightClass} rounded-[var(--radius-card)] border border-[var(--border-primary)] overflow-hidden z-10 ${
          basemap === 'offline_grid'
            ? isDark
              ? 'bg-[#0f172a]'
              : 'bg-[#e8eef4]'
            : 'bg-[var(--bg-secondary)]'
        }`}
        aria-label="Kenya antimicrobial resistance county choropleth map"
      />

      {/* Continuous scientific colorbar legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="font-medium text-[var(--text-secondary)]">
              {METRIC_OPTIONS.find((m) => m.id === metricKey)?.label}:
            </span>
            <div className="flex flex-col gap-0.5 w-36">
              <div
                className="h-2.5 w-full rounded-sm border border-[var(--border-primary)]"
                style={{ backgroundImage: legend.gradient }}
                aria-hidden="true"
              />
              <div className="flex justify-between font-mono tabular-nums text-[10px]">
                <span>{legend.ticks[0]}</span>
                <span>{legend.ticks[1]}</span>
                <span>{legend.ticks[2]}</span>
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-2.5 w-3.5 rounded-sm border border-[var(--border-primary)] ${
                isDark ? 'bg-[#1e293b]' : 'bg-[#f1f5f9]'
              }`}
              aria-hidden="true"
            />
            <span>No data (county)</span>
          </span>

          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-[#dc2626]"
              aria-hidden="true"
            />
            <span>Stockout / Blind spot</span>
          </span>

          {samplingSites && samplingSites.length > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#0284c7]" aria-hidden="true" />
                Human
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#d97706]" aria-hidden="true" />
                Animal
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
                Env
              </span>
            </span>
          )}
        </div>

        <span>
          {geoData ? '47 counties (geoBoundaries CC BY 4.0)' : 'Marker view (boundaries unavailable)'}
        </span>
      </div>

      {/* MicroBIGG-E style synchronized breakdown panel: Selected County + Ranked Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
        {/* Selected county antibiotic class histogram & sector split */}
        <div className="lg:col-span-5 p-3.5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] space-y-3">
          {activeCountyRow ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-primary)] pb-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {activeCountyRow.countyMetric.county}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {activeCountyRow.countyMetric.hotspot_class} hotspot &middot; n=
                    {activeCountyRow.isolatesN} isolates
                    {activeCountyRow.countyMetric.small_cell_suppressed ? ' (<5 masked)' : ''}
                  </p>
                </div>
                <span className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMetricValue(metricKey, activeCountyRow.metricValue)}
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Resistance by antibiotic class
                </p>
                {activeCountyClasses.length > 0 ? (
                  activeCountyClasses.slice(0, 6).map((item, idx) => {
                    const pct =
                      item.total_n > 0 ? (item.resistant_n / item.total_n) * 100 : 0;
                    const barColor = classColor(item.antibiotic_class, idx);
                    return (
                      <div key={item.antibiotic_class} className="space-y-0.5">
                        <div className="flex justify-between text-[11px] gap-2">
                          <span className="truncate text-[var(--text-secondary)]">
                            {item.antibiotic_class}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--text-primary)] shrink-0">
                            {pct.toFixed(0)}% ({item.resistant_n}/{item.total_n})
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-sm bg-[var(--bg-tertiary)] overflow-hidden">
                          <div
                            className="h-full rounded-sm transition-all"
                            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No class-level resistance breakdown reported for this selection.
                  </p>
                )}
              </div>

              {activeCountySectors.length > 0 && totalSectorN > 0 && (
                <div className="pt-2 border-t border-[var(--border-primary)] space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    One Health sector mix
                  </p>
                  <div className="flex h-2.5 w-full rounded-sm overflow-hidden bg-[var(--bg-tertiary)]">
                    {activeCountySectors.map((sec) => {
                      const pct = (sec.n / totalSectorN) * 100;
                      const bg =
                        sec.sector === 'Human'
                          ? '#0284c7'
                          : sec.sector === 'Animal'
                            ? '#d97706'
                            : '#059669';
                      return (
                        <div
                          key={sec.sector}
                          style={{ width: `${pct}%`, backgroundColor: bg }}
                          title={`${sec.sector}: ${sec.n} (${pct.toFixed(0)}%)`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    {activeCountySectors.map((sec) => (
                      <span key={sec.sector}>
                        {sec.sector}: {sec.n}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Select a county on the map to inspect its antibiotic class breakdown.
            </p>
          )}
        </div>

        {/* Synchronized ranked counties table */}
        <div className="lg:col-span-7 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--border-primary)] bg-[var(--bg-tertiary)]">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Reporting counties ({sortedTableRows.length})
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Sorted by {METRIC_OPTIONS.find((m) => m.id === metricKey)?.shortLabel}
            </span>
          </div>
          <div className="max-h-[215px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[var(--bg-secondary)] border-b border-[var(--border-primary)] text-[11px] text-[var(--text-muted)]">
                <tr>
                  <th className="py-1.5 px-3 font-medium">County</th>
                  <th className="py-1.5 px-2 font-medium text-right">
                    {METRIC_OPTIONS.find((m) => m.id === metricKey)?.shortLabel}
                  </th>
                  <th className="py-1.5 px-2 font-medium text-right">n</th>
                  <th className="py-1.5 px-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {sortedTableRows.map((row) => {
                  const c = row.countyMetric;
                  const isSelected = activeCountyRow?.countyMetric.county === c.county;
                  const isBlindSpot =
                    c.readiness_status === 'stockout' || c.diagnostic_blind_spot;
                  const isLowStock = c.readiness_status === 'low_stock';
                  return (
                    <tr
                      key={c.county}
                      onClick={() => handleFocusCounty(c)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleFocusCounty(c);
                        }
                      }}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)]'
                          : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <td className="py-1.5 px-3 font-medium">{c.county}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        {formatMetricValue(metricKey, row.metricValue)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {row.isolatesN}
                      </td>
                      <td className="py-1.5 px-3 text-right text-[11px]">
                        {isBlindSpot ? (
                          <span className="text-[var(--status-critical-text)] font-medium">
                            Stockout
                          </span>
                        ) : isLowStock ? (
                          <span className="text-[var(--status-warning-text)] font-medium">
                            Low stock
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">{c.hotspot_class}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

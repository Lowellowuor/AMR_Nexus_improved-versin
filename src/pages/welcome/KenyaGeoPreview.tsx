import React, { useEffect, useMemo, useState } from 'react';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';

interface GeoFeature {
  type: 'Feature';
  properties: { name: string; iso?: string };
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

interface ProjectedCounty {
  name: string;
  iso: string;
  path: string;
  isSentinel: boolean;
}

const VIEW_W = 460;
const VIEW_H = 520;
const PAD = 22;

const SENTINEL_SET = new Set(
  KENYA_COUNTIES_LIST.map((name) => name.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
);

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

let cachedCollection: Promise<GeoCollection> | null = null;
function fetchCounties(): Promise<GeoCollection> {
  if (!cachedCollection) {
    cachedCollection = fetch('/assets/kenya_counties.geojson').then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<GeoCollection>;
    });
  }
  return cachedCollection;
}

function projectRing(
  ring: number[][],
  minLon: number,
  maxLat: number,
  scale: number,
  offsetX: number,
  offsetY: number
): string {
  if (!ring.length) return '';
  let d = '';
  for (let i = 0; i < ring.length; i += 1) {
    const [lon, lat] = ring[i];
    const x = offsetX + (lon - minLon) * scale;
    const y = offsetY + (maxLat - lat) * scale;
    d += i === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : `L${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

function projectFeatureCollection(fc: GeoCollection): ProjectedCounty[] {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const scanCoords = (ring: number[][]) => {
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };

  for (const f of fc.features) {
    if (f.geometry.type === 'Polygon') {
      f.geometry.coordinates.forEach(scanCoords);
    } else if (f.geometry.type === 'MultiPolygon') {
      f.geometry.coordinates.forEach((poly) => poly.forEach(scanCoords));
    }
  }

  const lonSpan = maxLon - minLon || 1;
  const latSpan = maxLat - minLat || 1;
  const scale = Math.min((VIEW_W - PAD * 2) / lonSpan, (VIEW_H - PAD * 2) / latSpan);
  const offsetX = (VIEW_W - lonSpan * scale) / 2;
  const offsetY = (VIEW_H - latSpan * scale) / 2;

  return fc.features.map((f) => {
    let path = '';
    if (f.geometry.type === 'Polygon') {
      path = f.geometry.coordinates
        .map((ring) => projectRing(ring, minLon, maxLat, scale, offsetX, offsetY))
        .join(' ');
    } else {
      path = f.geometry.coordinates
        .map((poly) =>
          poly.map((ring) => projectRing(ring, minLon, maxLat, scale, offsetX, offsetY)).join(' ')
        )
        .join(' ');
    }
    const name = f.properties.name;
    return {
      name,
      iso: f.properties.iso ?? '',
      path,
      isSentinel: SENTINEL_SET.has(normalizeName(name)),
    };
  });
}

export function KenyaGeoPreview() {
  const [geo, setGeo] = useState<GeoCollection | null>(null);
  const [error, setError] = useState(false);
  const [hovered, setHovered] = useState<ProjectedCounty | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCounties()
      .then((fc) => {
        if (!cancelled) setGeo(fc);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const counties = useMemo(() => (geo ? projectFeatureCollection(geo) : []), [geo]);

  return (
    <figure className="w-full rounded-lg border border-[#EAE1D8] bg-[#F4ECE4] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#DFD5CA] text-xs">
        <span className="font-semibold text-[#241E1C]">Kenya 47-county surveillance grid</span>
        <span className="font-mono tabular-nums text-[#6B6159]">
          {hovered
            ? `${hovered.name}${hovered.iso ? ` (${hovered.iso})` : ''} · ${
                hovered.isSentinel ? 'Seeded sentinel' : 'Ready to onboard'
              }`
            : `${KENYA_COUNTIES_LIST.length} sentinel · 47 total`}
        </span>
      </div>

      <div className="relative flex items-center justify-center py-3 min-h-[300px] sm:min-h-[360px]">
        {error ? (
          <p className="text-xs text-[#6B6159]">County boundary preview unavailable offline.</p>
        ) : counties.length === 0 ? (
          <p className="text-xs text-[#6B6159]">Loading county boundaries...</p>
        ) : (
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label="Interactive map of Kenya's 47 counties showing seeded sentinel surveillance counties"
            className="w-full max-w-[390px] h-auto select-none"
            onMouseLeave={() => setHovered(null)}
          >
            {counties.map((county) => {
              const isActive = hovered?.name === county.name;
              const fill = isActive
                ? county.isSentinel
                  ? '#3F5732'
                  : '#CFC5BB'
                : county.isSentinel
                  ? '#4E693F'
                  : '#FAF6F2';
              const stroke = isActive ? '#241E1C' : county.isSentinel ? '#F4ECE4' : '#CFC5BB';
              return (
                <path
                  key={county.name}
                  d={county.path}
                  fill={fill}
                  fillOpacity={0.94}
                  stroke={stroke}
                  strokeWidth={isActive ? 1.8 : 0.9}
                  className="transition-colors duration-150 cursor-pointer focus:outline-none"
                  tabIndex={0}
                  aria-label={`${county.name}: ${
                    county.isSentinel ? 'Seeded sentinel county' : 'Ready for onboarding'
                  }`}
                  onMouseEnter={() => setHovered(county)}
                  onFocus={() => setHovered(county)}
                  onBlur={() => setHovered(null)}
                />
              );
            })}
          </svg>
        )}
      </div>

      <figcaption className="pt-3 border-t border-[#DFD5CA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6159]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-[2px] bg-[#4E693F]" aria-hidden="true" />
            <span>Seeded sentinel counties (12)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-3.5 rounded-[2px] bg-[#FAF6F2] border border-[#CFC5BB]"
              aria-hidden="true"
            />
            <span>Expandable counties (35)</span>
          </span>
        </div>
        <span>Boundaries: geoBoundaries (CC BY 4.0)</span>
      </figcaption>
    </figure>
  );
}

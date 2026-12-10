import React, { useMemo } from 'react';
import { km, type DemandData } from '../../lib/demandSample';

// Stylised outline of India, [lng, lat] clockwise from Kashmir. Hand-simplified: a recognisable backdrop, not a survey map.
const INDIA: [number, number][] = [
  [74.0, 37.0], [75.5, 36.7], [77.8, 35.5], [78.9, 34.3], [78.4, 32.5], [79.0, 31.0], [80.2, 30.5], [81.0, 30.2], [80.1, 28.8],
  [81.9, 27.8], [84.1, 27.4], [86.0, 26.6], [88.1, 26.4], [88.1, 27.9], [88.8, 28.0], [89.8, 28.2], [92.0, 27.8], [94.6, 29.3],
  [96.1, 29.4], [97.4, 28.2], [96.0, 27.3], [95.0, 26.0], [94.6, 24.0], [93.4, 22.9], [92.4, 22.3], [92.3, 23.7], [91.5, 24.1],
  [91.0, 23.0], [89.0, 22.0], [88.0, 21.6], [86.9, 21.0], [86.4, 19.9], [85.0, 19.3], [84.0, 18.3], [82.3, 16.6], [80.9, 15.8],
  [80.2, 13.4], [79.9, 11.6], [79.8, 10.3], [78.9, 9.2], [78.2, 8.9], [77.5, 8.1], [77.1, 8.3], [76.5, 9.0], [75.8, 11.0],
  [74.8, 12.9], [73.9, 15.0], [73.3, 17.0], [72.8, 19.0], [72.7, 20.3], [72.6, 21.3], [72.4, 22.2], [72.0, 21.2], [71.0, 20.7],
  [70.0, 21.0], [69.0, 22.3], [70.0, 22.9], [68.5, 23.3], [68.8, 24.3], [70.0, 24.2], [71.0, 24.4], [70.5, 25.7], [70.1, 27.9],
  [71.0, 27.8], [72.5, 29.2], [73.5, 29.9], [74.5, 31.0], [74.6, 32.4], [75.4, 32.8], [74.0, 34.0],
];
const LNG0 = 67, LAT0 = 38, S = 10, KX = 0.934 * S; // x is squeezed by cos(21°) so shapes keep their proportions
const px = (lng: number) => (lng - LNG0) * KX;
const py = (lat: number) => (LAT0 - lat) * S;
const OUTLINE = INDIA.map(([lng, lat], i) => `${i ? 'L' : 'M'}${px(lng).toFixed(1)} ${py(lat).toFixed(1)}`).join('') + 'Z';

interface Props { data: DemandData; radiusKm: number; accent: string; className?: string }

const DemandMapIndia: React.FC<Props> = ({ data, radiusKm, accent, className }) => {
  const dots = useMemo(() => data.cells.map(c => ({
    x: px(c.lng), y: py(c.lat), r: 0.9 + Math.sqrt(c.shippers) * 0.55,
    inReach: km(data.origin.lat, data.origin.lng, c.lat, c.lng) <= radiusKm,
  })), [data, radiusKm]);
  const o = { x: px(data.origin.lng), y: py(data.origin.lat) };
  const rr = radiusKm / 111 * S; // 1 degree of latitude = 111 km = S units
  return (
    <svg viewBox="0 0 290 320" preserveAspectRatio="xMidYMid meet" className={className} role="img" aria-label={`Map of India: shippers within ${radiusKm} km of ${data.origin.city}`}>
      <path d={OUTLINE} className="fill-white stroke-slate-300 dark:fill-[#10304a] dark:stroke-[#1d3f5c]" strokeWidth="1.2" strokeLinejoin="round" />
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.inReach ? accent : '#94a3b8'} opacity={d.inReach ? 0.75 : 0.35} style={{ transition: 'opacity .3s, fill .3s' }} />
      ))}
      <circle cx={o.x} cy={o.y} r={rr} fill={accent} fillOpacity="0.08" stroke={accent} strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="3 2" style={{ transition: 'r .15s' }} />
      <circle cx={o.x} cy={o.y} r="3.2" fill="#fff" stroke={accent} strokeWidth="1.6" />
      <text x={o.x + 5} y={o.y + 1.5} fontSize="7" fontWeight="700" className="fill-slate-700 dark:fill-slate-200">{data.origin.city}</text>
    </svg>
  );
};

export default DemandMapIndia;

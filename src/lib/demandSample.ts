// SAMPLE DATA ONLY. Deterministic fake shipper demand around real city coordinates, used by the Dashboard demo.
// The page reads everything through DemandData, so a real aggregate endpoint (counts per area, never shipper names)
// can replace buildSampleDemand() without touching the UI.

export interface DemandCell { lat: number; lng: number; shippers: number; weekly: number; city: string }
export interface DemandLane { from: number; to: number; weight: number } // indexes into cells
export interface DemandData { cells: DemandCell[]; lanes: DemandLane[]; origin: { lat: number; lng: number; city: string }; isSample: boolean }

const HUBS: [string, number, number, number][] = [
  ['Delhi NCR', 28.61, 77.21, 10], ['Mumbai', 19.08, 72.88, 10], ['Bengaluru', 12.97, 77.59, 8], ['Chennai', 13.08, 80.27, 7],
  ['Kolkata', 22.57, 88.36, 6], ['Hyderabad', 17.39, 78.49, 7], ['Pune', 18.52, 73.86, 8], ['Ahmedabad', 23.02, 72.57, 7],
  ['Surat', 21.17, 72.83, 5], ['Jaipur', 26.91, 75.79, 4], ['Lucknow', 26.85, 80.95, 4], ['Kanpur', 26.45, 80.33, 3],
  ['Nagpur', 21.15, 79.09, 4], ['Indore', 22.72, 75.86, 4], ['Bhopal', 23.26, 77.41, 3], ['Coimbatore', 11.02, 76.96, 4],
  ['Kochi', 9.93, 76.27, 3], ['Visakhapatnam', 17.69, 83.22, 3], ['Patna', 25.59, 85.14, 3], ['Ludhiana', 30.9, 75.86, 4],
  ['Chandigarh', 30.73, 76.78, 3], ['Vadodara', 22.31, 73.18, 3], ['Rajkot', 22.3, 70.8, 2], ['Nashik', 20.0, 73.79, 3],
  ['Aurangabad', 19.88, 75.34, 2], ['Raipur', 21.25, 81.63, 2], ['Bhubaneswar', 20.3, 85.82, 2], ['Guwahati', 26.14, 91.74, 2],
  ['Ranchi', 23.34, 85.31, 2], ['Dehradun', 30.32, 78.03, 2], ['Agra', 27.18, 78.01, 2], ['Varanasi', 25.32, 83.0, 2],
  ['Madurai', 9.92, 78.12, 2], ['Mangaluru', 12.91, 74.86, 2], ['Mysuru', 12.3, 76.64, 2], ['Vijayawada', 16.51, 80.65, 2],
  ['Jodhpur', 26.24, 73.02, 2], ['Amritsar', 31.63, 74.87, 2], ['Faridabad', 28.41, 77.31, 3], ['Thane', 19.22, 72.98, 4],
];

// mulberry32: same numbers on every load, so the demo looks identical every time.
const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function buildSampleDemand(): DemandData {
  const rand = rng(20261210);
  const cells: DemandCell[] = [];
  const firstOfHub: number[] = [];
  for (const [city, lat, lng, w] of HUBS) {
    firstOfHub.push(cells.length);
    const n = 6 + w * 2;
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.pow(rand(), 0.8) * (0.12 + w * 0.025); // degrees; denser cores, bigger metros spread wider
      const shippers = Math.max(1, Math.round((w * 0.55) * (1.2 - d * 3) * (0.5 + rand())));
      cells.push({ lat: lat + Math.sin(a) * d, lng: lng + Math.cos(a) * d * 1.05, shippers, weekly: Math.round(shippers * (3 + rand() * 5)), city });
    }
  }
  const lanes: DemandLane[] = [];
  for (let k = 0; k < 46; k++) {
    const a = Math.floor(rand() * HUBS.length), b = Math.floor(rand() * HUBS.length);
    if (a === b) continue;
    lanes.push({ from: firstOfHub[a], to: firstOfHub[b], weight: 0.4 + rand() * 0.6 });
  }
  // A few guaranteed trunk lanes out of the demo origin so the radius always shows movement.
  const pune = HUBS.findIndex(h => h[0] === 'Pune');
  for (const t of ['Mumbai', 'Bengaluru', 'Hyderabad', 'Ahmedabad', 'Nagpur', 'Delhi NCR']) {
    lanes.push({ from: firstOfHub[pune], to: firstOfHub[HUBS.findIndex(h => h[0] === t)], weight: 1 });
  }
  return { cells, lanes, origin: { lat: HUBS[pune][1], lng: HUBS[pune][2], city: 'Pune' }, isSample: true };
}

/** Great-circle distance in km. */
export function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export interface ReachSummary { shippers: number; weekly: number; cities: { city: string; shippers: number; weekly: number }[]; cellCount: number }

export function summarise(data: DemandData, radiusKm: number): ReachSummary {
  const by = new Map<string, { city: string; shippers: number; weekly: number }>();
  let shippers = 0, weekly = 0, cellCount = 0;
  for (const c of data.cells) {
    if (km(data.origin.lat, data.origin.lng, c.lat, c.lng) > radiusKm) continue;
    shippers += c.shippers; weekly += c.weekly; cellCount++;
    const e = by.get(c.city) ?? { city: c.city, shippers: 0, weekly: 0 };
    e.shippers += c.shippers; e.weekly += c.weekly; by.set(c.city, e);
  }
  return { shippers, weekly, cellCount, cities: [...by.values()].sort((a, b) => b.shippers - a.shippers) };
}

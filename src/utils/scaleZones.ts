export type Zones = Record<string, Record<string, number>>;

/** Every zone-to-zone rate lowered by `cutPct` percent, to paise. Zero (blank) cells stay zero. */
export function scaleZones(zones: Zones, cutPct: number): Zones {
  const f = 1 - cutPct / 100;
  const out: Zones = {};
  for (const from of Object.keys(zones || {})) {
    out[from] = {};
    for (const to of Object.keys(zones[from] || {})) out[from][to] = Math.round(Number(zones[from][to] || 0) * f * 100) / 100;
  }
  return out;
}

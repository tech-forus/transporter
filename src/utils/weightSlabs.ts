// Weight bands (priceRate.weightSlabs): heavier shipments priced at their band's zone rates. The main zone rates are the
// lightest band (below the first band's "from" weight). Each band ends where the next heavier band starts; the heaviest has
// no end (toKg null). The backend picks the band in unitPriceForWeight.
export type Zones = Record<string, Record<string, number>>;
export type Slab = { fromKg: number; toKg?: number | null; zoneRates: Zones };

/** Zone-table row order: zones that have a price first, then by name (same name order as the columns). */
export function sortOrigins(table: Zones): string[] {
  const priced = (o: string) => Object.values(table[o] || {}).some((v) => Number(v) > 0);
  return Object.keys(table).sort((a, b) => Number(priced(b)) - Number(priced(a)) || a.localeCompare(b));
}

/** Sets every band's end from the next heavier band; keeps the list order (so a band being edited does not jump). */
export function withBandEnds(slabs: Slab[]): Slab[] {
  const starts = slabs.map((s) => Number(s.fromKg) || 0).filter((n) => n > 0).sort((a, b) => a - b);
  return slabs.map((s) => {
    const next = starts.find((n) => n > (Number(s.fromKg) || 0));
    return { ...s, toKg: next ?? null };
  });
}

/** What is wrong with the bands, if anything (an empty or repeated "from" weight). */
export function bandProblem(slabs: Slab[]): string | null {
  const starts = slabs.map((s) => Number(s.fromKg) || 0);
  if (starts.some((n) => n <= 0)) return 'Each weight band needs a "from" weight above 0 kg.';
  if (new Set(starts).size !== starts.length) return 'Two weight bands start at the same weight.';
  return null;
}

/** A new band: starts above the heaviest one and copies the rates now on screen, so only the cells that differ need typing. */
export function newBand(slabs: Slab[], copyFrom: Zones): Slab {
  const top = Math.max(0, ...slabs.map((s) => Number(s.fromKg) || 0));
  return { fromKg: top ? top * 2 : 100, toKg: null, zoneRates: JSON.parse(JSON.stringify(copyFrom || {})) };
}

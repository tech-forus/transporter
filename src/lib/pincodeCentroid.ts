// Centre point of an Indian pincode, from the same public/pincode_centroids.json the rates step reads (browser-cached).
let table: Promise<Map<string, { lat: number; lng: number }>> | null = null;

export function getPincodeCentroid(pincode: string): Promise<{ lat: number; lng: number } | null> {
  table ??= fetch('/pincode_centroids.json', { cache: 'force-cache' })
    .then(r => r.json())
    .then((rows: Array<{ pincode: string; lat: number; lng: number }>) => new Map(rows.map(e => [e.pincode, { lat: e.lat, lng: e.lng }])));
  return table.then(m => m.get(pincode) ?? null).catch(() => { table = null; return null; });
}

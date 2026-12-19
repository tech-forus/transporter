// One reader for the "ODA" cell of a pincode list, so every upload path names the levels the same way.
//   yes / y / true / 1          -> ODA, no level
//   no / false / 0 / blank / -  -> not ODA
//   ODA 1, ODA-2, ODA3, EDL2, BHARAT 3, Tier 2, level 3, 2, 3 -> ODA at level 1-3 (a bare "1" stays plain yes)
export interface OdaCell { isOda: boolean; odaTier?: 1 | 2 | 3 }

export function parseOdaCell(raw: unknown): OdaCell {
  const v = String(raw ?? '').trim().toLowerCase();
  if (!v || /^(no|n|false|0|-|na|n\/a|nil|none|non[ -]?oda)$/.test(v)) return { isOda: false };
  if (/^(yes|y|true|1|oda)$/.test(v)) return { isOda: true };
  const m = v.match(/^(?:[a-z]+[\s_-]*)?([123])$/) || v.match(/[a-z][\s_-]*([123])\b/);
  if (m) return { isOda: true, odaTier: Number(m[1]) as 1 | 2 | 3 };
  return { isOda: /oda|remote|edl|bharat|opa/.test(v) };
}

/** Header of a column that holds the ODA flag or level: oda, isoda, odaflag, odatier, odalevel, odacategory... (never "oda charges" / prices). */
export const isOdaColumn = (h: string) => /^(is)?oda(flag|type|tier|level|category|class|status|zone)?$/.test(h);

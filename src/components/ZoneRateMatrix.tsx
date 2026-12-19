import { useState, useCallback, useEffect, useMemo, useRef, KeyboardEvent } from "react";
import { SlidersHorizontal, Upload, Copy, Trash2, AlertCircle, CheckCircle2, X, Maximize2, Minimize2, ChevronDown, Table2, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useModalIframePin } from "../hooks/useModalIframePin";

export interface ZonePincodeEntry {
  pincode: number;
  isOda: boolean;
  /** ODA level 1-3 from the carrier's list (prices through odaCharges.tiers). */
  odaTier?: 1 | 2 | 3;
  zone: string;
}

interface ZoneRateMatrixProps {
  zoneLabels: string[];
  zoneRates: number[][];
  onRatesChange: (rates: number[][]) => void;
  // Zones only ever get ADDED to zoneLabels (every document upload unions its
  // zone labels into what's already there — see AddPrice.tsx's
  // mergeZonesInto) — optional so callers that don't manage zone identity
  // (e.g. a future read-only usage) aren't forced to wire it, but every real
  // usage today passes it so a bad AI-read zone or an unwanted duplicate can
  // actually be removed instead of being stuck forever.
  onRemoveZone?: (index: number) => void;
  title?: string;
  /** The served pincodes, counted per destination zone under each rate. */
  pincodeData?: ZonePincodeEntry[];
  // Zone the transporter picks up from. Its row is always shown, even while still empty.
  originZone?: string | null;
  /** Lets the "rates start elsewhere" warning open the pickup pincode field. */
  onChangePickup?: () => void;
}

const MENU_ITEM = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50";

export default function ZoneRateMatrix({ zoneLabels, zoneRates, onRatesChange, onRemoveZone, title, pincodeData = [], originZone, onChangePickup }: ZoneRateMatrixProps) {
  const [showGrid, setShowGrid] = useState(false);
  const [showCounts, setShowCounts] = useState(false); // pincode and ODA counts, closed until asked for
  const [menuOpen, setMenuOpen] = useState(false);
  const [mismatchOk, setMismatchOk] = useState(false);
  const lastCardRow = useRef(-1);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [pasteData, setPasteData] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [pastePreview, setPastePreview] = useState<number[][] | null>(null);
  // Every zone that's actually known (mentioned anywhere — via an extraction,
  // an upload, or typed in) shows by default, blank cells and all, on BOTH
  // its row and column — a zone the app confirmed exists but hasn't quoted a
  // rate for yet is exactly the kind of gap this whole matrix exists to
  // surface. Hiding is something the user opts INTO, not a default they have
  // to opt out of. Reworked live 2026-09-22 after: "if certain zones are
  // mentioned and are there even if there price isnt there show them but on
  // both sides row and columns as blacks needing to be filled unless ofc
  // user wants them gone".
  // Rows are ORIGINS: only rows that hold a rate (plus the pickup zone's row and any the user adds) are shown, because most
  // rate sheets price a single pickup. Columns are always every destination zone.

  const inputRefs = useRef<(HTMLInputElement | null)[][]>([]);

  // Full-page view: wide cells so every rate reads in full. Esc closes; the page behind does not scroll.
  const [expanded, setExpanded] = useState(false);
  const expandedPin = useModalIframePin(expanded);
  useEffect(() => {
    if (!expanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener('keydown', onKey); };
  }, [expanded]);

  // A rate card that only priced ONE origin zone leaves every other origin row
  // empty. Typing into such a row usually means the user mis-clicked, so it
  // asks "do you also serve from this zone?" first — once confirmed, the row
  // stays editable. Rows are only gated while some OTHER row already has data.
  const [confirmedRows, setConfirmedRows] = useState<Set<number>>(new Set());
  const [pendingRow, setPendingRow] = useState<number | null>(null);

  // Matches the Add Vendor charges page's per-cell rate cap.
  const CELL_MAX = 999;

  // Lock page scroll while the Bulk Paste popup is open so scrolling inside it
  // can't also scroll the page underneath.
  useEffect(() => {
    if (!showBulkPaste) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [showBulkPaste]);

  const originIdx = originZone ? zoneLabels.indexOf(originZone) : -1;

  const rowNeedsConfirm = (i: number) => {
    if (confirmedRows.has(i) || i === originIdx) return false;
    if ((zoneRates[i] || []).some(v => v > 0)) return false;
    return zoneRates.some((r, k) => k !== i && r.some(v => v > 0));
  };

  const confirmPendingRow = () => {
    if (pendingRow === null) return;
    const i = pendingRow;
    setConfirmedRows(prev => new Set(prev).add(i));
    setPendingRow(null);
    setTimeout(() => inputRefs.current[i]?.find(el => el)?.focus(), 0);
  };

  const handleCellChange = (i: number, j: number, val: number) => {
    const clamped = Math.min(Math.max(val, 0), CELL_MAX);
    const next = zoneRates.map(r => [...r]);
    next[i][j] = clamped;
    onRatesChange(next);
  };

  // Only computed/used once the user explicitly clicks "Hide empty zones" —
  // showAllRows starts true, so by default every zone shows. A fully-empty
  // grid (nothing entered anywhere yet) falls back to showing everything
  // regardless, so hiding can never leave zero rows to type into.
  //
  // Row and column visibility are the SAME decision, applied together: a
  // zone that's genuinely known (has a rate somewhere, in either
  // direction) shows up fully — both its row and its column. An earlier
  // version hid empty ROWS only, so a zone like NE1 (known as a
  // destination — some other zone quotes a rate to it — but with no known
  // outgoing rate of its own) showed up as a column with no matching row,
  // reading as broken/inconsistent. Reported live 2026-09-22: "why is NE1
  // being shown in columns if its not in rows... if its intentional maybe
  // dont show the blank rows that are not needed or there? if they there
  // show them 100%".
  const activeZoneIndices = useMemo(() => zoneLabels.map((_, i) => i), [zoneLabels]); // columns: every destination zone
  const activeRowIndices = useMemo(() => {
    const rows = activeZoneIndices.filter(i => (zoneRates[i] || []).some(v => v > 0) || confirmedRows.has(i) || i === originIdx);
    return rows.length > 0 ? rows : activeZoneIndices; // nothing entered and no pickup known yet: show all so there is something to type into
  }, [activeZoneIndices, zoneRates, confirmedRows, originIdx]);
  const hiddenRowIndices = useMemo(() => activeZoneIndices.filter(i => !activeRowIndices.includes(i)), [activeZoneIndices, activeRowIndices]);

  // Most quotes price one starting zone: that is one list of destinations, not a grid. The grid stays one click away, and is used
  // as soon as a second row holds a rate or the carrier adds one.
  const dataRows = activeZoneIndices.filter(i => (zoneRates[i] || []).some(v => v > 0));
  const cardRow = dataRows.length === 1 ? dataRows[0]
    : dataRows.length === 0 ? (lastCardRow.current >= 0 && lastCardRow.current < zoneLabels.length ? lastCardRow.current : originIdx)
    : -1;
  lastCardRow.current = cardRow;
  const cardView = cardRow >= 0 && !!zoneRates[cardRow] && !showGrid && !expanded && confirmedRows.size === 0;
  const startsElsewhere = cardRow >= 0 && originIdx >= 0 && cardRow !== originIdx && dataRows.includes(cardRow) && !mismatchOk;
  const countFor = (zone: string) => {
    const list = pincodeData.filter(e => e.zone === zone);
    return { pins: list.length, oda: list.filter(e => e.isOda).length };
  };

  const handleKeyDown = (i: number, j: number, e: KeyboardEvent<HTMLInputElement>) => {
    let nextI = i;
    let nextJ = j;

    switch (e.key) {
      case 'ArrowUp': {
        const pos = activeRowIndices.indexOf(i);
        nextI = activeRowIndices[Math.max(0, pos - 1)] ?? i;
        e.preventDefault();
        break;
      }
      case 'ArrowDown':
      case 'Enter': {
        const pos = activeRowIndices.indexOf(i);
        nextI = activeRowIndices[Math.min(activeRowIndices.length - 1, pos + 1)] ?? i;
        e.preventDefault();
        break;
      }
      // Excel-style: <input type="number"> reports selectionStart as null, so
      // the old caret-position checks never fired. Left/Right always move
      // a cell (the value is selected on arrival, so typing overwrites it).
      case 'ArrowLeft':
        if ((e.target as HTMLInputElement).selectionStart === 0) {
          // j is an absolute zoneLabels index, but only activeZoneIndices
          // columns are actually rendered — step to the previous VISIBLE
          // column, not just j-1 (which could land on a hidden one).
          const posL = activeZoneIndices.indexOf(j);
          nextJ = activeZoneIndices[Math.max(0, posL - 1)] ?? j;
          e.preventDefault();
        }
        break;
      case 'ArrowRight':
        if ((e.target as HTMLInputElement).selectionStart === (e.target as HTMLInputElement).value.length) {
          const posR = activeZoneIndices.indexOf(j);
          nextJ = activeZoneIndices[Math.min(activeZoneIndices.length - 1, posR + 1)] ?? j;
          e.preventDefault();
        }
        break;
      default:
        return;
    }

    if (inputRefs.current[nextI]?.[nextJ]) {
      inputRefs.current[nextI][nextJ]?.focus();
      inputRefs.current[nextI][nextJ]?.select();
    }
  };

  const parsePastedData = useCallback((text: string): { data: number[][], error: string | null } => {
    const rawLines = text.trim().split(/\r?\n/).filter(line => line.trim());

    if (rawLines.length === 0) {
      return { data: [], error: "No data found" };
    }

    const delimiter = rawLines[0].includes('\t') ? '\t' : ',';

    // Trim trailing empty cells only (a common Excel artifact from selecting
    // one extra blank column/row when copying) — never interior ones, since
    // an interior blank cell legitimately means "0", not "not pasted".
    const splitLine = (line: string) => {
      const cells = line.split(delimiter).map(c => c.trim());
      while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
      return cells;
    };
    let rows = rawLines.map(splitLine).filter(r => r.length > 0);

    // Detect a genuine header ROW by whether most of its cells fail to parse
    // as numbers — NOT by checking only whether row 0's first cell looks like
    // a zone name. The old check treated ANY row starting with a real zone
    // label as a header, which is exactly the normal shape of a matrix
    // copied out of Excel WITH row labels but no header row — it silently
    // dropped the first real data row every time, producing a row-count
    // mismatch (and via startCol on every row, corrupted the rest too).
    const isHeaderRow = (cells: string[]) => {
      const rest = cells.length > 1 ? cells.slice(1) : cells;
      const numericCount = rest.filter(c => c !== '' && !isNaN(parseFloat(c))).length;
      return numericCount < rest.length / 2;
    };
    if (rows.length > 0 && isHeaderRow(rows[0])) {
      rows = rows.slice(1);
    }

    // Strip a leading row-label cell PER ROW, independently, instead of one
    // blanket hasHeaders decision applied to every row — a cell that doesn't
    // parse as a number is a zone name, not a rate, regardless of what row
    // 0 looked like.
    const parsedData: number[][] = rows.map(cells => {
      const startCol = cells.length > 0 && isNaN(parseFloat(cells[0])) ? 1 : 0;
      const row: number[] = [];
      for (let j = startCol; j < cells.length; j++) {
        const val = parseFloat(cells[j]);
        row.push(isNaN(val) ? 0 : Math.min(Math.max(val, 0), CELL_MAX));
      }
      return row;
    });

    const expectedRows = zoneLabels.length;
    const expectedCols = zoneLabels.length;

    if (parsedData.length !== expectedRows) {
      return {
        data: parsedData,
        error: `Row count mismatch: got ${parsedData.length} rows, expected ${expectedRows} (${zoneLabels.join(', ')})`
      };
    }

    for (let i = 0; i < parsedData.length; i++) {
      if (parsedData[i].length !== expectedCols) {
        return {
          data: parsedData,
          error: `Column count mismatch in row ${i + 1}: got ${parsedData[i].length} columns, expected ${expectedCols}`
        };
      }
    }

    return { data: parsedData, error: null };
  }, [zoneLabels]);

  const handlePasteChange = (text: string) => {
    setPasteData(text);
    if (text.trim()) {
      const { data, error } = parsePastedData(text);
      setPasteError(error);
      setPastePreview(data.length > 0 ? data : null);
    } else {
      setPasteError(null);
      setPastePreview(null);
    }
  };

  const applyBulkPaste = () => {
    if (pastePreview && !pasteError) {
      onRatesChange(pastePreview);
      toast.success("Rates updated successfully!");
      setShowBulkPaste(false);
      setPasteData("");
      setPastePreview(null);
    }
  };

  const clearAllRates = () => {
    const cleared = zoneLabels.map(() => zoneLabels.map(() => 0));
    const before = zoneRates.map(r => [...r]);
    onRatesChange(cleared);
    toast((t) => (
      <span className="flex items-center gap-3 text-sm">
        All rates cleared
        <button type="button" className="rounded-md bg-slate-900 px-2 py-1 text-xs font-semibold text-white" onClick={() => { onRatesChange(before); toast.dismiss(t.id); }}>Undo</button>
      </span>
    ), { duration: 10000 });
  };

  const copyRatesToClipboard = () => {
    const header = ["From \\ To", ...zoneLabels].join('\t');
    const rows = zoneRates.map((row, i) => [zoneLabels[i], ...row].join('\t'));
    const text = [header, ...rows].join('\n');
    navigator.clipboard.writeText(text);
    toast.success("Rates copied to clipboard");
  };

  if (zoneLabels.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        <AlertCircle className="mx-auto mb-2" size={24} />
        <p>No zones configured. Please set up zones first.</p>
      </div>
    );
  }

  // Ensure inputRefs matches dimensions
  if (inputRefs.current.length !== zoneLabels.length) {
    inputRefs.current = Array(zoneLabels.length).fill(null).map(() => Array(zoneLabels.length).fill(null));
  }

  return (
    <div
      className={expanded ? 'fixed inset-0 z-[60] bg-white dark:bg-[#08141f] p-4 sm:p-6 overflow-auto space-y-3' : 'space-y-2'}
      style={expanded ? expandedPin : undefined}
    >
      {/* Heading, one line about the zones, and every table action under one menu */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {title && (
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={18} className="text-blue-600 flex-shrink-0" />
              <h2 className="text-base font-semibold text-slate-800 dark:text-white">{cardView ? <>Rates from {zoneLabels[cardRow]}, ₹ per kg</> : title}</h2>
            </div>
          )}
        </div>
        <div className="relative flex-shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(o => !o)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Actions <ChevronDown size={14} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
              <div role="menu" className="absolute right-0 z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg" onClick={() => setMenuOpen(false)}>
                {(cardView || (showGrid && cardRow >= 0)) && (
                  <button type="button" role="menuitem" onClick={() => setShowGrid(g => !g)} className={MENU_ITEM}>
                    <Table2 size={14} /> {showGrid ? 'Show simple list' : 'Show full table'}
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => setExpanded(!expanded)} className={MENU_ITEM}>
                  {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {expanded ? 'Close full page' : 'Full page'}
                </button>
                <button type="button" role="menuitem" onClick={() => setShowBulkPaste(true)} className={MENU_ITEM}>
                  <Upload size={14} /> Bulk paste from Excel
                </button>
                <button type="button" role="menuitem" onClick={copyRatesToClipboard} className={MENU_ITEM}>
                  <Copy size={14} /> Copy all rates
                </button>
                <button type="button" role="menuitem" onClick={clearAllRates} className={MENU_ITEM}>
                  <Trash2 size={14} /> Clear all rates
                </button>
                {(cardView ? activeZoneIndices.filter(i => i !== cardRow) : hiddenRowIndices).length > 0 && (
                  <div className="mt-1 border-t border-slate-100 px-3 pt-2 pb-1" onClick={e => e.stopPropagation()}>
                    <label className="flex items-center gap-1.5 text-xs text-slate-500"><Plus size={12} /> Also pick up from</label>
                    <select
                      value=""
                      onChange={(e) => {
                        const i = Number(e.target.value);
                        if (e.target.value === '' || Number.isNaN(i)) return;
                        setConfirmedRows(prev => new Set(prev).add(i));
                        setMenuOpen(false);
                        setTimeout(() => inputRefs.current[i]?.find(el => el)?.focus(), 0);
                      }}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-sm"
                      aria-label="Also pick up from another zone"
                    >
                      <option value="">Choose a zone…</option>
                      {(cardView ? activeZoneIndices.filter(i => i !== cardRow) : hiddenRowIndices).map(i => <option key={i} value={i}>{zoneLabels[i]}</option>)}
                    </select>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {startsElsewhere && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertCircle size={15} className="flex-shrink-0" />
          <span>Your rates start from <b>{zoneLabels[cardRow]}</b> but your pickup pincode is in <b>{originZone}</b>. Do you pick up from {zoneLabels[cardRow]}?</span>
          <button type="button" onClick={() => setMismatchOk(true)} className="font-semibold underline">Yes</button>
          {onChangePickup && <button type="button" onClick={onChangePickup} className="font-semibold underline">Change pincode</button>}
        </div>
      )}

      {/* Bulk Paste popup — anchored near the top of the viewport, capped to
          what the screen can show, with its own scroll so it never grows the
          page's scroll area. */}
      {showBulkPaste && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-12 bg-black/50 backdrop-blur-sm overflow-y-auto"
          onClick={() => setShowBulkPaste(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between p-4 border-b border-slate-100 flex-shrink-0">
              <div>
                <h3 className="font-semibold text-slate-800">Bulk Paste Data</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Paste your rate matrix directly from Excel or any spreadsheet.
                  Supports tab-separated or comma-separated values.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkPaste(false)}
                className="p-1 hover:bg-slate-100 rounded flex-shrink-0"
              >
                <X size={18} className="text-slate-500" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-4 space-y-4">
              <div className="bg-slate-100 rounded-lg p-3 text-sm">
                <p className="font-medium text-slate-700 mb-2">Expected format ({zoneLabels.length}x{zoneLabels.length} matrix):</p>
                <div className="overflow-x-auto">
                  <table className="text-xs font-mono">
                    <thead>
                      <tr>
                        <td className="px-2 py-1 text-slate-400">From\To</td>
                        {zoneLabels.map(z => (
                          <td key={z} className="px-2 py-1 text-slate-500 font-semibold">{z}</td>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {zoneLabels.slice(0, 3).map((from, i) => (
                        <tr key={from}>
                          <td className="px-2 py-1 text-slate-500 font-semibold">{from}</td>
                          {zoneLabels.map((_, j) => (
                            <td key={j} className="px-2 py-1 text-slate-400">XX.XX</td>
                          ))}
                        </tr>
                      ))}
                      {zoneLabels.length > 3 && (
                        <tr>
                          <td className="px-2 py-1 text-slate-400">...</td>
                          {zoneLabels.map((_, j) => (
                            <td key={j} className="px-2 py-1 text-slate-400">...</td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-slate-500">
                  Headers (zone names) are optional - just paste the numbers if your data doesn't have them.
                </p>
              </div>

              <textarea
                value={pasteData}
                onChange={(e) => handlePasteChange(e.target.value)}
                placeholder="Paste your data here...&#10;&#10;Example (tab-separated):&#10;7.80	9.10	9.50&#10;9.10	9.74	9.40&#10;9.50	9.40	10.79"
                className="w-full h-40 p-3 border border-slate-300 rounded-lg font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              {pasteError && (
                <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-700">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">Warning</p>
                    <p className="text-sm">{pasteError}</p>
                  </div>
                </div>
              )}

              {pastePreview && !pasteError && (
                <div className="flex items-start gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-700">
                  <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">Preview looks good!</p>
                    <p className="text-sm">
                      {pastePreview.length} rows × {pastePreview[0]?.length || 0} columns detected
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 p-4 border-t border-slate-100 flex-shrink-0">
              <button
                type="button"
                onClick={applyBulkPaste}
                disabled={!pastePreview || !!pasteError}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                Apply Data
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteData("");
                  setPastePreview(null);
                  setPasteError(null);
                }}
                className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-medium hover:bg-slate-300 transition"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingRow !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setPendingRow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-2 text-amber-600">
              <AlertCircle size={22} />
              <h3 className="text-lg font-bold text-slate-900">Do you also pick up from {zoneLabels[pendingRow]}?</h3>
            </div>
            <p className="text-sm text-slate-600 mb-5">
              Your rate card only had rates for one starting zone. Only continue if you also send
              shipments <b>from {zoneLabels[pendingRow]}</b> to other zones.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={confirmPendingRow}
                className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition"
              >
                Yes, I serve from {zoneLabels[pendingRow]}
              </button>
              <button
                type="button"
                onClick={() => setPendingRow(null)}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-lg font-semibold hover:bg-slate-200 transition"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}

      {cardView ? (
        // One table: a column per destination zone. On a phone the same cells stack into one row per zone.
        <div className="flex flex-col divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 sm:flex-row sm:divide-x sm:divide-y-0 sm:overflow-x-auto dark:divide-[#1d3f5c] dark:border-[#1d3f5c]">
          <div aria-hidden="true" className="hidden flex-none bg-slate-50 text-xs font-semibold text-slate-500 sm:block dark:bg-white/5">
            <div className="flex h-9 items-center border-b border-slate-200 px-3 dark:border-[#1d3f5c]">To</div>
            <div className="flex h-12 items-center px-3">₹ per kg</div>
            {pincodeData.length > 0 && <button type="button" aria-expanded={showCounts} onClick={() => setShowCounts(o => !o)} className="flex h-7 w-full items-center gap-1 whitespace-nowrap border-t border-slate-200 px-3 hover:text-slate-900 dark:border-[#1d3f5c] dark:hover:text-white">Pincodes & ODA <ChevronDown size={13} className={showCounts ? 'rotate-180' : ''} /></button>}
            {pincodeData.length > 0 && showCounts && <><div className="flex h-7 items-center border-t border-slate-200 px-3 font-normal dark:border-[#1d3f5c]">Pincodes</div><div className="flex h-7 items-center whitespace-nowrap border-t border-slate-200 px-3 font-normal dark:border-[#1d3f5c]">ODA (extra charge)</div></>}
          </div>
          {activeZoneIndices.map(j => {
            const val = zoneRates[cardRow][j];
            const { pins, oda } = countFor(zoneLabels[j]);
            return (
              <label key={zoneLabels[j]} className="flex items-center gap-2 px-3 py-1 sm:min-w-[84px] sm:flex-1 sm:flex-col sm:gap-0 sm:p-0 sm:text-center">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-600 sm:flex sm:h-9 sm:w-full sm:flex-none sm:items-center sm:justify-center sm:border-b sm:border-slate-200 sm:bg-slate-50 dark:text-[#a6c1db] dark:sm:border-[#1d3f5c] dark:sm:bg-white/5" title={zoneLabels[j]}>{zoneLabels[j]}</span>
                <input
                  ref={el => {
                    if (!inputRefs.current[cardRow]) inputRefs.current[cardRow] = [];
                    inputRefs.current[cardRow][j] = el;
                  }}
                  aria-label={`Rate from ${zoneLabels[cardRow]} to ${zoneLabels[j]}`}
                  type="number"
                  step="0.01"
                  min={0}
                  max={CELL_MAX}
                  placeholder="—"
                  value={val || ''}
                  onChange={(e) => handleCellChange(cardRow, j, e.target.valueAsNumber || 0)}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    // One row of destinations: Enter and the arrows move across, not up or down.
                    const step = e.key === 'Enter' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                    if (!step) return;
                    e.preventDefault();
                    inputRefs.current[cardRow]?.[activeZoneIndices[activeZoneIndices.indexOf(j) + step]]?.focus();
                  }}
                  className={`h-10 w-20 rounded-md border border-slate-300 text-center text-xl font-bold tabular-nums text-slate-900 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:m-1 sm:w-[calc(100%-0.5rem)] dark:border-[#1d3f5c] dark:text-white ${val ? 'bg-white dark:bg-transparent' : 'bg-amber-50 dark:bg-amber-900/20'}`}
                />
                {pincodeData.length > 0 && <span aria-hidden="true" className="hidden h-7 w-full border-t border-slate-200 sm:block dark:border-[#1d3f5c]" />}
                {pincodeData.length > 0 && showCounts && <>
                  <span className="w-16 text-right text-xs tabular-nums text-slate-500 sm:flex sm:h-7 sm:w-full sm:items-center sm:justify-center sm:border-t sm:border-slate-200 dark:sm:border-[#1d3f5c]">{pins.toLocaleString('en-IN')}<span className="sm:hidden"> pins</span></span>
                  <span className="w-16 text-right text-xs tabular-nums text-slate-500 sm:flex sm:h-7 sm:w-full sm:items-center sm:justify-center sm:border-t sm:border-slate-200 dark:sm:border-[#1d3f5c]">{oda.toLocaleString('en-IN')}<span className="sm:hidden"> ODA</span></span>
                </>}
              </label>
            );
          })}
          {pincodeData.length > 0 && <button type="button" aria-expanded={showCounts} onClick={() => setShowCounts(o => !o)} className="px-3 py-2 text-left text-xs font-semibold text-slate-600 underline sm:hidden dark:text-[#a6c1db]">{showCounts ? 'Hide' : 'Show'} pincodes & ODA</button>}
        </div>
      ) : (
        <>
      <p className="mb-1.5 text-[12px] text-slate-500">
        Each <b>row</b> is where you pick up from. Each <b>column</b> is where you deliver to. Type the rate in <b>₹ per kg</b>.
      </p>
      {/* Matrix Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        {/* A minimum width per zone column, so a rate like 13.25 is never cut off; a wide matrix scrolls sideways instead. */}
        <table className="w-full text-base border-collapse table-fixed" style={{ minWidth: 150 + activeZoneIndices.length * (expanded ? 120 : 100) }}>
          <colgroup>
            <col style={{ width: 150 }} />
            {activeZoneIndices.map(j => <col key={zoneLabels[j]} />)}
          </colgroup>
          <thead className="bg-slate-100">
            <tr className="sticky top-0 z-20 bg-slate-100">
              <th className="p-2 font-semibold text-slate-600 text-left border-r border-slate-200 sticky left-0 bg-slate-100 z-10 leading-tight">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">Pick up from ↓</span>
                <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">Deliver to →</span>
              </th>
              {activeZoneIndices.map(j => (
                <th
                  key={zoneLabels[j]}
                  className="p-1.5 text-center text-[13px] font-semibold leading-tight text-slate-700 border-r border-slate-200 last:border-r-0 break-words"
                  title={`Deliver to ${zoneLabels[j]}`}
                >
                  {zoneLabels[j]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white">
            {activeRowIndices.map(i => {
              const row = zoneRates[i];
              return (
              <tr key={i} className="border-t border-slate-200">
                <td className="p-2 font-semibold text-slate-700 bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="break-words text-[13px] leading-tight" title={`Pick up from ${zoneLabels[i]}`}>{zoneLabels[i]}</span>
                    {onRemoveZone && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove zone "${zoneLabels[i]}"? This deletes its rates in both directions.`)) {
                            onRemoveZone(i);
                          }
                        }}
                        className="ml-auto flex-shrink-0 text-slate-300 hover:text-red-500 transition-colors"
                        aria-label={`Remove zone ${zoneLabels[i]}`}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </td>
                {activeZoneIndices.map(j => {
                  const val = row[j];
                  return (
                  <td
                    key={j}
                    className={`p-0.5 border-r border-slate-100 last:border-r-0 ${
                      i === j ? 'bg-slate-50' : ''
                    }`}
                  >
                    <input
                      ref={el => {
                        if (!inputRefs.current[i]) inputRefs.current[i] = [];
                        inputRefs.current[i][j] = el;
                      }}
                      type="number"
                      step="0.01"
                      min={0}
                      max={CELL_MAX}
                      value={val || ''}
                      onChange={(e) => handleCellChange(i, j, e.target.valueAsNumber || 0)}
                      onKeyDown={(e) => handleKeyDown(i, j, e)}
                      onFocus={(e) => {
                        if (!val && rowNeedsConfirm(i)) {
                          e.target.blur();
                          setPendingRow(i);
                          return;
                        }
                        e.target.select();
                      }}
                      className={`w-full py-2 px-1 text-center text-base font-medium rounded border transition-colors
                        ${val ? 'bg-white border-slate-200' : 'bg-slate-50 border-transparent'}
                        hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none
                        ${i === j ? 'bg-slate-100' : ''}
                      `}
                    />
                  </td>
                  );
                })}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
  );
}

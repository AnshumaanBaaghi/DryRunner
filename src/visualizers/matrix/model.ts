/**
 * Pure per-step model of the matrix view (testable without WebGL). Per cell (row-major): value text, tile color,
 * label color and raise — numbers on a heat scale (dark blue → cyan) over the values the matrix holds in the
 * whole trace, standing raised by value; other values flat. Cells read in the last few steps keep a fading
 * violet tint (a scan along a row shows as a sweep); the current (row, col) cell is amber and its row and
 * column a little brighter. Plus this step's reads and writes (stepping back: the undone step's) and the focus.
 */
import type { Timeline } from '../../engine/timeline/types';
import { deref, primitive } from '../../engine/timeline/values';
import type { V } from '../../engine/types/values';
import type { Highlight } from '../../scene/anim';
import { COLORS } from '../../scene/primitives/materials';
import { cached, cellKey, cellText, deltaText, EMPTY, mixHex, readCells, rowsAt, writtenCell, type Cache, type Cell } from '../dp1d/table';
import { heatColor, OTHER } from '../dp2d/model';
import { cursorCell, type MatrixBindings } from './detect';

export const CELL = 0.9;
export const GAP = 0.08;
/** raise of the lowest and the highest value */
export const MIN_RAISE = 0.06;
export const MAX_RAISE = 0.8;
/** steps a read cell keeps its fading tint */
export const TRAIL = 6;
const TRAIL_TINT = 0.55;
const LINE_TINT = 0.12;
/** heat above which a label turns dark */
const LIGHT = 0.6;

export interface MatrixModel {
  exists: boolean;
  rows: number;
  cols: number;
  /** row-major, rows × cols */
  text: string[];
  color: string[];
  ink: string[];
  raise: number[];
  /** the cell named by the (row, col) variables, while inside the matrix */
  current: Cell | null;
  /** cells read this step */
  read: Cell[];
  /** cells written this step, with "old → new" */
  written: (Cell & { text: string })[];
  focus: Cell | null;
}

interface Info {
  /** read cells per step */
  reads: Map<number, Cell[]>;
  /** steps that read or wrote cells, ascending (the focus holds still in between) */
  active: { step: number; cell: Cell }[];
  /** heat range over the numbers the matrix holds at its creation, at the end and in every write */
  lo: number;
  hi: number;
}

const infoCache: Cache<Info> = new WeakMap();

const numberOf = (tl: Timeline, v: V | undefined): number | null => {
  const p = primitive(tl, v);
  return typeof p.value === 'number' && Number.isFinite(p.value) ? p.value : null;
};

function infoOf(tl: Timeline, b: MatrixBindings): Info {
  return cached(infoCache, tl, String(b.objId), () => {
    const reads = new Map<number, Cell[]>();
    const active: Info['active'] = [];
    let lo = Infinity;
    let hi = -Infinity;
    const see = (v: V | undefined) => {
      const n = numberOf(tl, v);
      if (n !== null) {
        lo = Math.min(lo, n);
        hi = Math.max(hi, n);
      }
    };
    let created = -1;
    for (let s = 0; s < tl.diffs.length; s++) {
      const rows = rowsAt(tl, b.objId, s);
      if (!rows.size) continue;
      if (created < 0) created = s;
      const writes = tl.diffs[s].heap.flatMap((h) => {
        const cell = writtenCell(h, rows);
        if (cell) see(h.value);
        return cell ? [cell] : [];
      });
      const cells = readCells(tl.diffs[s].reads, rows, writes);
      if (cells.length) reads.set(s, cells);
      const first = writes[0] ?? cells[0];
      if (first) active.push({ step: s, cell: first });
    }
    for (const s of [created, tl.snapshots.length - 1]) {
      const snap = tl.snapshots[s];
      if (!snap) continue;
      for (const row of snap.heap.get(b.objId)?.elems ?? []) for (const v of deref(snap, row)?.elems ?? []) see(v);
    }
    return { reads, active, lo: Number.isFinite(lo) ? lo : 0, hi: Number.isFinite(hi) ? hi : 0 };
  });
}

/** The (row, col) the code works on at step i (see `cursorCell`). */
export const currentCell = (tl: Timeline, b: MatrixBindings, i: number): Cell | null => (b.cursor ? cursorCell(tl, b.cursor, b, i) : null);

/** Index of the last element with step ≤ i (-1 if none). */
function lastAtOrBefore(list: readonly { step: number }[], i: number): number {
  let lo = 0;
  let hi = list.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].step <= i) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export function buildMatrixModel(tl: Timeline, i: number, b: MatrixBindings, hl: Highlight | null): MatrixModel {
  const snap = tl.snapshots[i];
  const info = infoOf(tl, b);
  const outer = snap.heap.get(b.objId)?.elems;
  const current = outer ? currentCell(tl, b, i) : null;
  // stepping back, the highlighted step is the one just undone
  const hs = hl ? Math.min(hl.reversed ? i + 1 : i, tl.steps.length - 1) : -1;
  const read = hs < 0 ? [] : info.reads.get(hs) ?? [];
  const rows = hs < 0 ? new Map() : rowsAt(tl, b.objId, hs);
  const written = hs < 0 ? [] : tl.diffs[hs].heap.flatMap((h) => {
    const cell = writtenCell(h, rows);
    return cell ? [{ ...cell, text: deltaText(tl, tl.snapshots[hs], h, Boolean(hl?.reversed)) }] : [];
  });
  // reads of the last TRAIL steps, the newest strongest
  const age = new Map<string, number>();
  for (let k = TRAIL - 1; k >= 0; k--) for (const c of info.reads.get(i - k) ?? []) age.set(cellKey(c), k);
  const span = info.hi - info.lo;
  const text: string[] = [];
  const color: string[] = [];
  const ink: string[] = [];
  const raise: number[] = [];
  for (let r = 0; r < b.rows; r++) {
    const row = deref(snap, outer?.get(r))?.elems;
    for (let c = 0; c < b.cols; c++) {
      const v = row?.get(c);
      if (v === undefined) {
        text.push('');
        color.push(EMPTY);
        ink.push(COLORS.inkFaint);
        raise.push(0);
        continue;
      }
      const n = numberOf(tl, v);
      const t = n === null ? 0 : span > 0 ? (n - info.lo) / span : 0.5;
      let tile = b.numeric && n !== null ? heatColor(t) : OTHER;
      let dark = b.numeric && n !== null && t > LIGHT;
      const a = age.get(cellKey({ r, c }));
      if (a !== undefined) tile = mixHex(tile, COLORS.frontier, TRAIL_TINT * (1 - a / TRAIL));
      if (current && (current.r === r || current.c === c)) tile = mixHex(tile, '#ffffff', LINE_TINT);
      if (current && current.r === r && current.c === c) {
        tile = COLORS.current;
        dark = true;
      }
      text.push(cellText(tl, snap, v));
      color.push(tile);
      ink.push(dark ? COLORS.bg : COLORS.ink);
      raise.push(b.numeric && n !== null ? MIN_RAISE + (MAX_RAISE - MIN_RAISE) * t : 0);
    }
  }
  const last = info.active[lastAtOrBefore(info.active, i)];
  const focus = current ?? written[0] ?? read[0] ?? last?.cell ?? null;
  return {
    exists: outer !== undefined,
    rows: b.rows,
    cols: b.cols,
    text,
    color,
    ink,
    raise,
    current,
    read,
    written,
    focus: focus ? { r: focus.r, c: focus.c } : null,
  };
}

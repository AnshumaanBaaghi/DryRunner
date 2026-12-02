/**
 * Matrices: a 2D array of plain values (numbers, strings, booleans) the program reads at several cells, by
 * loops or recursion, that no more specific view draws — a DP table filled in loop order (dp2d), a grid walked
 * cell to cell (gridGraph), a backtracking board, an adjacency matrix (graph) all score higher and claim it
 * first. Lists of pairs (`[start, end]`, two columns) stay arrays. The cell being worked on is named by the
 * index variables the source uses most as `grid[row][col]` (`grid[r + 1][c]` counts as `r`, `c`): by name, so
 * the running function's own `row` / `col` (a loop's, a recursive call's parameters) name it at every step.
 */
import type { TraceAnalysis } from '../../engine/detect/analysis';
import { varKey, type VarRef } from '../../engine/detect/track';
import { visibleVars } from '../../engine/timeline/scope';
import type { FrameSnap, Timeline } from '../../engine/timeline/types';
import { deref, primitive } from '../../engine/timeline/values';
import type { ObjId } from '../../engine/types/values';
import { fillStats, isDpFill, readCells, rowsAt, tableVar, varsOf, type Cell } from '../dp1d/table';
import { tableShape, writeSteps2d } from '../dp2d/detect';
import { holdsValues } from '../gridGraph/detect';
import type { DetectContext, Detection } from '../types';

export interface MatrixBindings {
  grid: VarRef;
  /** the outer array */
  objId: ObjId;
  /** largest size in the trace (a stable board) */
  rows: number;
  cols: number;
  /** every cell holds a finite number: cells stand raised by value */
  numeric: boolean;
  /** names of the index variables naming the cell being worked on (`grid[row][col]`) */
  cursor?: Cursor;
}

export interface Cursor {
  row: string;
  col: string;
}

export const MATRIX_SCORE = 0.7;
const MIN_ROWS = 2;
const MIN_COLS = 3;
/** distinct cells read */
const MIN_READ = 4;
/** `grid[row][col]` name pairs compared, and steps sampled to compare them */
const MAX_CURSORS = 4;
const MAX_SAMPLES = 2000;

/** Steps reading the matrix and the cells each read. */
function readSteps(tl: Timeline, objId: ObjId, from: number): { step: number; cells: Cell[] }[] {
  const out: { step: number; cells: Cell[] }[] = [];
  for (let s = from; s < tl.diffs.length; s++) {
    const reads = tl.diffs[s].reads;
    if (!reads.length) continue;
    const cells = readCells(reads, rowsAt(tl, objId, s), []);
    if (cells.length) out.push({ step: s, cells });
  }
  return out;
}

/** Every cell a finite number at the start and the end of the run. */
function allNumbers(tl: Timeline, objId: ObjId, steps: number[]): boolean {
  return steps.every((s) => {
    const snap = tl.snapshots[s];
    for (const row of snap.heap.get(objId)?.elems ?? []) {
      for (const v of deref(snap, row)?.elems ?? []) {
        const p = primitive(tl, v);
        if (typeof p.value !== 'number' || !Number.isFinite(p.value)) return false;
      }
    }
    return true;
  });
}

/**
 * The (row, col) the cursor names at step i: its variables in the innermost running function that sees both (a
 * loop's `row` / `col`, a recursive call's own parameters), when they name a cell.
 */
export function cursorCell(tl: Timeline, cursor: Cursor, shape: { rows: number; cols: number }, i: number): Cell | null {
  const frames = tl.snapshots[i]?.frames;
  for (let k = (frames?.size ?? 0) - 1; k >= 0; k--) {
    const vars = visibleVars(tl, frames!.get(k) as FrameSnap);
    const r = vars.findLast((v) => v.name === cursor.row)?.slot.v;
    const c = vars.findLast((v) => v.name === cursor.col)?.slot.v;
    if (r === undefined || c === undefined) continue;
    const ok = typeof r === 'number' && typeof c === 'number' && Number.isInteger(r) && Number.isInteger(c);
    return ok && r >= 0 && c >= 0 && r < shape.rows && c < shape.cols ? { r, c } : null;
  }
  return null;
}

/**
 * Of the `grid[row][col]` index names used on the matrix's variables, the pair naming a cell at the most steps
 * (the outer loop's `row` / `col` outlast an inner loop's `i`); then the most used, then the first used.
 */
function cursorOf(tl: Timeline, a: TraceAnalysis, objId: ObjId, shape: { rows: number; cols: number }): Cursor | undefined {
  const names = new Set(varsOf(a, objId).map((v) => v.ref.name));
  const counts = new Map<string, Cursor & { n: number }>();
  for (const u of tl.meta.analysis.cellUsage) {
    if (!names.has(u.object) || u.row === u.col) continue;
    const key = `${u.row}|${u.col}`;
    const hit = counts.get(key) ?? counts.set(key, { row: u.row, col: u.col, n: 0 }).get(key)!;
    hit.n += 1;
  }
  const options = [...counts.values()].sort((x, y) => y.n - x.n).slice(0, MAX_CURSORS);
  if (options.length < 2) return options[0] && { row: options[0].row, col: options[0].col };
  const every = Math.max(1, Math.ceil(tl.steps.length / MAX_SAMPLES));
  let best: { cursor: Cursor; steps: number } | undefined;
  for (const o of options) {
    let steps = 0;
    for (let i = 0; i < tl.steps.length; i += every) if (cursorCell(tl, o, shape, i)) steps += 1;
    if (!best || steps > best.steps) best = { cursor: { row: o.row, col: o.col }, steps };
  }
  return best?.cursor;
}

export function detectMatrix(ctx: DetectContext): Detection<MatrixBindings>[] {
  const { tl, analysis: a } = ctx;
  const out: Detection<MatrixBindings>[] = [];
  for (const o of a.objects.values()) {
    if (o.kind !== 'array' || !o.nested || o.reads < MIN_READ || !holdsValues(tl, o.id)) continue;
    const shape = tableShape(tl, o.id);
    if (shape.rows < MIN_ROWS || shape.cols < MIN_COLS || isDpFill(fillStats(writeSteps2d(tl, o.id)), MIN_READ)) continue;
    const steps = readSteps(tl, o.id, o.allocStep);
    if (new Set(steps.flatMap((s) => s.cells.map((c) => `${c.r}:${c.c}`))).size < MIN_READ) continue;
    const grid = tableVar(a, o.id, new Set());
    if (!grid) continue;
    const cursor = cursorOf(tl, a, o.id, shape);
    const claims = [`obj:${o.id}`, ...shape.rowIds.map((id) => `obj:${id}`), ...varsOf(a, o.id).map((v) => varKey(v.ref))];
    out.push({
      vizId: 'matrix',
      key: `matrix:obj:${o.id}`,
      title: grid.name,
      score: MATRIX_SCORE,
      role: 'primary',
      claims: [...new Set(claims)],
      bindings: {
        grid, objId: o.id, rows: shape.rows, cols: shape.cols,
        numeric: allNumbers(tl, o.id, [o.allocStep, tl.snapshots.length - 1]),
        ...(cursor && { cursor }),
      },
    });
  }
  return out;
}

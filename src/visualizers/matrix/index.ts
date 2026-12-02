/** Matrix visualizer (2D arrays of values a program reads: height maps, boards, cost grids): detection, HUD lines and the (lazily loaded) 3D view. */
import { lazy } from 'react';
import type { Timeline } from '../../engine/timeline/types';
import { deref, previewValue } from '../../engine/timeline/values';
import { readCells, rowsAt, writtenCell, type Cell } from '../dp1d/table';
import type { Detection, Visualizer } from '../types';
import { detectMatrix, type MatrixBindings } from './detect';

const MatrixView = lazy(() => import('./MatrixView').then((m) => ({ default: m.MatrixView })));
/** cells named in one HUD line */
const MAX_NAMED = 3;

/** HUD lines: the cells read (`read heightMap[1][0] = 3, heightMap[1][2] = 1`) and the cells written. */
function describe(tl: Timeline, i: number, d: Detection<MatrixBindings>): string[] {
  const diff = tl.diffs[i];
  if (!diff || i === 0) return [];
  const b = d.bindings;
  const snap = tl.snapshots[i];
  const rows = rowsAt(tl, b.objId, i);
  if (!rows.size) return [];
  const valueOf = (c: Cell) => previewValue(tl, snap, deref(snap, snap.heap.get(b.objId)?.elems?.get(c.r))?.elems?.get(c.c), { maxString: 12 });
  const at = (c: Cell) => `${b.grid.name}[${c.r}][${c.c}]`;
  const out: string[] = [];
  const writes = diff.heap.flatMap((h) => {
    const cell = writtenCell(h, rows);
    return cell ? [cell] : [];
  });
  const reads = readCells(diff.reads, rows, writes);
  if (reads.length) {
    const named = reads.slice(0, MAX_NAMED).map((c) => `${at(c)} = ${valueOf(c)}`).join(', ');
    out.push(`read ${named}${reads.length > MAX_NAMED ? ` +${reads.length - MAX_NAMED} more` : ''}`);
  }
  for (const c of writes.slice(0, MAX_NAMED)) out.push(`write ${at(c)} = ${valueOf(c)}`);
  return out;
}

export const matrixVisualizer: Visualizer<MatrixBindings> = {
  id: 'matrix',
  label: 'Grid (2D array)',
  detect: detectMatrix,
  Component: MatrixView,
  describe,
  // seen a little from above, so cells raised by value read as relief
  cameraTilt: 0.3,
};

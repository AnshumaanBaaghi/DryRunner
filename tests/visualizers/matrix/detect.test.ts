/** Matrix detection: 2D arrays of values read by loops or recursion, the (row, col) names, and what is left to other views. */
import { describe, expect, it } from 'vitest';
import { analyzeTrace } from '../../../src/engine/detect/analysis';
import { varKey } from '../../../src/engine/detect/track';
import type { Timeline } from '../../../src/engine/timeline/types';
import { exampleById } from '../../../src/examples';
import { tableShape } from '../../../src/visualizers/dp2d/detect';
import { detectMatrix, MATRIX_SCORE, type MatrixBindings } from '../../../src/visualizers/matrix/detect';
import { detectAll, selectDetections } from '../../../src/visualizers/select';
import type { Detection } from '../../../src/visualizers/types';
import { timelineOf } from '../../helpers/timeline';
import { OBSTACLE_PATH, WORD_SEARCH } from '../gridGraph/cases';
import { INTERVALS, RAIN, SEARCH_2D, STRING_BOARD, TRANSPOSE } from './cases';

async function detect(source: string): Promise<{ tl: Timeline; ds: Detection<MatrixBindings>[] }> {
  const tl = await timelineOf(source);
  return { tl, ds: detectMatrix({ tl, analysis: analyzeTrace(tl) }) };
}

const shown = async (source: string) => selectDetections(detectAll(await timelineOf(source)).all).map((d) => `${d.vizId}:${d.title}:${d.role}`);

describe('matrix detection', () => {
  it('a height map read by loops and a helper: numeric, the outer row / col name the cell worked on', async () => {
    const { tl, ds } = await detect(RAIN);
    expect(ds).toHaveLength(1);
    const [d] = ds;
    expect(d).toMatchObject({ vizId: 'matrix', title: 'heightMap', score: MATRIX_SCORE, role: 'primary' });
    expect(d.bindings).toMatchObject({ rows: 3, cols: 6, numeric: true, cursor: { row: 'row', col: 'col' } });
    const rows = tableShape(tl, d.bindings.objId).rowIds.map((id) => `obj:${id}`);
    expect(d.claims).toEqual(expect.arrayContaining([`obj:${d.bindings.objId}`, ...rows, varKey(d.bindings.grid)]));
    expect(d.claims.some((c) => c.startsWith('fn:'))).toBe(false);
  });

  it('reads walking the matrix with r / c, writes swapping cells, strings read by a recursion', async () => {
    expect((await detect(SEARCH_2D)).ds[0].bindings).toMatchObject({ rows: 4, cols: 4, cursor: { row: 'r', col: 'c' } });
    expect((await detect(TRANSPOSE)).ds[0].bindings).toMatchObject({ rows: 3, cols: 3, numeric: true, cursor: { row: 'i', col: 'j' } });
    expect((await detect(STRING_BOARD)).ds[0].bindings).toMatchObject({ rows: 2, cols: 3, numeric: false, cursor: { row: 'r', col: 'c' } });
  });

  it('leaves lists of pairs, DP tables and boards with views of their own alone', async () => {
    expect((await detect(INTERVALS)).ds).toEqual([]);
    expect((await detect(exampleById('lcs')!.code)).ds).toEqual([]);
    expect((await detect(OBSTACLE_PATH)).ds.map((d) => d.title)).toEqual(['grid']);
  });
});

describe('matrix selection', () => {
  it('the height map is the main view; the arrays and the call stack keep theirs', async () => {
    expect((await shown(RAIN))[0]).toBe('matrix:heightMap:primary');
    expect(await shown(SEARCH_2D)).toEqual(['matrix:matrix:primary']);
  });

  it('grid searches, backtracking boards and DP tables keep their specific views', async () => {
    expect((await shown(OBSTACLE_PATH))[0]).toBe('gridGraph:grid:primary');
    expect((await shown(WORD_SEARCH))[0]).toBe('backtracking:dfs:primary');
    expect((await shown(exampleById('islands')!.code))[0]).toBe('gridGraph:grid:primary');
    expect((await shown(exampleById('knapsack')!.code))[0]).toBe('dp2d:dp:primary');
    expect((await shown(exampleById('n-queens')!.code))[0]).toMatch(/^backtracking:/);
  });
});

/** Matrix model per step: heat and raise by value, the current (row, col), reads, the fading read trail, writes, stepping back. */
import { describe, expect, it } from 'vitest';
import { analyzeTrace } from '../../../src/engine/detect/analysis';
import type { Timeline } from '../../../src/engine/timeline/types';
import type { Highlight } from '../../../src/scene/anim';
import { COLORS } from '../../../src/scene/primitives/materials';
import { EMPTY, mixHex, readCells, rowsAt } from '../../../src/visualizers/dp1d/table';
import { heatColor, OTHER } from '../../../src/visualizers/dp2d/model';
import { matrixVisualizer } from '../../../src/visualizers/matrix';
import { detectMatrix, type MatrixBindings } from '../../../src/visualizers/matrix/detect';
import { buildMatrixModel, MAX_RAISE, MIN_RAISE, TRAIL, type MatrixModel } from '../../../src/visualizers/matrix/model';
import { timelineOf } from '../../helpers/timeline';
import { RAIN, SEARCH_2D, STRING_BOARD, TRANSPOSE } from './cases';

async function setup(source: string): Promise<{ tl: Timeline; b: MatrixBindings }> {
  const tl = await timelineOf(source);
  const [d] = detectMatrix({ tl, analysis: analyzeTrace(tl) });
  return { tl, b: d.bindings };
}

const forward = (tl: Timeline, i: number): Highlight => ({ diff: tl.diffs[i], reversed: false, key: `f${i}` });
const backward = (tl: Timeline, i: number): Highlight => ({ diff: tl.diffs[i + 1], reversed: true, key: `b${i + 1}` });
const at = (tl: Timeline, b: MatrixBindings, i: number) => buildMatrixModel(tl, i, b, forward(tl, i));
const k = (m: MatrixModel, r: number, c: number) => r * m.cols + c;
const cells = (list: { r: number; c: number }[]) => list.map((x) => `${x.r},${x.c}`);

/** Steps reading cells of the matrix. */
function readSteps(tl: Timeline, b: MatrixBindings): number[] {
  return tl.diffs.flatMap((d, s) => (readCells(d.reads, rowsAt(tl, b.objId, s), []).length ? [s] : []));
}

describe('matrix model', () => {
  it('numbers stand raised by value on a heat scale over the whole run; empty before the matrix exists', async () => {
    const { tl, b } = await setup(RAIN);
    expect(at(tl, b, 0)).toMatchObject({ exists: false, current: null });
    expect(at(tl, b, 0).color.every((c) => c === EMPTY)).toBe(true);
    const m = at(tl, b, tl.steps.length - 1);
    expect(m.text).toEqual(['1', '4', '3', '1', '3', '2', '3', '2', '1', '3', '2', '4', '2', '3', '3', '2', '3', '1']);
    // 1 is the lowest value, 4 the highest
    expect([m.raise[k(m, 0, 0)], m.raise[k(m, 0, 1)]]).toEqual([MIN_RAISE, MAX_RAISE]);
    expect([m.color[k(m, 1, 2)], m.color[k(m, 1, 5)]]).toEqual([heatColor(0), heatColor(1)]);
    expect([m.ink[k(m, 1, 2)], m.ink[k(m, 1, 5)]]).toEqual([COLORS.ink, COLORS.bg]);
  });

  it('the cell worked on follows row / col into the helper; its row and column lit, cells read violet', async () => {
    const { tl, b } = await setup(RAIN);
    const s = readSteps(tl, b).find((i) => tl.calls.get(tl.steps[i].callId)?.fnId === tl.meta.fns.find((f) => f.name === 'walls')!.id)!;
    const m = at(tl, b, s);
    expect(m.current).toEqual({ r: 1, c: 1 });
    expect(m.color[k(m, 1, 1)]).toBe(COLORS.current);
    expect(m.read.length).toBeGreaterThan(0);
    expect(m.focus).toEqual({ r: 1, c: 1 });
    // the outer loop moves on: the next cell
    const later = tl.steps.findIndex((_, i) => i > s && at(tl, b, i).current?.c === 2);
    expect(at(tl, b, later).current).toEqual({ r: 1, c: 2 });
  });

  it('cells read keep a violet tint that fades over the next steps', async () => {
    const { tl, b } = await setup(RAIN);
    // the helper's first read beside the current cell: heightMap[1][0]
    const s = readSteps(tl, b).find((i) => cells(at(tl, b, i).read).includes('1,0'))!;
    const colorAt = (i: number) => at(tl, b, i).color[k(at(tl, b, i), 1, 0)];
    const untinted = mixHex(heatColor(2 / 3), '#ffffff', 0.12);
    expect(colorAt(s)).toBe(mixHex(mixHex(heatColor(2 / 3), COLORS.frontier, 0.55), '#ffffff', 0.12));
    expect(colorAt(s + 2)).not.toBe(colorAt(s));
    expect(colorAt(s + 2)).not.toBe(untinted);
    expect(colorAt(s + TRAIL)).toBe(untinted);
    expect(buildMatrixModel(tl, s, b, null).read).toEqual([]);
  });

  it('a swap writes two cells with "old → new"; stepping back flags the undone writes', async () => {
    const { tl, b } = await setup(TRANSPOSE);
    const s = tl.diffs.findIndex((d) => d.heap.some((h) => h.op === 'set'));
    const m = at(tl, b, s);
    expect(m.written).toEqual([{ r: 0, c: 1, text: '2 → 4' }]);
    expect(m.text[k(m, 0, 1)]).toBe('4');
    const back = buildMatrixModel(tl, s - 1, b, backward(tl, s - 1));
    expect(back.written).toEqual([{ r: 0, c: 1, text: '4 → 2' }]);
    expect(back.text[k(back, 0, 1)]).toBe('2');
  });

  it('strings stay flat; the recursion\'s own r / c name the cell', async () => {
    const { tl, b } = await setup(STRING_BOARD);
    const m = at(tl, b, tl.steps.length - 2);
    expect(m.raise.every((x) => x === 0)).toBe(true);
    expect(m.color.filter((c) => c !== COLORS.current).every((c) => c === OTHER || c.startsWith('#'))).toBe(true);
    const fn = tl.meta.fns.find((f) => f.name === 'walk')!.id;
    const call = [...tl.calls.values()].find((x) => x.fnId === fn && x.args[0] === 1 && x.args[1] === 2)!;
    expect(at(tl, b, call.enterStep + 1).current).toEqual({ r: 1, c: 2 });
  });
});

describe('matrix HUD', () => {
  it('names the cells read with their values, and the cells written', async () => {
    const tl = await timelineOf(SEARCH_2D);
    const [d] = matrixVisualizer.detect({ tl, analysis: analyzeTrace(tl) });
    const lines = tl.steps.flatMap((_, i) => matrixVisualizer.describe!(tl, i, d));
    expect(lines[0]).toBe('read matrix[0][3] = 11');
    const tt = await timelineOf(TRANSPOSE);
    const [dt] = matrixVisualizer.detect({ tl: tt, analysis: analyzeTrace(tt) });
    expect(tt.steps.flatMap((_, i) => matrixVisualizer.describe!(tt, i, dt))).toContain('write m[0][1] = 4');
  });
});

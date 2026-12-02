/**
 * A matrix on a Grid2D: numbers on a heat scale standing raised by value (a height map you can read row by
 * row), other values flat. The current (row, col) cell amber with a rim, its row and column headers lit; cells
 * read this step violet rims, the recent reads fading violet; a written cell pulsing orange with "old → new".
 * The composition (headers included) is centered on x = 0 and keeps one size through the trace.
 */
import { useCallback, useMemo } from 'react';
import { useAnimTiming, useHighlight } from '../../scene/anim';
import { useFocusPoint } from '../../scene/focus';
import { useReportSize } from '../../scene/layout';
import { DeltaLabel } from '../../scene/primitives/DeltaLabel';
import { cellPosition, gridSize, type GridGeometry } from '../../scene/primitives/grid';
import { Grid2D, type GridMark } from '../../scene/primitives/Grid2D';
import { Label } from '../../scene/primitives/Label';
import { COLORS } from '../../scene/primitives/materials';
import { EMPTY } from '../dp1d/table';
import type { VizProps } from '../types';
import type { MatrixBindings } from './detect';
import { buildMatrixModel, CELL, GAP, MAX_RAISE } from './model';

type Vec3 = [number, number, number];

const SEP = '\n';
const PITCH = CELL + GAP;
/** room left of the board for the row numbers, above it for the column numbers and the title */
const HEADER_W = PITCH * 1.2;
const COL_HEADER_H = PITCH * 1.05;
const TITLE_H = 0.55;
/** beyond this many rows / columns the headers are left out */
const HEADER_LIMIT = 60;

export function MatrixView({ view, detection }: VizProps<MatrixBindings>) {
  const timing = useAnimTiming();
  const hl = useHighlight(view);
  const b = detection.bindings;
  const m = useMemo(() => buildMatrixModel(view.tl, view.i, b, hl), [view, b, hl]);
  const { rows, cols } = m;
  const geo = useMemo<GridGeometry>(() => ({ rows, cols, cell: CELL, gap: GAP }), [rows, cols]);
  const { w, h } = gridSize(geo);
  const width = HEADER_W + w;
  const height = h + COL_HEADER_H + TITLE_H;
  const gridX = -width / 2 + HEADER_W + w / 2;
  const stepKey = hl?.key ?? String(view.i);
  useReportSize({ w: width + 0.6, h: height, d: 1.4 + (b.numeric ? MAX_RAISE : 0) });

  // keyed by content: Grid2D re-targets its tiles only when a color or a raise actually changes
  const colorKey = m.color.join(SEP);
  const labelKey = m.text.join(SEP);
  const inkKey = m.ink.join(SEP);
  const raiseKey = m.raise.join(SEP);
  const colors = useMemo(() => colorKey.split(SEP), [colorKey]);
  const labels = useMemo(() => labelKey.split(SEP), [labelKey]);
  const inks = useMemo(() => inkKey.split(SEP), [inkKey]);
  const raises = useMemo(() => raiseKey.split(SEP).map(Number), [raiseKey]);
  const colorOf = useCallback((r: number, c: number) => colors[r * cols + c] ?? EMPTY, [colors, cols]);
  const labelOf = useCallback((r: number, c: number) => labels[r * cols + c] ?? '', [labels, cols]);
  const labelColorOf = useCallback((r: number, c: number) => inks[r * cols + c] ?? COLORS.ink, [inks, cols]);
  const raiseOf = useCallback((r: number, c: number) => raises[r * cols + c] ?? 0, [raises, cols]);

  const { current, read, written } = m;
  const marks = useMemo(() => {
    // one rim per cell, the most telling first: written now, current, read now
    const out: GridMark[] = [];
    const seen = new Set<string>();
    const add = (r: number, c: number, color: string, pulseKey?: string) => {
      if (seen.has(`${r}:${c}`)) return;
      seen.add(`${r}:${c}`);
      out.push({ r, c, color, ...(pulseKey && { pulseKey }) });
    };
    for (const x of written) add(x.r, x.c, COLORS.changed, stepKey);
    if (current) add(current.r, current.c, COLORS.current, `${current.r}:${current.c}`);
    for (const x of read) add(x.r, x.c, COLORS.frontier);
    return out;
  }, [written, current, read, stepKey]);

  const at = (r: number, c: number): Vec3 => {
    const [x, y] = cellPosition(geo, r, c);
    return [gridX + x, y, 0];
  };
  useFocusPoint(detection.key, m.exists && m.focus ? at(m.focus.r, m.focus.c) : null, 2, stepKey);
  const headers = m.exists && rows <= HEADER_LIMIT && cols <= HEADER_LIMIT;
  const headerSize = CELL * 0.3;
  const delta = written[0];
  return (
    <group>
      <Label text={`${detection.title} · grid`} position={[-width / 2, height - 0.25, 0]} anchorX="left" size={0.32} color={COLORS.inkDim} />
      {m.exists ? (
        <group position={[gridX, 0, 0]}>
          <Grid2D rows={rows} cols={cols} cell={CELL} gap={GAP} colorOf={colorOf} labelOf={labelOf} labelColorOf={labelColorOf}
            raiseOf={raiseOf} marks={marks} timing={timing} />
        </group>
      ) : (
        <Label text="(not created yet)" position={[0, h / 2, 0]} size={0.28} color={COLORS.inkFaint} />
      )}
      {headers && Array.from({ length: rows }, (_, r) => {
        const [x, y] = at(r, 0);
        return (
          <Label key={`r${r}`} text={String(r)} position={[x - PITCH * 0.85, y, 0]} size={headerSize}
            color={current?.r === r ? COLORS.current : COLORS.inkDim} />
        );
      })}
      {headers && Array.from({ length: cols }, (_, c) => {
        const [x, y] = at(0, c);
        return (
          <Label key={`c${c}`} text={String(c)} position={[x, y + PITCH * 0.8, 0]} size={headerSize}
            color={current?.c === c ? COLORS.current : COLORS.inkDim} />
        );
      })}
      {delta && (() => {
        const [x, y] = at(delta.r, delta.c);
        return <DeltaLabel position={[x + PITCH * 0.75, y + PITCH * 0.7, 0.6 + MAX_RAISE]} text={delta.text} changeKey={stepKey} />;
      })()}
    </group>
  );
}

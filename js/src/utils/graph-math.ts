/**
 * Pure math/geometry helpers for the curve graph.
 * Extracted so they can be unit-tested without a DOM.
 */

import { ControlPoint, type CurvePiece } from './types.js';
import { prepareBrightnessConfig, sampleInterpolatedCurve } from './interpolation.js';

// Graph coordinate system: SVG viewBox with padding for axis labels.
export const PAD_LEFT = 44;
export const PAD_RIGHT = 12;
export const PAD_TOP = 12;
export const PAD_BOTTOM = 36;
export const GRAPH_W = 300;
export const GRAPH_H = 200;
export const VB_W = PAD_LEFT + GRAPH_W + PAD_RIGHT;
export const VB_H = PAD_TOP + GRAPH_H + PAD_BOTTOM;
/** The established editor size; SVG details must retain these proportions. */
export const DEFAULT_GRAPH_MAX_HEIGHT = 320;
/** The editor's height cap. Labels keep their DEFAULT_GRAPH_MAX_HEIGHT size as the plot grows. */
export const EDITOR_GRAPH_MAX_HEIGHT = 520;
/** Share of the visible viewport height the compact sidebar gives the graph. */
export const COMPACT_GRAPH_VIEWPORT_SHARE = 0.32;
/** A widened graph stays at most this many times as wide as it is tall, so curves keep their slope. */
export const GRAPH_MAX_ASPECT = 3;

/** Label size relative to the drawn scale, so labels stay native as the plot grows. */
export function labelScaleFor(scale: number): number {
  return scale > 0 ? Math.min(1, DEFAULT_GRAPH_MAX_HEIGHT / VB_H / scale) : 1;
}

/** Tick and axis text size before scaling, in viewBox units (the stylesheet's 10px and 12px). */
export const GRAPH_TEXT_BASE_PX = 10;
export const GRAPH_TEXT_BASE_MOBILE_PX = 12;
/** How far x-label descenders reach under the baseline, in em (generous for Roboto and system fonts). */
export const TICK_DESCENT_EM = 0.25;

/** Tick and axis text never renders smaller than this, in CSS px, however far the graph shrinks. */
export const GRAPH_TEXT_MIN_PX = 11;

/**
 * Text size relative to its stylesheet size (`basePx` viewBox units): the
 * label scale, raised so text drawn at `scale` stays at GRAPH_TEXT_MIN_PX.
 */
export function textScaleFor(scale: number, basePx: number): number {
  const labelScale = labelScaleFor(scale);
  if (!(scale > 0) || !(basePx > 0)) return labelScale;
  return Math.max(labelScale, GRAPH_TEXT_MIN_PX / (basePx * scale));
}

/** Where the y tick labels end, in viewBox units; enlarged text grows leftward from here. */
export const Y_TICK_ANCHOR = PAD_LEFT - 6;

/**
 * ViewBox units added left of the plot so enlarged y labels and the y-axis
 * title keep their native spacing. The plot gives up the same width, so the
 * drawn scale does not change.
 */
export function textRoomFor(textScale: number): number {
  return textScale > 1 ? Y_TICK_ANCHOR * (textScale - 1) : 0;
}

/**
 * CSS px left empty under the native-size x labels once the plot grows:
 * the bottom padding scales with the plot, the labels it holds do not.
 */
export function bottomPadTrimFor(scale: number): number {
  return scale > 0 ? PAD_BOTTOM * scale * (1 - labelScaleFor(scale)) : 0;
}

/** `w` is the drawn plot width; a wide editor stretches it while the height stays capped. */
export function toSvgX(pct: number, w = GRAPH_W): number {
  return PAD_LEFT + (pct / 100) * w;
}

export function toSvgY(pct: number): number {
  // Invert Y so 0% is at bottom, 100% at top
  return PAD_TOP + (1 - pct / 100) * GRAPH_H;
}

export function fromSvgX(svgX: number, w = GRAPH_W): number {
  return ((svgX - PAD_LEFT) / w) * 100;
}

/**
 * The plot width that fills a graph box `width` CSS px wide whose height is
 * capped at `maxHeight`. Below the cap the established proportions hold.
 */
export function plotWidthFor(width: number, maxHeight: number): number {
  if (!(width > 0) || !(maxHeight > 0)) return GRAPH_W;
  if ((width * VB_H) / VB_W <= maxHeight) return GRAPH_W;
  // Exact, so the capped height is met without a sub-pixel gap. Past the
  // aspect limit the graph keeps its width and sits at the start of its box.
  return clamp(
    (VB_H * width) / maxHeight - PAD_LEFT - PAD_RIGHT,
    GRAPH_W,
    GRAPH_MAX_ASPECT * VB_H - PAD_LEFT - PAD_RIGHT
  );
}

export function fromSvgY(svgY: number): number {
  return (1 - (svgY - PAD_TOP) / GRAPH_H) * 100;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** A moved point keeps this distance from its neighbours, in room-brightness percent. */
export const POINT_REACH_GAP = 3;

/**
 * The first point and a last point at 100% room brightness are the curve's
 * ends: they move only vertically and cannot be removed. `from` is where the
 * point's gesture began (default: where it is now). A last point that began
 * below 100 and has just reached it is not an end point yet, so the gesture
 * that brought it there can still take it back; removal passes no `from`.
 */
export function isEndPoint(
  points: readonly ControlPoint[],
  index: number,
  from = points[index]?.lightener
): boolean {
  return (
    index === 0 || (index === points.length - 1 && points[index]?.lightener === 100 && from === 100)
  );
}

/**
 * The room-brightness range a point may move within: its neighbours ±
 * POINT_REACH_GAP, always including `from`, where the gesture began. A point
 * already closer than the gap, such as the 1% low-end anchor, never jumps and
 * may still return to where it started. End points (see isEndPoint) move
 * only vertically; any other last point may reach 100.
 */
export function pointReach(
  points: readonly ControlPoint[],
  index: number,
  from = points[index]?.lightener ?? 0
): { min: number; max: number } {
  if (index <= 0) return { min: from, max: from };
  if (isEndPoint(points, index, from)) return { min: 100, max: 100 };
  const previous = points[index - 1];
  const next = points[index + 1];
  // A stale start can never let a point reach or cross a neighbour.
  const start = clamp(from, (previous?.lightener ?? 0) + 1, next ? next.lightener - 1 : 100);
  const min = previous ? previous.lightener + POINT_REACH_GAP : start;
  const max = next ? next.lightener - POINT_REACH_GAP : 100;
  return { min: Math.min(start, min), max: Math.max(start, max) };
}

/**
 * Compute monotone cubic tangents for a set of sorted points.
 * Shared by both the SVG path builder and the curve sampler.
 */
export function computeMonotoneTangents(points: { x: number; y: number }[]): {
  dx: number[];
  tangents: number[];
} {
  const n = points.length;
  if (n === 0) return { dx: [], tangents: [] };
  if (n === 1) return { dx: [], tangents: [0] };

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    m.push(dx[i] === 0 ? 0 : dy[i] / dx[i]);
  }

  const tangents: number[] = new Array(n).fill(0);
  if (n === 2) {
    tangents[0] = m[0];
    tangents[1] = m[0];
    return { dx, tangents };
  }

  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] === 0 || m[i] === 0 || m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
      continue;
    }
    tangents[i] = (m[i - 1] + m[i]) / 2;
  }

  // Fritsch-Carlson limiter: cap tangent magnitudes per segment so the cubic
  // stays monotone when the underlying secants are monotone.
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }

    const alpha = tangents[i] / m[i];
    const beta = tangents[i + 1] / m[i];
    const norm = alpha * alpha + beta * beta;
    if (norm > 9) {
      const tau = 3 / Math.sqrt(norm);
      tangents[i] = tau * alpha * m[i];
      tangents[i + 1] = tau * beta * m[i];
    }
  }

  return { dx, tangents };
}

/**
 * Sample the smooth monotone cubic curve at a given x value.
 * Uses the same interpolation as buildSmoothPath so dots sit exactly on the curve.
 */
export function sampleSmoothCurveAt(points: { x: number; y: number }[], targetX: number): number {
  if (points.length < 2) return 0;
  if (points.length === 2) {
    // Linear
    const [p0, p1] = points;
    const segDx = p1.x - p0.x;
    if (segDx === 0) return p0.y;
    const t = (targetX - p0.x) / segDx;
    return p0.y + t * (p1.y - p0.y);
  }

  const { dx, tangents } = computeMonotoneTangents(points);

  // Find which segment targetX falls in
  let seg = 0;
  for (let i = 0; i < points.length - 1; i++) {
    if (targetX <= points[i + 1].x) {
      seg = i;
      break;
    }
    seg = i;
  }

  const segDx = dx[seg] || 1;
  const t = clamp((targetX - points[seg].x) / segDx, 0, 1);

  // Evaluate cubic Hermite: same bezier as the SVG C command
  const segLen = segDx / 3;
  const p0y = points[seg].y;
  const p1y = points[seg].y + tangents[seg] * segLen;
  const p2y = points[seg + 1].y - tangents[seg + 1] * segLen;
  const p3y = points[seg + 1].y;

  // De Casteljau / cubic bezier evaluation
  const mt = 1 - t;
  return mt * mt * mt * p0y + 3 * mt * mt * t * p1y + 3 * mt * t * t * p2y + t * t * t * p3y;
}

export function sampleCurveAt(controlPoints: ControlPoint[], position: number): number {
  return Math.max(0, Math.min(100, sampleInterpolatedCurve(controlPoints, position)));
}

export function sampleRenderedCurveAt(controlPoints: ControlPoint[], position: number): number {
  const prepared = prepareBrightnessConfig(controlPoints);
  const pathPoints = prepared.map((cp) => ({ x: cp.lightener, y: cp.target }));
  return Math.max(0, Math.min(100, sampleSmoothCurveAt(pathPoints, position)));
}

/** Curve color palette — avoids red+green pairs; dot markers + labels provide non-color disambiguation. Shared between card and tests. */
export const CURVE_COLORS = [
  '#42a5f5',
  '#ef5350',
  '#5c6bc0',
  '#ffa726',
  '#ab47bc',
  '#1565c0',
  '#ec407a',
  '#8d6e63',
  '#ffca28',
  '#7e57c2',
];

/**
 * Build a smooth SVG cubic-bezier path through control points.
 * Uses monotone cubic interpolation to avoid overshoot.
 */
export function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M${points[0].x},${points[0].y} L${points[1].x},${points[1].y}`;
  }

  const { dx, tangents } = computeMonotoneTangents(points);

  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const seg = dx[i] / 3;
    const cp1x = points[i].x + seg;
    const cp1y = points[i].y + tangents[i] * seg;
    const cp2x = points[i + 1].x - seg;
    const cp2y = points[i + 1].y - tangents[i + 1] * seg;
    d += ` C${cp1x},${cp1y} ${cp2x},${cp2y} ${points[i + 1].x},${points[i + 1].y}`;
  }
  return d;
}

/** The pieces buildSmoothPath draws for these control points, in data units. */
export function curvePieces(controlPoints: ControlPoint[]): CurvePiece[] {
  const prepared = prepareBrightnessConfig(controlPoints).map((cp) => ({
    x: cp.lightener,
    y: cp.target,
  }));
  if (prepared.length < 2) return [];
  const { dx, tangents } = computeMonotoneTangents(prepared);
  return prepared.slice(0, -1).map((p, i) => {
    const q = prepared[i + 1];
    const third = dx[i] / 3;
    return {
      x0: p.x,
      x1: q.x,
      y: [p.y, p.y + tangents[i] * third, q.y - tangents[i + 1] * third, q.y],
    };
  });
}

/** Height of drawn pieces at x, clamped to 0…100 like sampleRenderedCurveAt. */
export function piecesHeightAt(pieces: readonly CurvePiece[], x: number): number {
  if (!pieces.length) return 0;
  const piece = pieces.find((p) => x <= p.x1) ?? pieces[pieces.length - 1];
  const s = clamp((x - piece.x0) / (piece.x1 - piece.x0 || 1), 0, 1);
  const r = 1 - s;
  const [a, b, c, d] = piece.y;
  return clamp(r * r * r * a + 3 * r * r * s * b + 3 * r * s * s * c + s * s * s * d, 0, 100);
}

/** An SVG path through drawn pieces. */
export function buildPiecesPath(pieces: readonly CurvePiece[], w = GRAPH_W): string {
  if (!pieces.length) return '';
  let d = `M${toSvgX(pieces[0].x0, w)},${toSvgY(pieces[0].y[0])}`;
  for (const p of pieces) {
    const third = (p.x1 - p.x0) / 3;
    d +=
      ` C${toSvgX(p.x0 + third, w)},${toSvgY(p.y[1])}` +
      ` ${toSvgX(p.x1 - third, w)},${toSvgY(p.y[2])} ${toSvgX(p.x1, w)},${toSvgY(p.y[3])}`;
  }
  return d;
}

export function buildLinearPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return '';

  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L${points[i].x},${points[i].y}`;
  }
  return d;
}

/** Colorblind-safe dash patterns — cycle through 5 patterns per curve index. */
export const DASH_PATTERNS = ['', '8 4', '4 4', '12 4 4 4', '2 4'] as const;

/** Shape variants for legend markers — cycle through 5 shapes per curve index. */
export const LEGEND_SHAPES = ['circle', 'square', 'diamond', 'triangle', 'bar'] as const;

/** easeOutCubic: fast start, gentle deceleration. */
export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** easeOutCubic as a CSS timing function, for the moments animated with keyframes. */
export const EASE_OUT_CUBIC_CSS = 'cubic-bezier(0.33, 1, 0.68, 1)';

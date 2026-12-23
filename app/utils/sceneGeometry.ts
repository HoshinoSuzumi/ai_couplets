import { isValidConvexQuad, quadArea, type Point, type Quad } from "./homography";

export type PieceId = "banner" | "upperLine" | "lowerLine" | "summary";
export type TransformMode = "transform" | "perspective";
export type LayoutPreset = "door" | "desk";
export type EdgeHandle = "top" | "right" | "bottom" | "left";

export interface PiecePlacement {
  id: PieceId;
  visible: boolean;
  corners: Quad;
}

/** Canonical unit sizes matching SpringFestivalCouplets.vue (100x119 artboard). */
export const CANONICAL_SIZES: Record<PieceId, { w: number; h: number }> = {
  banner: { w: 61, h: 18 },
  upperLine: { w: 19, h: 96 },
  lowerLine: { w: 19, h: 96 },
  summary: { w: 31, h: 31 },
};

/** Back-to-front draw order; hit-testing iterates in reverse. */
export const PIECE_STACK_ORDER: readonly PieceId[] = [
  "upperLine",
  "lowerLine",
  "banner",
  "summary",
];

export const DEFAULT_ANGLES_DEG: Record<PieceId, number> = {
  banner: 0,
  upperLine: 0,
  lowerLine: 0,
  summary: 45,
};

export function defaultFitScale(imgW: number, imgH: number): number {
  return Math.min((imgW * 0.72) / 100, (imgH * 0.78) / 119);
}

export function rectToQuad(cx: number, cy: number, w: number, h: number, angleRad: number): Quad {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const pt = (lx: number, ly: number): Point => ({
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  });
  return [pt(-hw, -hh), pt(hw, -hh), pt(hw, hh), pt(-hw, hh)];
}

export function createPresetLayout(
  imgW: number,
  imgH: number,
  preset: LayoutPreset,
  invertCouplet: boolean,
): Record<PieceId, PiecePlacement> {
  if (preset === "desk") {
    const s = Math.min((imgW * 0.82) / 130, (imgH * 0.68) / 95);
    const cx = imgW * 0.5;
    const cy = imgH * 0.5;
    const leftId: PieceId = invertCouplet ? "lowerLine" : "upperLine";
    const rightId: PieceId = invertCouplet ? "upperLine" : "lowerLine";
    return {
      banner: { id: "banner", visible: true, corners: rectToQuad(cx, cy - 36 * s, 56 * s, 15 * s, 0) },
      [leftId]: { id: leftId, visible: true, corners: rectToQuad(cx - 52 * s, cy + 6 * s, 14 * s, 72 * s, 0) },
      [rightId]: { id: rightId, visible: true, corners: rectToQuad(cx + 52 * s, cy + 6 * s, 14 * s, 72 * s, 0) },
      summary: { id: "summary", visible: true, corners: rectToQuad(cx, cy + 6 * s, 24 * s, 24 * s, Math.PI / 4) },
    } as Record<PieceId, PiecePlacement>;
  }

  const s = defaultFitScale(imgW, imgH);
  const ox = (imgW - 100 * s) * 0.5;
  const oy = (imgH - 119 * s) * 0.5;
  const leftId: PieceId = invertCouplet ? "lowerLine" : "upperLine";
  const rightId: PieceId = invertCouplet ? "upperLine" : "lowerLine";
  return {
    banner: { id: "banner", visible: true, corners: rectToQuad(ox + 50 * s, oy + 9 * s, 61 * s, 18 * s, 0) },
    [leftId]: { id: leftId, visible: true, corners: rectToQuad(ox + 9.5 * s, oy + 71 * s, 19 * s, 96 * s, 0) },
    [rightId]: { id: rightId, visible: true, corners: rectToQuad(ox + 90.5 * s, oy + 71 * s, 19 * s, 96 * s, 0) },
    summary: { id: "summary", visible: true, corners: rectToQuad(ox + 50 * s, oy + 71 * s, 31 * s, 31 * s, Math.PI / 4) },
  } as Record<PieceId, PiecePlacement>;
}

export function quadCentroid(quad: Quad): Point {
  return {
    x: (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25,
    y: (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25,
  };
}

export function quadAngleDeg(quad: Quad): number {
  const [p0, p1, p2, p3] = quad;
  return (Math.atan2((p1.y - p0.y) + (p2.y - p3.y), (p1.x - p0.x) + (p2.x - p3.x)) * 180) / Math.PI;
}

export function quadScalePercent(quad: Quad, id: PieceId, imgW: number, imgH: number): number {
  const base = defaultFitScale(imgW, imgH);
  if (base <= 1e-6) return 100;
  const size = CANONICAL_SIZES[id];
  const currentScale = Math.sqrt(Math.max(1, quadArea(quad)) / (size.w * size.h));
  return Math.round((currentScale / base) * 100);
}

export function translateQuad(quad: Quad, dx: number, dy: number): Quad {
  return [
    { x: quad[0].x + dx, y: quad[0].y + dy },
    { x: quad[1].x + dx, y: quad[1].y + dy },
    { x: quad[2].x + dx, y: quad[2].y + dy },
    { x: quad[3].x + dx, y: quad[3].y + dy },
  ];
}

export function rotateQuad(quad: Quad, deltaRad: number, center?: Point): Quad {
  const c = center ?? quadCentroid(quad);
  const cos = Math.cos(deltaRad);
  const sin = Math.sin(deltaRad);
  const rot = (p: Point): Point => {
    const rx = p.x - c.x;
    const ry = p.y - c.y;
    return {
      x: c.x + rx * cos - ry * sin,
      y: c.y + rx * sin + ry * cos,
    };
  };
  return [rot(quad[0]), rot(quad[1]), rot(quad[2]), rot(quad[3])];
}

export function scaleQuad(
  quad: Quad,
  factor: number,
  anchor?: Point,
  minSide = 20,
  maxSide = 12000,
): Quad {
  if (!Number.isFinite(factor) || factor <= 0) return quad.map(p => ({ ...p })) as Quad;
  let minEdge = Number.POSITIVE_INFINITY;
  let maxEdge = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) & 3]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < minEdge) minEdge = len;
    if (len > maxEdge) maxEdge = len;
  }
  let clamped = factor;
  if (minEdge > 1e-6) clamped = Math.max(clamped, minSide / minEdge);
  if (maxEdge > 1e-6) clamped = Math.min(clamped, maxSide / maxEdge);

  const c = anchor ?? quadCentroid(quad);
  const sc = (p: Point): Point => ({
    x: c.x + (p.x - c.x) * clamped,
    y: c.y + (p.y - c.y) * clamped,
  });
  return [sc(quad[0]), sc(quad[1]), sc(quad[2]), sc(quad[3])];
}

export function stretchQuadEdge(
  quad: Quad,
  edge: EdgeHandle,
  pointer: Point,
  minSide = 20,
): Quad {
  const mapping: Record<EdgeHandle, { move: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3]; opp: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3] }> = {
    top: { move: [0, 1], opp: [3, 2] },
    right: { move: [1, 2], opp: [0, 3] },
    bottom: { move: [2, 3], opp: [1, 0] },
    left: { move: [3, 0], opp: [2, 1] },
  };
  const { move, opp } = mapping[edge];
  const [m0, m1] = move;
  const [o0, o1] = opp;

  const oppMidX = (quad[o0].x + quad[o1].x) * 0.5;
  const oppMidY = (quad[o0].y + quad[o1].y) * 0.5;
  const curMidX = (quad[m0].x + quad[m1].x) * 0.5;
  const curMidY = (quad[m0].y + quad[m1].y) * 0.5;
  const ax = curMidX - oppMidX;
  const ay = curMidY - oppMidY;
  const curLen = Math.hypot(ax, ay);
  if (curLen < 1e-6) return quad.map(p => ({ ...p })) as Quad;

  const dx = ax / curLen;
  const dy = ay / curLen;
  const proj = (pointer.x - oppMidX) * dx + (pointer.y - oppMidY) * dy;
  const targetLen = Math.max(minSide, proj);
  const delta = targetLen - curLen;

  const next: Quad = [
    { ...quad[0] },
    { ...quad[1] },
    { ...quad[2] },
    { ...quad[3] },
  ];
  next[m0] = { x: quad[m0].x + dx * delta, y: quad[m0].y + dy * delta };
  next[m1] = { x: quad[m1].x + dx * delta, y: quad[m1].y + dy * delta };

  const sideA = Math.hypot(next[m0].x - next[o0].x, next[m0].y - next[o0].y);
  const sideB = Math.hypot(next[m1].x - next[o1].x, next[m1].y - next[o1].y);
  if (sideA < minSide || sideB < minSide) return quad.map(p => ({ ...p })) as Quad;
  if (!isValidConvexQuad(next, 40, Math.min(8, minSide))) return quad.map(p => ({ ...p })) as Quad;
  return next;
}

export function straightenQuad(quad: Quad, id: PieceId): Quad {
  const center = quadCentroid(quad);
  const area = Math.max(40, quadArea(quad));
  const angleRad = (quadAngleDeg(quad) * Math.PI) / 180;
  const size = CANONICAL_SIZES[id];
  const s = Math.sqrt(area / (size.w * size.h));
  return rectToQuad(center.x, center.y, size.w * s, size.h * s, angleRad);
}

export function getRotationHandlePoint(quad: Quad, offsetPx: number): Point {
  const midX = (quad[0].x + quad[1].x) * 0.5;
  const midY = (quad[0].y + quad[1].y) * 0.5;
  const ex = quad[1].x - quad[0].x;
  const ey = quad[1].y - quad[0].y;
  const len = Math.hypot(ex, ey);
  if (len < 1e-6) return { x: midX, y: midY - offsetPx };
  // Rotate top edge direction (right in screen Y-down) by -90° to get outward upward normal.
  const nx = ey / len;
  const ny = -ex / len;
  return { x: midX + nx * offsetPx, y: midY + ny * offsetPx };
}

export function clonePlacements(
  placements: Record<PieceId, PiecePlacement>,
): Record<PieceId, PiecePlacement> {
  return {
    banner: {
      id: "banner",
      visible: placements.banner.visible,
      corners: placements.banner.corners.map(p => ({ ...p })) as Quad,
    },
    upperLine: {
      id: "upperLine",
      visible: placements.upperLine.visible,
      corners: placements.upperLine.corners.map(p => ({ ...p })) as Quad,
    },
    lowerLine: {
      id: "lowerLine",
      visible: placements.lowerLine.visible,
      corners: placements.lowerLine.corners.map(p => ({ ...p })) as Quad,
    },
    summary: {
      id: "summary",
      visible: placements.summary.visible,
      corners: placements.summary.corners.map(p => ({ ...p })) as Quad,
    },
  };
}

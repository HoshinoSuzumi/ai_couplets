export interface Point {
  x: number;
  y: number;
}

/** Clockwise corners [TL, TR, BR, BL] in screen Y-down coordinates. */
export type Quad = [Point, Point, Point, Point];

/** Row-major 3x3 homography matrix. */
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

/**
 * Heckbert's closed-form homography mapping the unit square
 * (0,0)->p0, (1,0)->p1, (1,1)->p2, (0,1)->p3.
 */
export function computeUnitSquareToQuadHomography(quad: Quad): Mat3 | null {
  const [p0, p1, p2, p3] = quad;
  const dx1 = p1.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dx2 = p3.x - p2.x;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;

  const det = dx1 * dy2 - dx2 * dy1;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return null;

  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;

  const mat: Mat3 = [a, b, c, d, e, f, g, h, 1];
  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(mat[i])) return null;
  }
  return mat;
}

export function invertMat3(m: Mat3): Mat3 | null {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = m;
  const c00 = m4 * m8 - m5 * m7;
  const c01 = m5 * m6 - m3 * m8;
  const c02 = m3 * m7 - m4 * m6;

  const det = m0 * c00 + m1 * c01 + m2 * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;

  const invDet = 1 / det;
  const out: Mat3 = [
    c00 * invDet,
    (m2 * m7 - m1 * m8) * invDet,
    (m1 * m5 - m2 * m4) * invDet,
    c01 * invDet,
    (m0 * m8 - m2 * m6) * invDet,
    (m2 * m3 - m0 * m5) * invDet,
    c02 * invDet,
    (m1 * m6 - m0 * m7) * invDet,
    (m0 * m4 - m1 * m3) * invDet,
  ];
  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(out[i])) return null;
  }
  return out;
}

export function projectPoint(m: Mat3, x: number, y: number): { x: number; y: number; w: number } {
  const w = m[6] * x + m[7] * y + m[8];
  if (Math.abs(w) < 1e-12) return { x: Number.NaN, y: Number.NaN, w: 0 };
  const invW = 1 / w;
  return {
    x: (m[0] * x + m[1] * y + m[2]) * invW,
    y: (m[3] * x + m[4] * y + m[5]) * invW,
    w,
  };
}

/** Signed shoelace area; positive for clockwise quads in screen Y-down coordinates. */
export function quadArea(quad: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) & 3]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function isValidConvexQuad(quad: Quad, minArea = 40, minEdge = 8): boolean {
  const minEdgeSq = minEdge * minEdge;
  for (let i = 0; i < 4; i++) {
    const p0 = quad[i]!;
    const p1 = quad[(i + 1) & 3]!;
    const p2 = quad[(i + 2) & 3]!;
    if (!Number.isFinite(p0.x) || !Number.isFinite(p0.y)) return false;

    const ex = p1.x - p0.x;
    const ey = p1.y - p0.y;
    if (ex * ex + ey * ey < minEdgeSq) return false;

    const nx = p2.x - p1.x;
    const ny = p2.y - p1.y;
    const cross = ex * ny - ey * nx;
    if (cross <= 0) return false;
  }
  return quadArea(quad) >= minArea;
}

export function clampCornerToConvex(
  quad: Quad,
  index: 0 | 1 | 2 | 3,
  target: Point,
  minArea = 40,
  minEdge = 8,
): Quad {
  const withPoint = (pt: Point): Quad => {
    const next: Quad = [
      { ...quad[0] },
      { ...quad[1] },
      { ...quad[2] },
      { ...quad[3] },
    ];
    next[index] = { x: pt.x, y: pt.y };
    return next;
  };

  const direct = withPoint(target);
  if (isValidConvexQuad(direct, minArea, minEdge)) return direct;

  const start = quad[index];
  let lo = 0;
  let hi = 1;
  let best: Quad = withPoint(start);
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    const candidate = withPoint({
      x: start.x + (target.x - start.x) * mid,
      y: start.y + (target.y - start.y) * mid,
    });
    if (isValidConvexQuad(candidate, minArea, minEdge)) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

export function pointInQuad(quad: Quad, point: Point, invH?: Mat3 | null): boolean {
  let inv = invH;
  if (inv === undefined) {
    const h = computeUnitSquareToQuadHomography(quad);
    inv = h ? invertMat3(h) : null;
  }
  if (!inv) return false;
  const p = projectPoint(inv, point.x, point.y);
  return p.w > 1e-6 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

export function quadBounds(quad: Quad): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = quad[0].x;
  let maxX = quad[0].x;
  let minY = quad[0].y;
  let maxY = quad[0].y;
  for (let i = 1; i < 4; i++) {
    const p = quad[i]!;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function perspectiveGridLines(quad: Quad, divisions = 3): Array<[Point, Point]> {
  const h = computeUnitSquareToQuadHomography(quad);
  if (!h || divisions < 2) return [];
  const lines: Array<[Point, Point]> = [];
  for (let i = 1; i < divisions; i++) {
    const t = i / divisions;
    const v0 = projectPoint(h, t, 0);
    const v1 = projectPoint(h, t, 1);
    if (v0.w > 1e-6 && v1.w > 1e-6) {
      lines.push([{ x: v0.x, y: v0.y }, { x: v1.x, y: v1.y }]);
    }
    const h0 = projectPoint(h, 0, t);
    const h1 = projectPoint(h, 1, t);
    if (h0.w > 1e-6 && h1.w > 1e-6) {
      lines.push([{ x: h0.x, y: h0.y }, { x: h1.x, y: h1.y }]);
    }
  }
  return lines;
}

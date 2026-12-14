import {
  BBox,
  BoxConfigMM,
  PANEL_BACK,
  PANEL_BOTTOM,
  PANEL_FRONT,
  PANEL_LEFT,
  PANEL_LID,
  PANEL_RIGHT,
  PanelId,
  Segment2D,
  Vec2,
} from './types';

export function dustFlapH(cfg: BoxConfigMM): number {
  return Math.max(5, Math.min(cfg.B * 0.5, cfg.L * 0.45));
}

/**
 * Bodenlaschen-Automatik:
 * - 3D-Druck: wie normale Klebefläche (einheitliche Klebelaschen, stabiler Boden)
 * - Papier/Plotter: 50% der Bodenbreite L (verdoppelt den Boden vollständig)
 */
export function bottomFlapH(cfg: BoxConfigMM): number {
  if (cfg.is3D) {
    return Math.max(3, Math.min(cfg.glue > 0.2 ? cfg.glue : 8, cfg.L * 0.45));
  }
  return Math.max(3, cfg.L * 0.5 - 0.2);
}

export function flapClearance(cfg: BoxConfigMM): number {
  return Math.max(0.4, Math.min(cfg.matT * 1.1, 2.5));
}

export function glueInset(width: number, angleDeg: number, span: number): number {
  const a = Math.max(30, Math.min(90, angleDeg));
  const raw = a >= 89.9 ? 0 : width / Math.tan((a * Math.PI) / 180);
  return Math.min(raw, span * 0.35);
}

/**
 * Trapezförmige Klebelasche entlang p1 -> p2, nach rechts (dir=1) oder links (dir=-1).
 * Gibt immer ein CCW-Polygon zurück (für Manifold CrossSection).
 */
export function trapezoidTabPoints(
  p1: Vec2,
  p2: Vec2,
  width: number,
  angleDeg: number,
  dir: 1 | -1
): Vec2[] {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = dir * uy;
  const ny = dir * -ux;
  const inset = glueInset(width, angleDeg, len);

  const pts: Vec2[] = [
    p1,
    p2,
    [p2[0] - ux * inset + nx * width, p2[1] - uy * inset + ny * width],
    [p1[0] + ux * inset + nx * width, p1[1] + uy * inset + ny * width],
  ];
  return ensureCCW(pts);
}

/** Stellt sicher, dass ein 2D-Polygon gegen den Uhrzeigersinn (CCW) orientiert ist. */
export function ensureCCW(pts: Vec2[]): Vec2[] {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return area2 < 0 ? [...pts].reverse() : pts;
}

export function rectPolygon(x: number, y: number, w: number, h: number): Vec2[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

export function circlePolygon(cx: number, cy: number, r: number, segments = 48): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/** Abgerundetes Rechteck (CCW), zentriert bei (cx, cy). */
export function roundedRectPolygon(
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  arcSegs = 12
): Vec2[] {
  const rr = Math.max(0, Math.min(r, w / 2 - 0.05, h / 2 - 0.05));
  if (rr <= 0.1) {
    return rectPolygon(cx - w / 2, cy - h / 2, w, h);
  }
  const pts: Vec2[] = [];
  const corners: Array<{ x: number; y: number; start: number; end: number }> = [
    { x: cx + w / 2 - rr, y: cy - h / 2 + rr, start: -Math.PI / 2, end: 0 },
    { x: cx + w / 2 - rr, y: cy + h / 2 - rr, start: 0, end: Math.PI / 2 },
    { x: cx - w / 2 + rr, y: cy + h / 2 - rr, start: Math.PI / 2, end: Math.PI },
    { x: cx - w / 2 + rr, y: cy - h / 2 + rr, start: Math.PI, end: (3 * Math.PI) / 2 },
  ];
  for (const c of corners) {
    for (let i = 0; i <= arcSegs; i++) {
      const a = c.start + (i / arcSegs) * (c.end - c.start);
      pts.push([c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr]);
    }
  }
  return ensureCCW(pts);
}

/** Abgerundete Einstecklasche: dirY = -1 nach unten (-Y), dirY = 1 nach oben (+Y). */
export function tuckFlapPolygon(
  xStart: number,
  L: number,
  yEdge: number,
  tuckH: number,
  cornerR: number,
  clr: number,
  dirY: -1 | 1 = -1,
  arcSegs = 14
): Vec2[] {
  const w = Math.max(2, L - 2 * clr);
  const r = Math.max(0, Math.min(cornerR, tuckH - 0.1, w / 2 - 0.1));
  const x0 = xStart + clr;
  const x1 = xStart + L - clr;
  const yTip = yEdge + dirY * tuckH;

  if (r <= 0.1) {
    return ensureCCW([
      [x0, yEdge],
      [x0, yTip],
      [x1, yTip],
      [x1, yEdge],
    ]);
  }

  const pts: Vec2[] = [[x0, yEdge]];
  if (dirY < 0) {
    for (let i = 0; i <= arcSegs; i++) {
      const a = Math.PI + (i / arcSegs) * (Math.PI / 2);
      pts.push([x0 + r + Math.cos(a) * r, yTip + r + Math.sin(a) * r]);
    }
    for (let i = 0; i <= arcSegs; i++) {
      const a = (3 * Math.PI) / 2 + (i / arcSegs) * (Math.PI / 2);
      pts.push([x1 - r + Math.cos(a) * r, yTip + r + Math.sin(a) * r]);
    }
  } else {
    for (let i = 0; i <= arcSegs; i++) {
      const a = Math.PI - (i / arcSegs) * (Math.PI / 2);
      pts.push([x0 + r + Math.cos(a) * r, yTip - r + Math.sin(a) * r]);
    }
    for (let i = 0; i <= arcSegs; i++) {
      const a = Math.PI / 2 - (i / arcSegs) * (Math.PI / 2);
      pts.push([x1 - r + Math.cos(a) * r, yTip - r + Math.sin(a) * r]);
    }
  }
  pts.push([x1, yEdge]);
  return ensureCCW(pts);
}

/** Symmetrische Staublasche für Rundum-Faltung an xStart..xStart+B, yEdge, nach +Y (dirY=1) oder -Y (dirY=-1). */
export function wrapDustFlapPolygon(
  cfg: BoxConfigMM,
  xStart: number,
  yEdge: number,
  dirY: 1 | -1
): Vec2[] {
  const B = cfg.B;
  const dh = dustFlapH(cfg);
  const clr = flapClearance(cfg);
  const inset = Math.min(B * 0.2, dh * 0.35);
  const neck = Math.min(dh * 0.22, 4);

  return ensureCCW([
    [xStart + clr, yEdge],
    [xStart + B - clr, yEdge],
    [xStart + B - clr, yEdge + dirY * neck],
    [xStart + B - clr - inset, yEdge + dirY * dh],
    [xStart + clr + inset, yEdge + dirY * dh],
    [xStart + clr, yEdge + dirY * neck],
  ]);
}

/** Boden-Klebelasche für Rundum-Faltung (wenn bottomStyle === 'glued') an xStart..xStart+B, y=0 nach -Y. */
export function wrapBottomGlueFlapPolygon(cfg: BoxConfigMM, xStart: number): Vec2[] {
  const B = cfg.B;
  const bh = bottomFlapH(cfg);
  const clr = flapClearance(cfg);
  const chamfer = Math.min(clr * 1.5, bh * 0.25);

  return ensureCCW([
    [xStart + clr, 0],
    [xStart + B - clr, 0],
    [xStart + B - clr - chamfer, -bh],
    [xStart + clr + chamfer, -bh],
  ]);
}

/** 3D-Bodenlaschen-Nut im Boden der Rundum-Faltung (PANEL_FRONT, x in [B, B+L], y in [-B, 0]). */
export function wrapBottomPocketPolygon(cfg: BoxConfigMM, side: -1 | 1): Vec2[] {
  const { L, B } = cfg;
  const bh = bottomFlapH(cfg);
  const clr = flapClearance(cfg);
  const chamfer = Math.min(clr * 1.5, bh * 0.25);

  const ptsLeft: Vec2[] = [
    [B, -B + clr],
    [B, -clr],
    [B + bh, -clr - chamfer],
    [B + bh, -B + clr + chamfer],
  ];
  const raw = side < 0 ? ptsLeft : ptsLeft.map(([x, y]): Vec2 => [2 * B + L - x, y]);
  return ensureCCW(raw);
}

export function dustFlapPolygon(cfg: BoxConfigMM, side: -1 | 1): Vec2[] {
  const { L, B, H } = cfg;
  const dh = dustFlapH(cfg);
  const clr = flapClearance(cfg);
  const topInsetIn = Math.min(B * 0.18, dh * 0.35);
  const topInsetOut = Math.min(B * 0.12, dh * 0.25);
  const neckH = Math.min(dh * 0.22, 4);

  const ptsLeft: Vec2[] = [
    [-B, H],
    [-clr, H],
    [-clr, H + neckH],
    [-clr - topInsetIn, H + dh],
    [-B + topInsetOut, H + dh],
    [-B, H + neckH],
  ];

  const raw = side < 0 ? ptsLeft : ptsLeft.map(([x, y]): Vec2 => [L - x, y]);
  return ensureCCW(raw);
}

export function bottomFlapPolygon(cfg: BoxConfigMM, side: -1 | 1): Vec2[] {
  const { L, B } = cfg;
  const bh = bottomFlapH(cfg);
  const clr = flapClearance(cfg);
  const chamfer = Math.min(clr * 1.5, bh * 0.25);

  const ptsLeft: Vec2[] = [
    [-B, 0],
    [-clr, 0],
    [-clr - chamfer, -bh],
    [-B, -bh],
  ];

  const raw = side < 0 ? ptsLeft : ptsLeft.map(([x, y]): Vec2 => [L - x, y]);
  return ensureCCW(raw);
}

export function bottomFlapPocketPolygon(cfg: BoxConfigMM, side: -1 | 1): Vec2[] {
  const { L, B } = cfg;
  const bh = bottomFlapH(cfg);
  const clr = flapClearance(cfg);
  const chamfer = Math.min(clr * 1.5, bh * 0.25);

  const ptsLeft: Vec2[] = [
    [0, -B],
    [0, -clr],
    [bh, -clr - chamfer],
    [bh, -B],
  ];

  const raw = side < 0 ? ptsLeft : ptsLeft.map(([x, y]): Vec2 => [L - x, y]);
  return ensureCCW(raw);
}

// ----------------------------------------------------------------------------
// Sichtfenster auf der Vorderseite:
//   - Bei 'wrap':   in PANEL_FRONT (x in [B, B+L], y in [0, H]) -> keine Klebelaschen, schmaler Rand!
//   - Bei 't_fold': in PANEL_BACK  (x in [0, L], y in [-B-H, -B]) -> Rand für Klebelaschen!
// ----------------------------------------------------------------------------
export function windowMinMarginX(cfg: BoxConfigMM): number {
  if (cfg.boxStyle === 'wrap') {
    return Math.max(4.0, cfg.matT * 2.5);
  }
  return Math.max(4.0, cfg.glue + Math.max(2.0, cfg.matT));
}

export function windowMinMarginY(cfg: BoxConfigMM): number {
  if (cfg.boxStyle === 'wrap') {
    return Math.max(4.0, cfg.matT * 2.5);
  }
  return Math.max(4.0, Math.max(cfg.glue, cfg.seamGlue) + Math.max(2.0, cfg.matT));
}

export function windowMaxSize(cfg: BoxConfigMM): { maxW: number; maxH: number } {
  return {
    maxW: Math.max(0, cfg.L - 2 * windowMinMarginX(cfg)),
    maxH: Math.max(0, cfg.H - 2 * windowMinMarginY(cfg)),
  };
}

export function windowEffectiveDims(cfg: BoxConfigMM): {
  w: number;
  h: number;
  r: number;
  oy: number;
  clamped: boolean;
  maxW: number;
  maxH: number;
} {
  const { maxW, maxH } = windowMaxSize(cfg);
  const w = Math.min(Math.max(0, cfg.windowW), maxW);
  const h = Math.min(Math.max(0, cfg.windowH), maxH);
  const r = w > 0 && h > 0 ? Math.min(Math.max(0, cfg.windowR), w / 2 - 0.1, h / 2 - 0.1) : 0;
  const maxOY = Math.max(0, (maxH - h) / 2);
  const oy = Math.max(-maxOY, Math.min(maxOY, cfg.windowOY));
  const clamped = cfg.windowEnabled && (cfg.windowW > maxW + 0.05 || cfg.windowH > maxH + 0.05);
  return { w, h, r, oy, clamped, maxW, maxH };
}

export function windowCutoutPolygon(cfg: BoxConfigMM): Vec2[] | null {
  if (!cfg.windowEnabled) return null;
  const { w, h, r, oy } = windowEffectiveDims(cfg);
  if (w <= 1.0 || h <= 1.0) return null;
  if (cfg.boxStyle === 'wrap') {
    const cx = cfg.B + cfg.L / 2;
    const cy = cfg.H / 2 + oy;
    return roundedRectPolygon(cx, cy, w, h, r);
  }
  const cx = cfg.L / 2;
  const cy = -cfg.B - cfg.H / 2 - oy;
  return roundedRectPolygon(cx, cy, w, h, r);
}

// ----------------------------------------------------------------------------
// Falzlinien & Bounding-Boxen (für beide Bauformen 'wrap' und 't_fold')
// ----------------------------------------------------------------------------
export function panelInternalFolds(id: PanelId, cfg: BoxConfigMM): Segment2D[] {
  const { L, B, H, tuck, glue, boxStyle, bottomStyle } = cfg;
  const clr = flapClearance(cfg);

  if (boxStyle === 'wrap') {
    if (id === PANEL_LEFT) {
      const res: Segment2D[] = [
        [[clr, H], [B - clr, H]],
        [[clr, 0], [B - clr, 0]],
      ];
      if (glue > 0.2) res.push([[0, 0], [0, H]]);
      return res;
    }
    if (id === PANEL_RIGHT) {
      return [
        [[B + L + clr, H], [2 * B + L - clr, H]],
        [[B + L + clr, 0], [2 * B + L - clr, 0]],
      ];
    }
    if (id === PANEL_LID && tuck > 0.2) {
      return [[[B + clr, H + B], [B + L - clr, H + B]]];
    }
    if (id === PANEL_BOTTOM && bottomStyle === 'tuck' && tuck > 0.2) {
      return [[[B + clr, -B], [B + L - clr, -B]]];
    }
    return [];
  }

  // t_fold
  if (id === PANEL_LEFT) {
    const res: Segment2D[] = [
      [[-B, H], [-clr, H]],
      [[-B, 0], [-clr, 0]],
    ];
    if (glue > 0.2) res.push([[-B, 0], [-B, H]]);
    return res;
  }
  if (id === PANEL_RIGHT) {
    const res: Segment2D[] = [
      [[L + clr, H], [L + B, H]],
      [[L + clr, 0], [L + B, 0]],
    ];
    if (glue > 0.2) res.push([[L + B, 0], [L + B, H]]);
    return res;
  }
  if (id === PANEL_LID && tuck > 0.2) {
    return [[[clr, -2 * B - H], [L - clr, -2 * B - H]]];
  }
  return [];
}

export function jointFoldLine(a: PanelId, b: PanelId, cfg: BoxConfigMM): Segment2D | null {
  const { L, B, H, boxStyle } = cfg;
  const has = (x: PanelId, y: PanelId) => (a === x && b === y) || (a === y && b === x);

  if (boxStyle === 'wrap') {
    if (has(PANEL_LEFT, PANEL_FRONT)) return [[B, 0], [B, H]];
    if (has(PANEL_FRONT, PANEL_RIGHT)) return [[B + L, 0], [B + L, H]];
    if (has(PANEL_RIGHT, PANEL_BACK)) return [[2 * B + L, 0], [2 * B + L, H]];
    if (has(PANEL_FRONT, PANEL_LID)) return [[B, H], [B + L, H]];
    if (has(PANEL_FRONT, PANEL_BOTTOM)) return [[B, 0], [B + L, 0]];
    return null;
  }

  if (has(PANEL_LEFT, PANEL_FRONT)) return [[0, 0], [0, H]];
  if (has(PANEL_FRONT, PANEL_RIGHT)) return [[L, 0], [L, H]];
  if (has(PANEL_FRONT, PANEL_BOTTOM)) return [[0, 0], [L, 0]];
  if (has(PANEL_BOTTOM, PANEL_BACK)) return [[0, -B], [L, -B]];
  if (has(PANEL_BACK, PANEL_LID)) return [[0, -B - H], [L, -B - H]];
  return null;
}

export function panelBBox(id: PanelId, cfg: BoxConfigMM): BBox {
  const { L, B, H, tuck, glue, boxStyle, bottomStyle } = cfg;
  const dh = dustFlapH(cfg);
  const bh = bottomFlapH(cfg);

  if (boxStyle === 'wrap') {
    const sideBot = bottomStyle === 'tuck' ? dh : bh;
    const botTuck = bottomStyle === 'tuck' ? tuck : 0;
    switch (id) {
      case PANEL_LEFT:
        return [-glue, -sideBot, B, H + dh];
      case PANEL_FRONT:
        return [B, 0, B + L, H];
      case PANEL_RIGHT:
        return [B + L, -sideBot, 2 * B + L, H + dh];
      case PANEL_BACK:
        return [2 * B + L, 0, 2 * B + 2 * L, H];
      case PANEL_LID:
        return [B, H, B + L, H + B + tuck];
      case PANEL_BOTTOM:
        return [B, -B - botTuck, B + L, 0];
    }
  }

  switch (id) {
    case PANEL_FRONT:
      return [0, 0, L, H];
    case PANEL_LEFT:
      return [-B - glue, -bh, 0, H + dh];
    case PANEL_RIGHT:
      return [L, -bh, L + B + glue, H + dh];
    case PANEL_BOTTOM:
      return [0, -B, L, 0];
    case PANEL_BACK:
      return [0, -B - H, L, -B];
    case PANEL_LID:
      return [0, -2 * B - H - tuck, L, -B - H];
  }
}

export function bboxUnion(a: BBox, b: BBox): BBox {
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

export function bboxListUnion(boxes: BBox[]): BBox {
  if (boxes.length === 0) return [0, 0, 0, 0];
  let acc = boxes[0];
  for (let i = 1; i < boxes.length; i++) {
    acc = bboxUnion(acc, boxes[i]);
  }
  return acc;
}

export function bboxW(bb: BBox): number {
  return bb[2] - bb[0];
}

export function bboxH(bb: BBox): number {
  return bb[3] - bb[1];
}

export function seamTabThickness3D(matT: number, foldT: number): number {
  return Math.min(matT - foldT, Math.max(foldT + 0.2, matT * 0.5));
}

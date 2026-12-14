import {
  bboxH,
  bboxListUnion,
  bboxW,
  jointFoldLine,
  panelBBox,
  panelInternalFolds,
  trapezoidTabPoints,
} from './boxGeometry';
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
  SeamTab,
  Segment2D,
  SemanticGroup,
  TileSpec,
  Vec2,
} from './types';

/** 0 = passt nicht, 1 = ungedreht, 2 = 90° gedreht */
export function fitsOnPage(
  w: number,
  h: number,
  uw: number,
  uh: number,
  allowRot: boolean
): 0 | 1 | 2 {
  if (uw <= 0 || uh <= 0) return 1;
  if (w <= uw + 0.01 && h <= uh + 0.01) return 1;
  if (allowRot && h <= uw + 0.01 && w <= uh + 0.01) return 2;
  return 0;
}

export function seamTabBBox(tab: SeamTab, cfg: BoxConfigMM): BBox {
  const pts = trapezoidTabPoints(tab.p1, tab.p2, cfg.seamGlue, cfg.glueAngle, tab.dir);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

export function groupBBox(group: SemanticGroup, cfg: BoxConfigMM): BBox {
  const pBoxes = group.panels.map((pid) => panelBBox(pid, cfg));
  const tBoxes = group.tabs.map((t) => seamTabBBox(t, cfg));
  return bboxListUnion([...pBoxes, ...tBoxes]);
}

function stemTopTab(panelId: PanelId, cfg: BoxConfigMM): SeamTab[] {
  const { L, B, H } = cfg;
  if (panelId === PANEL_BOTTOM) return [{ p1: [0, 0], p2: [L, 0], dir: -1 }];
  if (panelId === PANEL_BACK) return [{ p1: [0, -B], p2: [L, -B], dir: -1 }];
  if (panelId === PANEL_LID) return [{ p1: [0, -B - H], p2: [L, -B - H], dir: -1 }];
  return [];
}

function packStem(
  stemItems: PanelId[][],
  cfg: BoxConfigMM,
  uw: number,
  uh: number,
  allowRot: boolean
): SemanticGroup[] {
  const result: SemanticGroup[] = [];
  let curPanels: PanelId[] = [];
  let curTabs: SeamTab[] = [];

  for (let i = 0; i < stemItems.length; i++) {
    const nextItem = stemItems[i];
    const firstPid = nextItem[0];

    if (curPanels.length === 0) {
      curPanels = [...nextItem];
      curTabs = i > 0 ? stemTopTab(firstPid, cfg) : [];
      continue;
    }

    const candPanels = [...curPanels, ...nextItem];
    const candBB = groupBBox({ panels: candPanels, tabs: curTabs }, cfg);
    if (fitsOnPage(bboxW(candBB), bboxH(candBB), uw, uh, allowRot) > 0) {
      curPanels = candPanels;
    } else {
      result.push({ panels: curPanels, tabs: curTabs });
      curPanels = [...nextItem];
      curTabs = stemTopTab(firstPid, cfg);
    }
  }

  if (curPanels.length > 0) {
    result.push({ panels: curPanels, tabs: curTabs });
  }
  return result;
}

function wrapSeamTab(prevPanel: PanelId, nextPanel: PanelId, cfg: BoxConfigMM): { owner: 'prev' | 'next'; tab: SeamTab } {
  const { L, B, H } = cfg;
  if (prevPanel === PANEL_LEFT && nextPanel === PANEL_FRONT) {
    // Lasche links an PANEL_FRONT -> Nut rechts an PANEL_LEFT (Fensterwand bleibt nut-frei!)
    return { owner: 'next', tab: { p1: [B, 0], p2: [B, H], dir: -1 } };
  }
  if (prevPanel === PANEL_FRONT && nextPanel === PANEL_RIGHT) {
    // Lasche rechts an PANEL_FRONT -> Nut links an PANEL_RIGHT (Fensterwand bleibt nut-frei!)
    return { owner: 'prev', tab: { p1: [B + L, 0], p2: [B + L, H], dir: 1 } };
  }
  // PANEL_RIGHT <-> PANEL_BACK: Lasche links an PANEL_BACK -> Nut rechts an PANEL_RIGHT
  return { owner: 'next', tab: { p1: [2 * B + L, 0], p2: [2 * B + L, H], dir: -1 } };
}

function packWrapChain(
  cfg: BoxConfigMM,
  uw: number,
  uh: number,
  allowRot: boolean
): SemanticGroup[] {
  const chain: PanelId[] = [PANEL_LEFT, PANEL_FRONT, PANEL_RIGHT, PANEL_BACK];
  const allBB = groupBBox({ panels: chain, tabs: [] }, cfg);
  if (fitsOnPage(bboxW(allBB), bboxH(allBB), uw, uh, allowRot) > 0) {
    return [{ panels: chain, tabs: [] }];
  }

  // Greedy in zusammenhängende Spalten-Gruppen aufteilen
  const groupsPanels: PanelId[][] = [];
  let cur: PanelId[] = [chain[0]];

  for (let i = 1; i < chain.length; i++) {
    const nextP = chain[i];
    const cand = [...cur, nextP];
    // Vorläufige Trennlaschen für Bounding-Box-Test bestimmen
    const testTabs: SeamTab[] = [];
    const firstIdx = chain.indexOf(cand[0]);
    const lastIdx = chain.indexOf(cand[cand.length - 1]);
    if (firstIdx > 0) {
      const s = wrapSeamTab(chain[firstIdx - 1], chain[firstIdx], cfg);
      if (s.owner === 'next') testTabs.push(s.tab);
    }
    if (lastIdx < chain.length - 1) {
      const s = wrapSeamTab(chain[lastIdx], chain[lastIdx + 1], cfg);
      if (s.owner === 'prev') testTabs.push(s.tab);
    }
    const bb = groupBBox({ panels: cand, tabs: testTabs }, cfg);
    if (fitsOnPage(bboxW(bb), bboxH(bb), uw, uh, allowRot) > 0) {
      cur = cand;
    } else {
      groupsPanels.push(cur);
      cur = [nextP];
    }
  }
  groupsPanels.push(cur);

  // Für jede Trennstelle zwischen Gruppe g und g+1 die Trenn-Klebelasche am richtigen Owner anfügen
  const result: SemanticGroup[] = groupsPanels.map((panels) => ({ panels, tabs: [] }));
  for (let g = 0; g < result.length - 1; g++) {
    const prevP = result[g].panels[result[g].panels.length - 1];
    const nextP = result[g + 1].panels[0];
    const seam = wrapSeamTab(prevP, nextP, cfg);
    if (seam.owner === 'prev') {
      result[g].tabs.push(seam.tab);
    } else {
      result[g + 1].tabs.push(seam.tab);
    }
  }
  return result;
}

export function computeSemanticGroups(
  cfg: BoxConfigMM,
  uw: number,
  uh: number,
  allowRot: boolean
): SemanticGroup[] {
  if (cfg.boxStyle === 'wrap') {
    return packWrapChain(cfg, uw, uh, allowRot);
  }

  const allPanels: PanelId[] = [
    PANEL_LEFT,
    PANEL_FRONT,
    PANEL_RIGHT,
    PANEL_BOTTOM,
    PANEL_BACK,
    PANEL_LID,
  ];
  const allBB = groupBBox({ panels: allPanels, tabs: [] }, cfg);
  if (fitsOnPage(bboxW(allBB), bboxH(allBB), uw, uh, allowRot) > 0) {
    return [{ panels: allPanels, tabs: [] }];
  }

  const { L, H } = cfg;
  const tBar: PanelId[] = [PANEL_LEFT, PANEL_FRONT, PANEL_RIGHT];
  const tBB = groupBBox({ panels: tBar, tabs: [] }, cfg);
  const tFits = fitsOnPage(bboxW(tBB), bboxH(tBB), uw, uh, allowRot) > 0;

  const sideGroups: SemanticGroup[] = tFits
    ? []
    : [
        { panels: [PANEL_LEFT], tabs: [{ p1: [0, 0], p2: [0, H], dir: 1 }] },
        { panels: [PANEL_RIGHT], tabs: [{ p1: [L, 0], p2: [L, H], dir: -1 }] },
      ];

  const headItem: PanelId[] = tFits ? tBar : [PANEL_FRONT];
  const stemGroups = packStem(
    [headItem, [PANEL_BOTTOM], [PANEL_BACK], [PANEL_LID]],
    cfg,
    uw,
    uh,
    allowRot
  );

  return [...sideGroups, ...stemGroups];
}

export function groupFoldLines(group: SemanticGroup, cfg: BoxConfigMM): Segment2D[] {
  const res: Segment2D[] = [];
  for (const pid of group.panels) {
    res.push(...panelInternalFolds(pid, cfg));
  }
  const pairs: Array<[PanelId, PanelId]> =
    cfg.boxStyle === 'wrap'
      ? [
          [PANEL_LEFT, PANEL_FRONT],
          [PANEL_FRONT, PANEL_RIGHT],
          [PANEL_RIGHT, PANEL_BACK],
        ]
      : [
          [PANEL_LEFT, PANEL_FRONT],
          [PANEL_FRONT, PANEL_RIGHT],
          [PANEL_FRONT, PANEL_BOTTOM],
          [PANEL_BOTTOM, PANEL_BACK],
          [PANEL_BACK, PANEL_LID],
        ];
  for (const [a, b] of pairs) {
    if (group.panels.includes(a) && group.panels.includes(b)) {
      const f = jointFoldLine(a, b, cfg);
      if (f) res.push(f);
    }
  }
  for (const t of group.tabs) {
    res.push([t.p1, t.p2]);
  }
  return res;
}

export function groupReceivingPockets(group: SemanticGroup, cfg: BoxConfigMM): SeamTab[] {
  const { L, B, H, boxStyle } = cfg;
  if (boxStyle === 'wrap') {
    const relations: Array<{ owner: PanelId; target: PanelId; tab: SeamTab }> = [
      // PANEL_FRONT hat Lasche links -> Nut rechts an PANEL_LEFT
      { owner: PANEL_FRONT, target: PANEL_LEFT, tab: { p1: [B, 0], p2: [B, H], dir: -1 } },
      // PANEL_FRONT hat Lasche rechts -> Nut links an PANEL_RIGHT
      { owner: PANEL_FRONT, target: PANEL_RIGHT, tab: { p1: [B + L, 0], p2: [B + L, H], dir: 1 } },
      // PANEL_BACK hat Lasche links -> Nut rechts an PANEL_RIGHT
      { owner: PANEL_BACK, target: PANEL_RIGHT, tab: { p1: [2 * B + L, 0], p2: [2 * B + L, H], dir: -1 } },
    ];
    return relations
      .filter((r) => group.panels.includes(r.target) && !group.panels.includes(r.owner))
      .map((r) => r.tab);
  }

  const relations: Array<{ owner: PanelId; target: PanelId; tab: SeamTab }> = [
    { owner: PANEL_LEFT, target: PANEL_FRONT, tab: { p1: [0, 0], p2: [0, H], dir: 1 } },
    { owner: PANEL_RIGHT, target: PANEL_FRONT, tab: { p1: [L, 0], p2: [L, H], dir: -1 } },
    { owner: PANEL_BOTTOM, target: PANEL_FRONT, tab: { p1: [0, 0], p2: [L, 0], dir: -1 } },
    { owner: PANEL_BACK, target: PANEL_BOTTOM, tab: { p1: [0, -B], p2: [L, -B], dir: -1 } },
    { owner: PANEL_LID, target: PANEL_BACK, tab: { p1: [0, -B - H], p2: [L, -B - H], dir: -1 } },
  ];
  return relations
    .filter((r) => group.panels.includes(r.target) && !group.panels.includes(r.owner))
    .map((r) => r.tab);
}

export function computeAllTiles(
  cfg: BoxConfigMM,
  uw: number,
  uh: number,
  allowRot: boolean
): TileSpec[] {
  const groups = computeSemanticGroups(cfg, uw, uh, allowRot);
  const tiles: TileSpec[] = [];

  for (const group of groups) {
    const bb = groupBBox(group, cfg);
    const gw = bboxW(bb);
    const gh = bboxH(bb);
    const fit = fitsOnPage(gw, gh, uw, uh, allowRot);

    if (fit > 0) {
      const rot: 0 | 90 = fit === 2 ? 90 : 0;
      tiles.push({
        index: tiles.length,
        group,
        rot,
        clipBB: bb,
        gridRight: false,
        gridTop: false,
        isGrid: false,
        effectiveBB: bb,
        width: rot === 90 ? gh : gw,
        height: rot === 90 ? gw : gh,
      });
    } else {
      // Stufe 2: 2D-Raster-Fallback
      const seamW = cfg.seamGlue;
      const stepX0 = Math.max(15, uw - seamW);
      const stepY0 = Math.max(15, uh - seamW);
      const nx0 = Math.ceil(gw / stepX0);
      const ny0 = Math.ceil(gh / stepY0);

      const stepX90 = Math.max(15, uh - seamW);
      const stepY90 = Math.max(15, uw - seamW);
      const nx90 = Math.ceil(gw / stepX90);
      const ny90 = Math.ceil(gh / stepY90);

      const useRot = allowRot && nx90 * ny90 < nx0 * ny0;
      const rot: 0 | 90 = useRot ? 90 : 0;
      const sx = useRot ? stepX90 : stepX0;
      const sy = useRot ? stepY90 : stepY0;
      const nx = useRot ? nx90 : nx0;
      const ny = useRot ? ny90 : ny0;

      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const cx0 = bb[0] + ix * sx;
          const cy0 = bb[1] + iy * sy;
          const cx1 = Math.min(bb[2], cx0 + sx);
          const cy1 = Math.min(bb[3], cy0 + sy);
          const gridRight = ix < nx - 1;
          const gridTop = iy < ny - 1;
          const effBB: BBox = [
            cx0,
            cy0,
            cx1 + (gridRight ? seamW : 0),
            cy1 + (gridTop ? seamW : 0),
          ];
          const ew = bboxW(effBB);
          const eh = bboxH(effBB);
          tiles.push({
            index: tiles.length,
            group,
            rot,
            clipBB: [cx0, cy0, cx1, cy1],
            gridRight,
            gridTop,
            isGrid: true,
            effectiveBB: effBB,
            width: rot === 90 ? eh : ew,
            height: rot === 90 ? ew : eh,
          });
        }
      }
    }
  }

  return tiles;
}

/** Transformiert einen Punkt aus globalen Box-Koordinaten in lokale Tile-Koordinaten ([0,0] links unten). */
export function transformPointToTile(p: Vec2, tile: TileSpec): Vec2 {
  const ebb = tile.effectiveBB;
  if (tile.rot === 90) {
    return [-p[1] + ebb[3], p[0] - ebb[0]];
  }
  return [p[0] - ebb[0], p[1] - ebb[1]];
}

/** Clippt ein Liniensegment an ein achsenparalleles Rechteck (Liang-Barsky). */
export function clipSegmentToBBox(seg: Segment2D, bb: BBox): Segment2D | null {
  const [x0, y0] = seg[0];
  const [x1, y1] = seg[1];
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x0 - bb[0], bb[2] - x0, y0 - bb[1], bb[3] - y0];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-9) {
      if (q[i] < -1e-6) return null;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }

  if (t1 - t0 < 1e-5) return null;
  return [
    [x0 + t0 * dx, y0 + t0 * dy],
    [x0 + t1 * dx, y0 + t1 * dy],
  ];
}

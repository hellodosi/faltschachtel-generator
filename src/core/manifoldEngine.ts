import Module, {
  type CrossSection,
  type Manifold,
  type ManifoldToplevel,
} from 'manifold-3d';
import manifoldWasmUrl from 'manifold-3d/manifold.wasm?url';
import {
  bottomFlapPocketPolygon,
  bottomFlapPolygon,
  circlePolygon,
  dustFlapPolygon,
  flapClearance,
  rectPolygon,
  roundedRectPolygon,
  seamTabThickness3D,
  trapezoidTabPoints,
  tuckFlapPolygon,
  windowCutoutPolygon,
  windowEffectiveDims,
  wrapBottomGlueFlapPolygon,
  wrapBottomPocketPolygon,
  wrapDustFlapPolygon,
} from './boxGeometry';
import {
  clipSegmentToBBox,
  groupFoldLines,
  groupReceivingPockets,
  transformPointToTile,
} from './tiling';
import {
  BoxConfigMM,
  PANEL_BACK,
  PANEL_BOTTOM,
  PANEL_FRONT,
  PANEL_LEFT,
  PANEL_LID,
  PANEL_RIGHT,
  PanelId,
  Segment2D,
  SemanticGroup,
  TileSpec,
  Vec2,
} from './types';

let wasmPromise: Promise<ManifoldToplevel> | null = null;

export function initManifold(): Promise<ManifoldToplevel> {
  if (!wasmPromise) {
    wasmPromise = Module({
      locateFile: () => manifoldWasmUrl,
    }).then((m) => {
      m.setup();
      return m;
    });
  }
  return wasmPromise;
}

export interface MeshData3D {
  /** Flaches Array [x0, y0, z0, x1, y1, z1, ...] */
  vertices: Float32Array;
  /** Dreiecks-Indizes [i0, i1, i2, ...] */
  indices: Uint32Array;
  /** Anzahl Vertices / Dreiecke */
  vertexCount: number;
  triangleCount: number;
}

export interface BuiltTile2D {
  tile: TileSpec;
  /** 2D-Konturen (Außenkonturen CCW, Löcher CW) in lokalen Tile-Koordinaten [0..w, 0..h] */
  contours: Vec2[][];
  /** Falzlinien in lokalen Tile-Koordinaten [0..w, 0..h] */
  foldLines: Segment2D[];
}

function csFromPoly(m: ManifoldToplevel, pts: Vec2[]): CrossSection {
  return new m.CrossSection([pts]);
}

function buildPanelCrossSection(
  m: ManifoldToplevel,
  id: PanelId,
  cfg: BoxConfigMM
): CrossSection {
  const { L, B, H, thumbD, tuck, glue, glueAngle, cornerR, boxStyle, bottomStyle } = cfg;
  const clr = flapClearance(cfg);

  if (boxStyle === 'wrap') {
    if (id === PANEL_LEFT) {
      const parts: CrossSection[] = [
        csFromPoly(m, rectPolygon(0, 0, B, H)),
        csFromPoly(m, wrapDustFlapPolygon(cfg, 0, H, 1)),
        csFromPoly(
          m,
          bottomStyle === 'tuck'
            ? wrapDustFlapPolygon(cfg, 0, 0, -1)
            : wrapBottomGlueFlapPolygon(cfg, 0)
        ),
      ];
      if (glue > 0.2) {
        parts.push(csFromPoly(m, trapezoidTabPoints([0, 0], [0, H], glue, glueAngle, -1)));
      }
      const merged = m.CrossSection.union(parts);
      parts.forEach((p) => p.delete());
      return merged;
    }

    if (id === PANEL_FRONT) {
      let cs = csFromPoly(m, rectPolygon(B, 0, L, H));
      const winPoly = windowCutoutPolygon(cfg);
      if (winPoly) {
        const hole = csFromPoly(m, winPoly);
        const next = cs.subtract(hole);
        cs.delete();
        hole.delete();
        cs = next;
      }
      return cs;
    }

    if (id === PANEL_LID) {
      const parts: CrossSection[] = [csFromPoly(m, rectPolygon(B, H, L, B))];
      if (tuck > 0.2) {
        parts.push(csFromPoly(m, tuckFlapPolygon(B, L, H + B, tuck, cornerR, clr, 1)));
      }
      const merged = m.CrossSection.union(parts);
      parts.forEach((p) => p.delete());
      return merged;
    }

    if (id === PANEL_BOTTOM) {
      const parts: CrossSection[] = [csFromPoly(m, rectPolygon(B, -B, L, B))];
      if (bottomStyle === 'tuck' && tuck > 0.2) {
        parts.push(csFromPoly(m, tuckFlapPolygon(B, L, -B, tuck, cornerR, clr, -1)));
      }
      const merged = m.CrossSection.union(parts);
      parts.forEach((p) => p.delete());
      return merged;
    }

    if (id === PANEL_RIGHT) {
      const x0 = B + L;
      const parts: CrossSection[] = [
        csFromPoly(m, rectPolygon(x0, 0, B, H)),
        csFromPoly(m, wrapDustFlapPolygon(cfg, x0, H, 1)),
        csFromPoly(
          m,
          bottomStyle === 'tuck'
            ? wrapDustFlapPolygon(cfg, x0, 0, -1)
            : wrapBottomGlueFlapPolygon(cfg, x0)
        ),
      ];
      const merged = m.CrossSection.union(parts);
      parts.forEach((p) => p.delete());
      return merged;
    }

    // PANEL_BACK (Rückwand mit Daumenloch oben)
    const x0 = 2 * B + L;
    let cs = csFromPoly(m, rectPolygon(x0, 0, L, H));
    if (thumbD > 0.2) {
      const rThumb = Math.min(thumbD / 2, L / 2 - 1, H * 0.45);
      const hole = csFromPoly(m, circlePolygon(x0 + L / 2, H, rThumb, 48));
      const next = cs.subtract(hole);
      cs.delete();
      hole.delete();
      cs = next;
    }
    return cs;
  }

  // ---- T-Faltung (t_fold) ----
  if (id === PANEL_FRONT) {
    let cs = csFromPoly(m, rectPolygon(0, 0, L, H));
    if (thumbD > 0.2) {
      const rThumb = Math.min(thumbD / 2, L / 2 - 1, H * 0.45);
      const hole = csFromPoly(m, circlePolygon(L / 2, H, rThumb, 48));
      const next = cs.subtract(hole);
      cs.delete();
      hole.delete();
      cs = next;
    }
    return cs;
  }

  if (id === PANEL_LEFT) {
    const parts: CrossSection[] = [
      csFromPoly(m, rectPolygon(-B, 0, B, H)),
      csFromPoly(m, dustFlapPolygon(cfg, -1)),
      csFromPoly(m, bottomFlapPolygon(cfg, -1)),
    ];
    if (glue > 0.2) {
      parts.push(csFromPoly(m, trapezoidTabPoints([-B, 0], [-B, H], glue, glueAngle, -1)));
    }
    const merged = m.CrossSection.union(parts);
    parts.forEach((p) => p.delete());
    return merged;
  }

  if (id === PANEL_RIGHT) {
    const parts: CrossSection[] = [
      csFromPoly(m, rectPolygon(L, 0, B, H)),
      csFromPoly(m, dustFlapPolygon(cfg, 1)),
      csFromPoly(m, bottomFlapPolygon(cfg, 1)),
    ];
    if (glue > 0.2) {
      parts.push(csFromPoly(m, trapezoidTabPoints([L + B, 0], [L + B, H], glue, glueAngle, 1)));
    }
    const merged = m.CrossSection.union(parts);
    parts.forEach((p) => p.delete());
    return merged;
  }

  if (id === PANEL_BOTTOM) {
    return csFromPoly(m, rectPolygon(0, -B, L, B));
  }

  if (id === PANEL_BACK) {
    let cs = csFromPoly(m, rectPolygon(0, -B - H, L, H));
    const winPoly = windowCutoutPolygon(cfg);
    if (winPoly) {
      const hole = csFromPoly(m, winPoly);
      const next = cs.subtract(hole);
      cs.delete();
      hole.delete();
      cs = next;
    }
    return cs;
  }

  // PANEL_LID
  const parts: CrossSection[] = [csFromPoly(m, rectPolygon(0, -2 * B - H, L, B))];
  if (tuck > 0.2) {
    parts.push(csFromPoly(m, tuckFlapPolygon(0, L, -2 * B - H, tuck, cornerR, clr, -1)));
  }
  const merged = m.CrossSection.union(parts);
  parts.forEach((p) => p.delete());
  return merged;
}

function buildGroupCrossSectionGlobal(
  m: ManifoldToplevel,
  group: SemanticGroup,
  cfg: BoxConfigMM
): CrossSection {
  const parts: CrossSection[] = group.panels.map((pid) => buildPanelCrossSection(m, pid, cfg));
  for (const t of group.tabs) {
    parts.push(csFromPoly(m, trapezoidTabPoints(t.p1, t.p2, cfg.seamGlue, cfg.glueAngle, t.dir)));
  }
  const merged = m.CrossSection.union(parts);
  parts.forEach((p) => p.delete());
  return merged;
}

/** Transformiert ein CrossSection vom globalen System in lokale Tile-Koordinaten ([0,0] links unten). */
function transformCrossSectionToTile(cs: CrossSection, tile: TileSpec): CrossSection {
  const ebb = tile.effectiveBB;
  if (tile.rot === 90) {
    const r = cs.rotate(90);
    const t = r.translate([ebb[3], -ebb[0]]);
    r.delete();
    return t;
  }
  return cs.translate([-ebb[0], -ebb[1]]);
}

/** Transformiert ein 3D-Manifold vom globalen System in lokale Tile-Koordinaten. */
function transformManifoldToTile(man: Manifold, tile: TileSpec): Manifold {
  const ebb = tile.effectiveBB;
  if (tile.rot === 90) {
    const r = man.rotate([0, 0, 90]);
    const t = r.translate([ebb[3], -ebb[0], 0]);
    r.delete();
    return t;
  }
  return man.translate([-ebb[0], -ebb[1], 0]);
}

function buildTileCrossSectionGlobal(
  m: ManifoldToplevel,
  tile: TileSpec,
  cfg: BoxConfigMM
): CrossSection {
  const grp = buildGroupCrossSectionGlobal(m, tile.group, cfg);
  if (!tile.isGrid) return grp;

  const [cx0, cy0, cx1, cy1] = tile.clipBB;
  const cw = cx1 - cx0;
  const ch = cy1 - cy0;
  const seamW = cfg.seamGlue;

  const clipRect = csFromPoly(m, rectPolygon(cx0, cy0, cw, ch));
  const main = grp.intersect(clipRect);
  clipRect.delete();

  const pieces: CrossSection[] = [main];

  // Raster-Klebelasche rechts (nur wo Material die Schnittkante x=cx1 trifft)
  if (tile.gridRight) {
    const stripMask = csFromPoly(m, rectPolygon(cx1 - 0.15, cy0, 0.3, ch));
    const strip = grp.intersect(stripMask);
    stripMask.delete();
    const polys = strip.toPolygons();
    strip.delete();
    for (const poly of polys) {
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [, y] of poly) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (maxY - minY > 0.2) {
        pieces.push(csFromPoly(m, rectPolygon(cx1 - 0.05, minY, seamW + 0.05, maxY - minY)));
      }
    }
  }

  // Raster-Klebelasche oben (nur wo Material die Schnittkante y=cy1 trifft)
  if (tile.gridTop) {
    const stripMask = csFromPoly(m, rectPolygon(cx0, cy1 - 0.15, cw, 0.3));
    const strip = grp.intersect(stripMask);
    stripMask.delete();
    const polys = strip.toPolygons();
    strip.delete();
    for (const poly of polys) {
      let minX = Infinity;
      let maxX = -Infinity;
      for (const [x] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      if (maxX - minX > 0.2) {
        pieces.push(csFromPoly(m, rectPolygon(minX, cy1 - 0.05, maxX - minX, seamW + 0.05)));
      }
    }
  }

  grp.delete();
  const merged = m.CrossSection.union(pieces);
  pieces.forEach((p) => p.delete());
  return merged;
}

/** Berechnet alle 2D-Konturen und Falzlinien eines Tiles im lokalen Koordinatensystem. */
export function buildTile2D(
  m: ManifoldToplevel,
  tile: TileSpec,
  cfg: BoxConfigMM
): BuiltTile2D {
  const globalCS = buildTileCrossSectionGlobal(m, tile, cfg);
  const localCS = transformCrossSectionToTile(globalCS, tile);
  const contours = localCS.toPolygons() as Vec2[][];
  globalCS.delete();
  localCS.delete();

  // Falzlinien sammeln & ggf. an clipBB clippen
  const rawFolds = groupFoldLines(tile.group, cfg);
  const clippedGlobal: Segment2D[] = [];

  for (const f of rawFolds) {
    if (!tile.isGrid) {
      clippedGlobal.push(f);
    } else {
      const c = clipSegmentToBBox(f, tile.clipBB);
      if (c) clippedGlobal.push(c);
    }
  }

  // Bei Raster-Teilung: Klebelinien an den Schnittkanten hinzufügen (wo Material liegt)
  if (tile.isGrid && (tile.gridRight || tile.gridTop)) {
    const grp = buildGroupCrossSectionGlobal(m, tile.group, cfg);
    const [cx0, cy0, cx1, cy1] = tile.clipBB;
    if (tile.gridRight) {
      const stripMask = csFromPoly(m, rectPolygon(cx1 - 0.15, cy0, 0.3, cy1 - cy0));
      const strip = grp.intersect(stripMask);
      stripMask.delete();
      for (const poly of strip.toPolygons()) {
        let minY = Infinity;
        let maxY = -Infinity;
        for (const [, y] of poly) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        if (maxY - minY > 0.2) clippedGlobal.push([[cx1, minY], [cx1, maxY]]);
      }
      strip.delete();
    }
    if (tile.gridTop) {
      const stripMask = csFromPoly(m, rectPolygon(cx0, cy1 - 0.15, cx1 - cx0, 0.3));
      const strip = grp.intersect(stripMask);
      stripMask.delete();
      for (const poly of strip.toPolygons()) {
        let minX = Infinity;
        let maxX = -Infinity;
        for (const [x] of poly) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
        if (maxX - minX > 0.2) clippedGlobal.push([[minX, cy1], [maxX, cy1]]);
      }
      strip.delete();
    }
    grp.delete();
  }

  const foldLines: Segment2D[] = clippedGlobal.map(([a, b]) => [
    transformPointToTile(a, tile),
    transformPointToTile(b, tile),
  ]);

  return { tile, contours, foldLines };
}

/** Erzeugt eine 3D-Falznut entlang p1 -> p2 im globalen Koordinatensystem. */
function buildFoldGroove3D(
  m: ManifoldToplevel,
  p1: Vec2,
  p2: Vec2,
  matT: number,
  foldT: number,
  profile: 'v_nut' | 'flach_nut',
  grooveWOverride: number
): Manifold | null {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy);
  const depth = matT - foldT;
  if (len <= 0.05 || depth <= 0.01) return null;

  const angDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const eps = 0.05;
  const over = 0.2;

  let profilePts: Vec2[];
  if (profile === 'flach_nut') {
    const gw = grooveWOverride > 0 ? grooveWOverride : Math.max(0.8, matT * 1.4);
    profilePts = [
      [-gw / 2, foldT],
      [gw / 2, foldT],
      [gw / 2, matT + eps],
      [-gw / 2, matT + eps],
    ];
  } else {
    const baseW = grooveWOverride > 0 ? grooveWOverride : Math.max(0.4, foldT * 2);
    const topW = baseW + 2 * (depth + eps);
    profilePts = [
      [-baseW / 2, foldT],
      [baseW / 2, foldT],
      [topW / 2, matT + eps],
      [-topW / 2, matT + eps],
    ];
  }

  const cs = csFromPoly(m, profilePts);
  const ext = cs.extrude(len + 2 * over);
  cs.delete();

  // Extrusion geht entlang +Z; rotieren sodass Querschnitt in YZ liegt und Extrusion entlang +X läuft:
  // rotate([90, 0, 90]) entspricht in OpenSCAD: zuerst X=90°, dann Z=90°
  const r1 = ext.rotate([90, 0, 90]);
  ext.delete();
  const t1 = r1.translate([-over, 0, 0]);
  r1.delete();
  const r2 = t1.rotate([0, 0, angDeg]);
  t1.delete();
  const t2 = r2.translate([p1[0], p1[1], 0]);
  r2.delete();
  return t2;
}

/** Baut das 100 % wasserdichte 3D-Mesh für ein Tile (inkl. 0,2 mm Falz-Scharniere & Klebenuten). */
export function buildTile3DMesh(
  m: ManifoldToplevel,
  tile: TileSpec,
  cfg: BoxConfigMM
): MeshData3D {
  const actualT = Math.max(cfg.matT, cfg.foldT3D);
  const foldT = cfg.foldT3D;
  const eps = 0.05;

  // 1. Grundkörper (global)
  const tileCS = buildTileCrossSectionGlobal(m, tile, cfg);
  let body = tileCS.extrude(actualT);
  tileCS.delete();

  const cutouts: Manifold[] = [];

  // 2. Falznuten (0,2 mm Filmscharniere)
  if (actualT > foldT + 0.01) {
    const folds = groupFoldLines(tile.group, cfg);
    const grooveList: Manifold[] = [];
    for (const [p1, p2] of folds) {
      const g = buildFoldGroove3D(
        m,
        p1,
        p2,
        actualT,
        foldT,
        cfg.foldProfile3D,
        cfg.foldGrooveWOverride
      );
      if (g) grooveList.push(g);
    }
    if (tile.isGrid) {
      const [cx0, cy0, cx1, cy1] = tile.clipBB;
      if (tile.gridRight) {
        const g = buildFoldGroove3D(
          m,
          [cx1, cy0],
          [cx1, cy1],
          actualT,
          foldT,
          cfg.foldProfile3D,
          cfg.foldGrooveWOverride
        );
        if (g) grooveList.push(g);
      }
      if (tile.gridTop) {
        const g = buildFoldGroove3D(
          m,
          [cx0, cy1],
          [cx1, cy1],
          actualT,
          foldT,
          cfg.foldProfile3D,
          cfg.foldGrooveWOverride
        );
        if (g) grooveList.push(g);
      }
    }

    if (grooveList.length > 0) {
      let mergedGrooves = m.Manifold.union(grooveList);
      grooveList.forEach((g) => g.delete());
      if (tile.isGrid) {
        const [cx0, cy0, cx1, cy1] = tile.clipBB;
        const maskCS = csFromPoly(m, rectPolygon(cx0 - 0.05, cy0 - 0.05, cx1 - cx0 + 0.1, cy1 - cy0 + 0.1));
        const mask3D = maskCS.extrude(actualT + 1);
        maskCS.delete();
        const clipped = mergedGrooves.intersect(mask3D);
        mergedGrooves.delete();
        mask3D.delete();
        mergedGrooves = clipped;
      }
      cutouts.push(mergedGrooves);
    }
  }

  // 3. 3D-Klebenuten & Laschen-Abflachungen
  if (cfg.joineryMode3D !== 'aus' && actualT > foldT + 0.25) {
    const tabT = seamTabThickness3D(actualT, foldT);
    const clr = cfg.joineryClearance3D;
    const panels = tile.group.panels;
    const tabs = tile.group.tabs;
    const pockets = groupReceivingPockets(tile.group, cfg);
    const joineryList: Manifold[] = [];

    const addOffsetExtrude = (pts: Vec2[], off: number, zStart: number, height: number) => {
      const raw = csFromPoly(m, pts);
      const shaped = off !== 0 ? raw.offset(off, 'Miter') : raw;
      if (shaped !== raw) raw.delete();
      const ext = shaped.extrude(height);
      shaped.delete();
      const moved = ext.translate([0, 0, zStart]);
      ext.delete();
      joineryList.push(moved);
    };

    // A) Trenn-Klebelaschen & Empfangs-Nuten
    if (cfg.joineryMode3D === 'nur_trennlaschen' || cfg.joineryMode3D === 'alle') {
      for (const t of tabs) {
        const pts = trapezoidTabPoints(t.p1, t.p2, cfg.seamGlue, cfg.glueAngle, t.dir);
        addOffsetExtrude(pts, 0.02, tabT, actualT - tabT + eps);
      }
      for (const p of pockets) {
        const pts = trapezoidTabPoints(p.p1, p.p2, cfg.seamGlue, cfg.glueAngle, p.dir);
        addOffsetExtrude(pts, clr, actualT - tabT, tabT + eps);
      }
    }

    // B) Reguläre Klebelaschen & Empfangs-Nuten
    if (cfg.joineryMode3D === 'alle') {
      const { L, B, H, glue, glueAngle, boxStyle, bottomStyle } = cfg;
      if (boxStyle === 'wrap') {
        // 1 einzige Seiten-Klebelasche links an PANEL_LEFT -> Nut rechts an PANEL_BACK
        if (panels.includes(PANEL_LEFT) && glue > 0.2) {
          addOffsetExtrude(
            trapezoidTabPoints([0, 0], [0, H], glue, glueAngle, -1),
            0.02,
            tabT,
            actualT - tabT + eps
          );
        }
        if (panels.includes(PANEL_BACK) && glue > 0.2) {
          addOffsetExtrude(
            trapezoidTabPoints([2 * B + 2 * L, 0], [2 * B + 2 * L, H], glue, glueAngle, -1),
            clr,
            actualT - tabT,
            tabT + eps
          );
        }
        // Falls geklebter Boden: Boden-Klebelaschen an PANEL_LEFT/RIGHT -> Nuten im Boden (PANEL_BOTTOM)
        if (bottomStyle === 'glued') {
          if (panels.includes(PANEL_LEFT)) {
            addOffsetExtrude(wrapBottomGlueFlapPolygon(cfg, 0), 0.02, tabT, actualT - tabT + eps);
          }
          if (panels.includes(PANEL_RIGHT)) {
            addOffsetExtrude(wrapBottomGlueFlapPolygon(cfg, B + L), 0.02, tabT, actualT - tabT + eps);
          }
          if (panels.includes(PANEL_BOTTOM)) {
            addOffsetExtrude(wrapBottomPocketPolygon(cfg, -1), clr, actualT - tabT, tabT + eps);
            addOffsetExtrude(wrapBottomPocketPolygon(cfg, 1), clr, actualT - tabT, tabT + eps);
          }
        }
      } else {
        // t_fold: 2 seitliche Klebelaschen + 2 Bodenlaschen
        if (panels.includes(PANEL_LEFT)) {
          if (glue > 0.2) {
            addOffsetExtrude(
              trapezoidTabPoints([-B, 0], [-B, H], glue, glueAngle, -1),
              0.02,
              tabT,
              actualT - tabT + eps
            );
          }
          addOffsetExtrude(bottomFlapPolygon(cfg, -1), 0.02, tabT, actualT - tabT + eps);
        }
        if (panels.includes(PANEL_RIGHT)) {
          if (glue > 0.2) {
            addOffsetExtrude(
              trapezoidTabPoints([L + B, 0], [L + B, H], glue, glueAngle, 1),
              0.02,
              tabT,
              actualT - tabT + eps
            );
          }
          addOffsetExtrude(bottomFlapPolygon(cfg, 1), 0.02, tabT, actualT - tabT + eps);
        }
        if (panels.includes(PANEL_BACK) && glue > 0.2) {
          addOffsetExtrude(
            trapezoidTabPoints([0, -B - H], [0, -B], glue, glueAngle, 1),
            clr,
            actualT - tabT,
            tabT + eps
          );
          addOffsetExtrude(
            trapezoidTabPoints([L, -B - H], [L, -B], glue, glueAngle, -1),
            clr,
            actualT - tabT,
            tabT + eps
          );
        }
        if (panels.includes(PANEL_BOTTOM)) {
          addOffsetExtrude(bottomFlapPocketPolygon(cfg, -1), clr, actualT - tabT, tabT + eps);
          addOffsetExtrude(bottomFlapPocketPolygon(cfg, 1), clr, actualT - tabT, tabT + eps);
        }
      }
    }

    if (joineryList.length > 0) {
      let mergedJoinery = m.Manifold.union(joineryList);
      joineryList.forEach((j) => j.delete());
      if (tile.isGrid) {
        const [cx0, cy0, cx1, cy1] = tile.clipBB;
        const maskCS = csFromPoly(m, rectPolygon(cx0 - 0.05, cy0 - 0.05, cx1 - cx0 + 0.1, cy1 - cy0 + 0.1));
        const mask3D = maskCS.extrude(actualT + 1);
        maskCS.delete();
        const clipped = mergedJoinery.intersect(mask3D);
        mergedJoinery.delete();
        mask3D.delete();
        mergedJoinery = clipped;
      }
      cutouts.push(mergedJoinery);
    }
  }

  // 4. Alles sauber abziehen
  if (cutouts.length > 0) {
    const allCuts = cutouts.length === 1 ? cutouts[0] : m.Manifold.union(cutouts);
    if (cutouts.length > 1) cutouts.forEach((c) => c.delete());
    const next = body.subtract(allCuts);
    body.delete();
    allCuts.delete();
    body = next;
  }

  // 5. In lokale Tile-Koordinaten verschieben/drehen
  const localBody = transformManifoldToTile(body, tile);
  body.delete();

  // 6. Mesh extrahieren
  const mesh = localBody.getMesh();
  const numProp = mesh.numProp;
  const vertCount = mesh.numVert;
  const vertices = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    vertices[i * 3] = mesh.vertProperties[i * numProp];
    vertices[i * 3 + 1] = mesh.vertProperties[i * numProp + 1];
    vertices[i * 3 + 2] = mesh.vertProperties[i * numProp + 2];
  }
  const indices = new Uint32Array(mesh.triVerts);

  localBody.delete();

  return {
    vertices,
    indices,
    vertexCount: vertCount,
    triangleCount: indices.length / 3,
  };
}

export interface FoldedBoxMeshes {
  bottom: MeshData3D;
  frontWindowWall: MeshData3D;
  backThumbWall: MeshData3D;
  sideWall: MeshData3D;
  dustFlap: MeshData3D;
  lid: MeshData3D;
  tuckFlap: MeshData3D | null;
}

function manifoldToMeshData(man: Manifold): MeshData3D {
  const mesh = man.getMesh();
  const numProp = mesh.numProp;
  const vertCount = mesh.numVert;
  const vertices = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    vertices[i * 3] = mesh.vertProperties[i * numProp];
    vertices[i * 3 + 1] = mesh.vertProperties[i * numProp + 1];
    vertices[i * 3 + 2] = mesh.vertProperties[i * numProp + 2];
  }
  const indices = new Uint32Array(mesh.triVerts);
  return {
    vertices,
    indices,
    vertexCount: vertCount,
    triangleCount: indices.length / 3,
  };
}

/**
 * Erzeugt die Einzel-Panel-Meshes für die zusammengefaltete 3D-Vorschau.
 * Alle Panels liegen in ihrer lokalen XY-Ebene ab Ursprung [0, 0] mit Dicke t entlang +Z.
 */
export function buildFoldedBoxMeshes(
  m: ManifoldToplevel,
  cfg: BoxConfigMM
): FoldedBoxMeshes {
  const { L, B, H, thumbD, tuck, cornerR } = cfg;
  const t = Math.max(0.35, cfg.matT);
  const clr = flapClearance(cfg);

  const extrudePoly = (pts: Vec2[], thickness = t): MeshData3D => {
    const cs = csFromPoly(m, pts);
    const man = cs.extrude(thickness);
    cs.delete();
    const data = manifoldToMeshData(man);
    man.delete();
    return data;
  };

  // 1. Boden [0..L] x [0..B]
  const bottom = extrudePoly(rectPolygon(0, 0, L, B));

  // 2. Vorderseite (Schauseite mit optionalem Sichtfenster) [0..L] x [0..H]
  let winCS = csFromPoly(m, rectPolygon(0, 0, L, H));
  if (cfg.windowEnabled) {
    const wd = windowEffectiveDims(cfg);
    if (wd.w > 1.0 && wd.h > 1.0) {
      const hole = csFromPoly(m, roundedRectPolygon(L / 2, H / 2 + wd.oy, wd.w, wd.h, wd.r));
      const next = winCS.subtract(hole);
      winCS.delete();
      hole.delete();
      winCS = next;
    }
  }
  const winMan = winCS.extrude(t);
  winCS.delete();
  const frontWindowWall = manifoldToMeshData(winMan);
  winMan.delete();

  // 3. Rückseite (mit Daumenloch oben) [0..L] x [0..H]
  let thumbCS = csFromPoly(m, rectPolygon(0, 0, L, H));
  if (thumbD > 0.2) {
    const rThumb = Math.min(thumbD / 2, L / 2 - 1, H * 0.45);
    const hole = csFromPoly(m, circlePolygon(L / 2, H, rThumb, 48));
    const next = thumbCS.subtract(hole);
    thumbCS.delete();
    hole.delete();
    thumbCS = next;
  }
  const thumbMan = thumbCS.extrude(t);
  thumbCS.delete();
  const backThumbWall = manifoldToMeshData(thumbMan);
  thumbMan.delete();

  // 4. Seitenwand [0..B] x [0..H]
  const sideWall = extrudePoly(rectPolygon(0, 0, B, H));

  // 5. Obere Staublasche lokal [0..B] x [0..dh] (aus dustFlapPolygon normalisiert)
  const rawDust = dustFlapPolygon(cfg, -1).map(([x, y]): Vec2 => [x + B, y - H]);
  const dustFlap = extrudePoly(rawDust);

  // 6. Deckel [0..L] x [0..B]
  const lid = extrudePoly(rectPolygon(0, 0, L, B));

  // 7. Einstecklasche lokal [0..L] x [0..tuck] (Y=0 ist Falzkante, Y=+tuck ist abgerundete Spitze)
  let tuckFlap: MeshData3D | null = null;
  if (tuck > 0.2) {
    // tuckFlapPolygon geht von yEdge=0 nach -tuck -> Y spiegeln auf [0..+tuck]
    const rawTuck = tuckFlapPolygon(0, L, 0, tuck, cornerR, clr, -1)
      .map(([x, y]): Vec2 => [x, -y])
      .reverse();
    tuckFlap = extrudePoly(rawTuck);
  }

  return {
    bottom,
    frontWindowWall,
    backThumbWall,
    sideWall,
    dustFlap,
    lid,
    tuckFlap,
  };
}

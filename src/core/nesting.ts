import { type CrossSection, type ManifoldToplevel } from 'manifold-3d';
import { BuiltTile2D, MeshData3D } from './manifoldEngine';
import { PageInfo, Vec2 } from './types';

export interface PlacedPart {
  built2D: BuiltTile2D;
  /** Position innerhalb des Sheet-Inhalts (ab [0,0] links unten) */
  x: number;
  y: number;
  /** Zusätzliche 90°-Drehung beim Nesting (0 oder 90 gegen Uhrzeigersinn) */
  extraRot: 0 | 90;
  /** Breite & Höhe nach extraRot */
  width: number;
  height: number;
}

export interface PackedSheet {
  sheetIndex: number;
  parts: PlacedPart[];
  contentWidth: number;
  contentHeight: number;
}

/** Transformiert einen lokalen Tile-Punkt (aus built2D) in Sheet-Koordinaten. */
export function transformPlacedPoint(p: Vec2, part: PlacedPart): Vec2 {
  if (part.extraRot === 90) {
    // 90° gegen Uhrzeigersinn: [0..w0, 0..h0] -> [0..h0, 0..w0]
    const h0 = part.built2D.tile.height;
    return [part.x + (h0 - p[1]), part.y + p[0]];
  }
  return [part.x + p[0], part.y + p[1]];
}

/** Transformiert ein 3D-Mesh (in lokalen Tile-Koordinaten) an seine platzierte Position auf der Platte. */
export function transformPlacedMesh(mesh: MeshData3D, part: PlacedPart): MeshData3D {
  const outVerts = new Float32Array(mesh.vertices.length);
  const h0 = part.built2D.tile.height;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const vx = mesh.vertices[i * 3];
    const vy = mesh.vertices[i * 3 + 1];
    const vz = mesh.vertices[i * 3 + 2];
    if (part.extraRot === 90) {
      outVerts[i * 3] = part.x + (h0 - vy);
      outVerts[i * 3 + 1] = part.y + vx;
    } else {
      outVerts[i * 3] = part.x + vx;
      outVerts[i * 3 + 1] = part.y + vy;
    }
    outVerts[i * 3 + 2] = vz;
  }
  return {
    vertices: outVerts,
    indices: mesh.indices,
    vertexCount: mesh.vertexCount,
    triangleCount: mesh.triangleCount,
  };
}

/** Punkt-in-Polygon (Ray-Casting) für schnelle Rasterisierung auf das grobe Vorfilter-Grid. */
function pointInContours(px: number, py: number, contours: Vec2[][]): boolean {
  let inside = false;
  for (const poly of contours) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const intersect =
        yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
  }
  return inside;
}

interface RasterMask {
  cols: number;
  rows: number;
  occupiedCells: Array<[number, number]>;
}

/** Rasterisiert eine 2D-Kontur auf ein grobes Grid (cellSize mm) für blitzschnelle Vorfilterung. */
function buildRasterMask(
  contours: Vec2[][],
  w: number,
  h: number,
  cellSize: number
): RasterMask {
  const cols = Math.max(1, Math.ceil(w / cellSize));
  const rows = Math.max(1, Math.ceil(h / cellSize));
  const occupiedCells: Array<[number, number]> = [];

  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * cellSize;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellSize;
      if (pointInContours(cx, cy, contours)) {
        occupiedCells.push([c, r]);
      }
    }
  }
  // Falls sehr dünnes Teil keine Zellmitte trifft, zumindest Eckzellen markieren
  if (occupiedCells.length === 0) {
    occupiedCells.push([0, 0]);
  }
  return { cols, rows, occupiedCells };
}

function rotateContours90(contours: Vec2[][], h0: number): Vec2[][] {
  return contours.map((poly) => poly.map(([x, y]): Vec2 => [h0 - y, x]));
}

interface SheetState {
  parts: PlacedPart[];
  /** Vereinigte 2D-Form aller bereits platzierten Teile (aufgeblasen um partGap) */
  inflatedOccupiedCS: CrossSection;
  /** Grobes Occupancy-Grid (1 = belegt) */
  grid: Uint8Array;
  gridCols: number;
  gridRows: number;
}

/**
 * Packt alle Teile (BuiltTile2D) platzsparend und polygon-genau auf so wenige
 * Seiten / Druckplatten wie möglich (z. B. Deckel direkt in die Lücke neben dem T-Stamm).
 */
export function packTilesOntoSheets(
  m: ManifoldToplevel,
  builtTiles: BuiltTile2D[],
  page: PageInfo,
  allowRotate: boolean,
  partGap = 4.0
): PackedSheet[] {
  if (builtTiles.length === 0) return [];

  // Unbegrenzt oder nur 1 Teil -> keine Packung nötig
  if (builtTiles.length === 1 || page.usableW <= 0 || page.usableH <= 0) {
    const first = builtTiles[0];
    return [
      {
        sheetIndex: 0,
        parts: [
          {
            built2D: first,
            x: 0,
            y: 0,
            extraRot: 0,
            width: first.tile.width,
            height: first.tile.height,
          },
        ],
        contentWidth: first.tile.width,
        contentHeight: first.tile.height,
      },
    ];
  }

  const uw = page.usableW;
  const uh = page.usableH;
  const cellSize = 4.0; // 4 mm Raster für blitzschnelle Kandidatensuche
  const gridCols = Math.max(1, Math.ceil(uw / cellSize));
  const gridRows = Math.max(1, Math.ceil(uh / cellSize));

  // Nach Fläche absteigend sortieren (große T-Form zuerst, kleine Teile in die Lücken!)
  const sorted = [...builtTiles].sort(
    (a, b) => b.tile.width * b.tile.height - a.tile.width * a.tile.height
  );

  const sheets: SheetState[] = [];

  const markGrid = (
    sheet: SheetState,
    mask: RasterMask,
    ox: number,
    oy: number
  ): void => {
    const gc0 = Math.floor(ox / cellSize);
    const gr0 = Math.floor(oy / cellSize);
    for (const [dc, dr] of mask.occupiedCells) {
      const c = gc0 + dc;
      const r = gr0 + dr;
      if (c >= 0 && c < sheet.gridCols && r >= 0 && r < sheet.gridRows) {
        sheet.grid[r * sheet.gridCols + c] = 1;
      }
    }
  };

  const gridFits = (
    sheet: SheetState,
    mask: RasterMask,
    gc0: number,
    gr0: number
  ): boolean => {
    for (const [dc, dr] of mask.occupiedCells) {
      const c = gc0 + dc;
      const r = gr0 + dr;
      if (c < 0 || c >= sheet.gridCols || r < 0 || r >= sheet.gridRows) return false;
      if (sheet.grid[r * sheet.gridCols + c] !== 0) return false;
    }
    return true;
  };

  for (const bt of sorted) {
    const w0 = bt.tile.width;
    const h0 = bt.tile.height;

    const orientations: Array<{
      extraRot: 0 | 90;
      w: number;
      h: number;
      contours: Vec2[][];
      mask: RasterMask;
      baseCS: CrossSection;
    }> = [];

    // Orientierung 0°
    if (w0 <= uw + 0.05 && h0 <= uh + 0.05) {
      orientations.push({
        extraRot: 0,
        w: w0,
        h: h0,
        contours: bt.contours,
        mask: buildRasterMask(bt.contours, w0, h0, cellSize),
        baseCS: new m.CrossSection(bt.contours),
      });
    }
    // Orientierung 90° (falls erlaubt und sinnvoll verschieden)
    if (allowRotate && Math.abs(w0 - h0) > 0.5 && h0 <= uw + 0.05 && w0 <= uh + 0.05) {
      const rotC = rotateContours90(bt.contours, h0);
      orientations.push({
        extraRot: 90,
        w: h0,
        h: w0,
        contours: rotC,
        mask: buildRasterMask(rotC, h0, w0, cellSize),
        baseCS: new m.CrossSection(rotC),
      });
    }
    // Fallback, falls ein Teil durch Rundung minimal größer ist
    if (orientations.length === 0) {
      orientations.push({
        extraRot: 0,
        w: w0,
        h: h0,
        contours: bt.contours,
        mask: buildRasterMask(bt.contours, w0, h0, cellSize),
        baseCS: new m.CrossSection(bt.contours),
      });
    }

    let placed = false;

    // 1. Versuche auf bestehenden Seiten einen kollisionsfreien Platz zu finden
    for (const sheet of sheets) {
      let bestFound: {
        x: number;
        y: number;
        ori: (typeof orientations)[number];
        score: number;
      } | null = null;

      for (const ori of orientations) {
        const maxX = Math.max(0, uw - ori.w);
        const maxY = Math.max(0, uh - ori.h);
        const maxGC = Math.floor(maxX / cellSize);
        const maxGR = Math.floor(maxY / cellSize);

        // Kandidaten-Positionen testen: von unten nach oben, rechts & links
        for (let gr = 0; gr <= maxGR; gr++) {
          const py = Math.min(maxY, gr * cellSize);
          // Zuerst von rechts nach links (füllt z.B. Lücke unten rechts am T), dann links
          for (let gc = maxGC; gc >= 0; gc--) {
            const px = Math.min(maxX, gc * cellSize);
            if (!gridFits(sheet, ori.mask, gc, gr)) continue;

            // Exakte Polygon-Kollisionsprüfung mit Manifold CrossSection!
            const movedCS = ori.baseCS.translate([px, py]);
            const inter = sheet.inflatedOccupiedCS.intersect(movedCS);
            const empty = inter.isEmpty();
            inter.delete();
            movedCS.delete();

            if (empty) {
              // Bevorzuge tiefe Y-Positionen (kompakt unten in der Lücke)
              const score = py * 10 + (maxX - px);
              if (!bestFound || score < bestFound.score) {
                bestFound = { x: px, y: py, ori, score };
              }
              break; // In dieser Zeile haben wir rechts außen einen sauberen Treffer
            }
          }
          if (bestFound && gr > Math.floor(bestFound.y / cellSize) + 2) {
            break; // Bereits sehr kompakte Position gefunden
          }
        }
      }

      if (bestFound) {
        const { x, y, ori } = bestFound;
        sheet.parts.push({
          built2D: bt,
          x,
          y,
          extraRot: ori.extraRot,
          width: ori.w,
          height: ori.h,
        });
        const moved = ori.baseCS.translate([x, y]);
        const inflated = moved.offset(partGap, 'Miter');
        moved.delete();
        const nextOcc = sheet.inflatedOccupiedCS.add(inflated);
        sheet.inflatedOccupiedCS.delete();
        inflated.delete();
        sheet.inflatedOccupiedCS = nextOcc;
        markGrid(sheet, ori.mask, x, y);
        placed = true;
        break;
      }
    }

    // 2. Kein Platz auf bestehenden Seiten -> neue Seite öffnen
    if (!placed) {
      const ori = orientations[0];
      const inflated = ori.baseCS.offset(partGap, 'Miter');
      const newSheet: SheetState = {
        parts: [
          {
            built2D: bt,
            x: 0,
            y: 0,
            extraRot: ori.extraRot,
            width: ori.w,
            height: ori.h,
          },
        ],
        inflatedOccupiedCS: inflated,
        grid: new Uint8Array(gridCols * gridRows),
        gridCols,
        gridRows,
      };
      markGrid(newSheet, ori.mask, 0, 0);
      sheets.push(newSheet);
    }

    // Temporäre Basis-CrossSections freigeben
    orientations.forEach((o) => o.baseCS.delete());
  }

  // Ergebnis normalisieren & WASM-Speicher aufräumen
  const result: PackedSheet[] = sheets.map((s, idx) => {
    s.inflatedOccupiedCS.delete();

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of s.parts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + p.width > maxX) maxX = p.x + p.width;
      if (p.y + p.height > maxY) maxY = p.y + p.height;
    }

    const normalizedParts = s.parts.map((p) => ({
      ...p,
      x: p.x - minX,
      y: p.y - minY,
    }));

    return {
      sheetIndex: idx,
      parts: normalizedParts,
      contentWidth: maxX - minX,
      contentHeight: maxY - minY,
    };
  });

  return result;
}

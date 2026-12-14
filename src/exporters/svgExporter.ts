import JSZip from 'jszip';
import { PackedSheet, transformPlacedPoint } from '../core/nesting';
import { BoxConfigMM, PageInfo, PlotterFoldMode, Segment2D, Vec2 } from '../core/types';
import { buildFileSlug, triggerBlobDownload } from './download';

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

export interface SVGExportOptions {
  foldMode: PlotterFoldMode;
  dashLength: number; // mm (für 'perforate')
  gapLength: number;  // mm (für 'perforate')
}

/**
 * Zerlegt eine Falzlinie a -> b in echte einzelne Schnitt-Segmente (ohne CSS stroke-dasharray),
 * damit Cricut, Silhouette, Brother & Laser die Perforation zuverlässig als Einzelschnitte ausführen.
 */
export function buildPerforatedSegments(
  a: Vec2,
  b: Vec2,
  dashLen: number,
  gapLen: number
): Segment2D[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const total = Math.hypot(dx, dy);
  if (total < 0.2) return [];

  const d = Math.max(0.5, dashLen);
  const g = Math.max(0.5, gapLen);
  const ux = dx / total;
  const uy = dy / total;

  // Kleiner Steg an beiden Enden (halbe Lücke), damit Ecken nicht ausreißen
  const endMargin = Math.min(g * 0.5, total * 0.12);
  const usable = total - 2 * endMargin;
  if (usable <= 0.3) return [];

  const step = d + g;
  const count = Math.max(1, Math.floor((usable + g) / step));
  const span = (count - 1) * step + Math.min(d, usable);
  const startOffset = (total - span) / 2;

  const segs: Segment2D[] = [];
  for (let i = 0; i < count; i++) {
    const t0 = startOffset + i * step;
    const t1 = Math.min(t0 + d, total - endMargin * 0.2);
    if (t1 - t0 >= 0.2) {
      segs.push([
        [a[0] + ux * t0, a[1] + uy * t0],
        [a[0] + ux * t1, a[1] + uy * t1],
      ]);
    }
  }
  return segs;
}

/**
 * Erzeugt eine plotter- und lasertaugliche SVG-Datei in exakten mm für ein PackedSheet:
 * - 'perforate': Außenkontur (#cut) + echte Einzelschnitte (#perforate), beide Schwarz
 * - 'score':     Außenkontur (#cut, Rot) + durchgezogene Falzlinien (#score, Blau)
 * - 'none':      nur Außenkontur (#cut, Schwarz)
 */
export function buildSheetSVGString(
  sheet: PackedSheet,
  page: PageInfo,
  options: SVGExportOptions = { foldMode: 'perforate', dashLength: 3, gapLength: 2 }
): string {
  const pw = page.width > 0 ? page.width : sheet.contentWidth + 10;
  const ph = page.height > 0 ? page.height : sheet.contentHeight + 10;
  const offX = (pw - sheet.contentWidth) / 2;
  const offY = (ph - sheet.contentHeight) / 2;

  const toSvgX = (x: number) => offX + x;
  const toSvgY = (y: number) => ph - (offY + y);

  const cutPaths: string[] = [];
  const foldLines: string[] = [];

  for (const part of sheet.parts) {
    for (const poly of part.built2D.contours) {
      if (poly.length < 2) continue;
      const cmds = poly.map((rawPt, i) => {
        const p = transformPlacedPoint(rawPt, part);
        return `${i === 0 ? 'M' : 'L'} ${fmt(toSvgX(p[0]))} ${fmt(toSvgY(p[1]))}`;
      });
      cutPaths.push(`    <path d="${cmds.join(' ')} Z" />`);
    }

    if (options.foldMode !== 'none') {
      for (const [rawA, rawB] of part.built2D.foldLines) {
        const a = transformPlacedPoint(rawA, part);
        const b = transformPlacedPoint(rawB, part);

        if (options.foldMode === 'perforate') {
          const segs = buildPerforatedSegments(a, b, options.dashLength, options.gapLength);
          for (const [s0, s1] of segs) {
            foldLines.push(
              `    <line x1="${fmt(toSvgX(s0[0]))}" y1="${fmt(toSvgY(s0[1]))}" x2="${fmt(toSvgX(s1[0]))}" y2="${fmt(toSvgY(s1[1]))}" />`
            );
          }
        } else {
          // 'score': durchgezogene Linie für Falzrad / Scoring Stylus / Laser-Score
          foldLines.push(
            `    <line x1="${fmt(toSvgX(a[0]))}" y1="${fmt(toSvgY(a[1]))}" x2="${fmt(toSvgX(b[0]))}" y2="${fmt(toSvgY(b[1]))}" />`
          );
        }
      }
    }
  }

  const cutColor = options.foldMode === 'score' ? '#ff0000' : '#000000';
  let foldGroupXml = '';
  if (options.foldMode === 'perforate' && foldLines.length > 0) {
    foldGroupXml = `
  <g id="perforate" stroke="#000000" stroke-width="0.2" fill="none">
${foldLines.join('\n')}
  </g>`;
  } else if (options.foldMode === 'score' && foldLines.length > 0) {
    foldGroupXml = `
  <g id="score" stroke="#0000ff" stroke-width="0.2" fill="none">
${foldLines.join('\n')}
  </g>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${fmt(pw)}mm" height="${fmt(ph)}mm"
     viewBox="0 0 ${fmt(pw)} ${fmt(ph)}">
  <title>Faltschachtel Seite ${sheet.sheetIndex + 1}</title>
  <g id="cut" stroke="${cutColor}" stroke-width="0.2" fill="none" stroke-linejoin="round">
${cutPaths.join('\n')}
  </g>${foldGroupXml}
</svg>
`;
}

export async function exportSVG(
  sheets: PackedSheet[],
  cfg: BoxConfigMM,
  page: PageInfo,
  options: SVGExportOptions = { foldMode: 'perforate', dashLength: 3, gapLength: 2 }
): Promise<void> {
  if (sheets.length === 0) return;
  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);

  if (sheets.length === 1) {
    const svg = buildSheetSVGString(sheets[0], page, options);
    triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}_plotter.svg`);
    return;
  }

  const zip = new JSZip();
  sheets.forEach((sheet, idx) => {
    const svg = buildSheetSVGString(sheet, page, options);
    zip.file(`${slug}_seite_${idx + 1}_von_${sheets.length}.svg`, svg);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slug}_plotter_${sheets.length}_seiten.zip`);
}

import JSZip from 'jszip';
import { PackedSheet, transformPlacedPoint } from '../core/nesting';
import { BoxConfigMM, PageInfo } from '../core/types';
import { buildFileSlug, triggerBlobDownload } from './download';

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

/**
 * Erzeugt eine plotter- und lasertaugliche SVG-Datei in exakten mm für ein PackedSheet
 * mit zwei farblich getrennten Gruppen (#cut Rot, #fold Blau).
 */
export function buildSheetSVGString(
  sheet: PackedSheet,
  page: PageInfo,
  dashedFold = true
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

    for (const [rawA, rawB] of part.built2D.foldLines) {
      const a = transformPlacedPoint(rawA, part);
      const b = transformPlacedPoint(rawB, part);
      foldLines.push(
        `    <line x1="${fmt(toSvgX(a[0]))}" y1="${fmt(toSvgY(a[1]))}" x2="${fmt(toSvgX(b[0]))}" y2="${fmt(toSvgY(b[1]))}" />`
      );
    }
  }

  const dashAttr = dashedFold ? ' stroke-dasharray="4 3"' : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${fmt(pw)}mm" height="${fmt(ph)}mm"
     viewBox="0 0 ${fmt(pw)} ${fmt(ph)}">
  <title>Faltschachtel Seite ${sheet.sheetIndex + 1}</title>
  <g id="cut" stroke="#d91e5b" stroke-width="0.25" fill="none" stroke-linejoin="round">
${cutPaths.join('\n')}
  </g>
  <g id="fold" stroke="#1d6fd6" stroke-width="0.25" fill="none"${dashAttr}>
${foldLines.join('\n')}
  </g>
</svg>
`;
}

export async function exportSVG(
  sheets: PackedSheet[],
  cfg: BoxConfigMM,
  page: PageInfo,
  dashedFold = true
): Promise<void> {
  if (sheets.length === 0) return;
  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);

  if (sheets.length === 1) {
    const svg = buildSheetSVGString(sheets[0], page, dashedFold);
    triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}_plotter.svg`);
    return;
  }

  const zip = new JSZip();
  sheets.forEach((sheet, idx) => {
    const svg = buildSheetSVGString(sheet, page, dashedFold);
    zip.file(`${slug}_seite_${idx + 1}_von_${sheets.length}.svg`, svg);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slug}_plotter_${sheets.length}_seiten.zip`);
}

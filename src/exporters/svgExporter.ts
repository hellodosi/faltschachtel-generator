import JSZip from 'jszip';
import { BuiltTile2D } from '../core/manifoldEngine';
import { BoxConfigMM, PageInfo } from '../core/types';
import { buildFileSlug, triggerBlobDownload } from './download';

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

/**
 * Erzeugt eine plotter- und lasertaugliche SVG-Datei in exakten mm mit zwei
 * farblich getrennten Gruppen:
 *   - #cut  (Rot/Magenta, durchgezogen)
 *   - #fold (Blau, gestrichelt oder durchgezogen)
 */
export function buildTileSVGString(
  bt: BuiltTile2D,
  page: PageInfo,
  dashedFold = true
): string {
  const pw = page.width > 0 ? page.width : bt.tile.width + 10;
  const ph = page.height > 0 ? page.height : bt.tile.height + 10;
  const offX = (pw - bt.tile.width) / 2;
  const offY = (ph - bt.tile.height) / 2;

  const toSvgX = (x: number) => offX + x;
  const toSvgY = (y: number) => ph - (offY + y);

  const cutPaths = bt.contours
    .filter((poly) => poly.length >= 2)
    .map((poly) => {
      const cmds = poly.map(
        (p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(toSvgX(p[0]))} ${fmt(toSvgY(p[1]))}`
      );
      return `    <path d="${cmds.join(' ')} Z" />`;
    })
    .join('\n');

  const foldLines = bt.foldLines
    .map(
      ([a, b]) =>
        `    <line x1="${fmt(toSvgX(a[0]))}" y1="${fmt(toSvgY(a[1]))}" x2="${fmt(toSvgX(b[0]))}" y2="${fmt(toSvgY(b[1]))}" />`
    )
    .join('\n');

  const dashAttr = dashedFold ? ' stroke-dasharray="4 3"' : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${fmt(pw)}mm" height="${fmt(ph)}mm"
     viewBox="0 0 ${fmt(pw)} ${fmt(ph)}">
  <title>Faltschachtel Teil ${bt.tile.index + 1}</title>
  <g id="cut" stroke="#d91e5b" stroke-width="0.25" fill="none" stroke-linejoin="round">
${cutPaths}
  </g>
  <g id="fold" stroke="#1d6fd6" stroke-width="0.25" fill="none"${dashAttr}>
${foldLines}
  </g>
</svg>
`;
}

export async function exportSVG(
  builtTiles: BuiltTile2D[],
  cfg: BoxConfigMM,
  page: PageInfo,
  dashedFold = true
): Promise<void> {
  if (builtTiles.length === 0) return;
  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);

  if (builtTiles.length === 1) {
    const svg = buildTileSVGString(builtTiles[0], page, dashedFold);
    triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}_plotter.svg`);
    return;
  }

  const zip = new JSZip();
  builtTiles.forEach((bt, idx) => {
    const svg = buildTileSVGString(bt, page, dashedFold);
    zip.file(`${slug}_teil_${idx + 1}_von_${builtTiles.length}.svg`, svg);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slug}_plotter_${builtTiles.length}_teile.zip`);
}

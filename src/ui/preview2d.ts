import { BuiltTile2D } from '../core/manifoldEngine';
import { OutputTarget, PageInfo } from '../core/types';
import { Translations } from '../i18n';

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface Preview2DOptions {
  target: OutputTarget;
  pdfLineWidth: number;
  pdfLineColor: string;
  zoom: number; // 1.0 = Fit, >1 = vergrößert, <1 = verkleinert
  t: Translations;
}

/**
 * Rendert alle Seiten / Teile bildschirmfüllend mit Zoom-Unterstützung.
 * Im Modus 'paper' entsprechen Linienfarbe und -dicke dem PDF-Export.
 * Im Modus 'plotter' werden getrennte Schnitt- (Rot) und Falz-Layer (Blau) gezeigt.
 */
export function renderPreview2D(
  container: HTMLElement,
  builtTiles: BuiltTile2D[],
  page: PageInfo,
  options: Preview2DOptions
): void {
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'preview-2d-grid';

  // Verfügbaren Platz im Viewport messen für optimale Ausnutzung
  const availW = Math.max(320, container.clientWidth - 48);
  const availH = Math.max(320, container.clientHeight - 72);
  const isPaper = options.target === 'paper';

  builtTiles.forEach((bt, idx) => {
    const pw = page.width > 0 ? page.width : bt.tile.width + 20;
    const ph = page.height > 0 ? page.height : bt.tile.height + 20;
    const offX = (pw - bt.tile.width) / 2;
    const offY = (ph - bt.tile.height) / 2;

    const toSvgX = (x: number) => offX + x;
    const toSvgY = (y: number) => ph - (offY + y);

    // Basis-Skalierung (Fit = 1.0): füllt verfügbare Höhe/Breite großzügig aus
    const cols = builtTiles.length === 1 ? 1 : Math.min(2, builtTiles.length);
    const maxCardW = (availW - (cols - 1) * 28) / cols;
    const maxCardH = availH;
    const fitScale = Math.min(maxCardW / pw, maxCardH / ph);
    const pxPerMm = fitScale * options.zoom;
    const cardW = Math.max(120, Math.round(pw * pxPerMm));
    const cardH = Math.max(120, Math.round(ph * pxPerMm));

    // Kombinierter Path (evenodd) für Flächenfüllung & Schnittkonturen
    const cutPath = bt.contours
      .filter((poly) => poly.length >= 3)
      .map(
        (poly) =>
          poly
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(toSvgX(p[0]))} ${fmt(toSvgY(p[1]))}`)
            .join(' ') + ' Z'
      )
      .join(' ');

    const foldLines = bt.foldLines
      .map(
        ([a, b]) =>
          `<line x1="${fmt(toSvgX(a[0]))}" y1="${fmt(toSvgY(a[1]))}" x2="${fmt(toSvgX(b[0]))}" y2="${fmt(toSvgY(b[1]))}" />`
      )
      .join('');

    // Realistische Darstellung je nach Modus:
    // - paper: weißes Papier + echte PDF-Linienfarbe & -dicke (mind. ~0.7px auf Bildschirm sichtbar)
    // - plotter: dezente Füllung + Rot (Schnitt) / Blau (Falz)
    const minVisibleMm = 0.7 / Math.max(0.2, pxPerMm);
    const cutStroke = isPaper ? options.pdfLineColor : '#d91e5b';
    const foldStroke = isPaper ? options.pdfLineColor : '#1d6fd6';
    const fillColor = isPaper ? 'none' : '#f6f3ec';
    const strokeW = isPaper
      ? Math.max(minVisibleMm, options.pdfLineWidth)
      : Math.max(minVisibleMm * 1.15, 0.35);

    const marginRect =
      page.width > 0 && page.margin > 0
        ? `<rect x="${fmt(page.margin)}" y="${fmt(page.margin)}" width="${fmt(page.usableW)}" height="${fmt(page.usableH)}" fill="none" stroke="#e2e8f0" stroke-width="${fmt(Math.max(0.3, minVisibleMm))}" stroke-dasharray="3 2" />`
        : '';

    const card = document.createElement('div');
    card.className = 'page-card';

    const svgWrap = document.createElement('div');
    svgWrap.className = 'page-svg-wrap';
    svgWrap.style.width = `${cardW}px`;
    svgWrap.style.height = `${cardH}px`;
    svgWrap.innerHTML = `
      <svg viewBox="0 0 ${fmt(pw)} ${fmt(ph)}" width="${cardW}" height="${cardH}" class="page-svg">
        <rect x="0" y="0" width="${fmt(pw)}" height="${fmt(ph)}" fill="#ffffff" />
        ${marginRect}
        <path d="${cutPath}" fill="${fillColor}" fill-rule="evenodd" stroke="${cutStroke}" stroke-width="${fmt(strokeW)}" stroke-linejoin="round" />
        <g stroke="${foldStroke}" stroke-width="${fmt(strokeW)}" stroke-dasharray="3 2.5" stroke-linecap="round">
          ${foldLines}
        </g>
      </svg>
    `;

    const meta = document.createElement('div');
    meta.className = 'page-meta';
    const badges: string[] = [];
    if (bt.tile.rot === 90) badges.push(options.t.badgeRotated);
    if (bt.tile.isGrid) badges.push(options.t.badgeGrid);
    meta.innerHTML = `
      <span class="page-title">${options.t.partLabel(idx + 1, builtTiles.length)}</span>
      <span class="page-dims">${Math.round(bt.tile.width * 10) / 10} × ${Math.round(bt.tile.height * 10) / 10} mm</span>
      ${badges.map((b) => `<span class="badge">${b}</span>`).join('')}
    `;

    card.appendChild(svgWrap);
    card.appendChild(meta);
    grid.appendChild(card);
  });

  container.appendChild(grid);
}

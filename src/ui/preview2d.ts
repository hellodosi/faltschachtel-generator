import { PackedSheet, transformPlacedPoint } from '../core/nesting';
import { OutputTarget, PageInfo, PlotterFoldMode } from '../core/types';
import { buildPerforatedSegments } from '../exporters/svgExporter';
import { Translations } from '../i18n';

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface Preview2DOptions {
  target: OutputTarget;
  pdfLineWidth: number;
  pdfLineColor: string;
  plotterFoldMode: PlotterFoldMode;
  plotterDashLength: number;
  plotterGapLength: number;
  zoom: number; // 1.0 = Fit, >1 = vergrößert, <1 = verkleinert
  t: Translations;
}

/**
 * Rendert alle gepackten Seiten (PackedSheet) auf weißem Blatt mit Zoom-Unterstützung.
 * - 'paper':   Linienfarbe & -dicke entsprechen direkt dem PDF-Export.
 * - 'plotter': Zeigt echte Perforations-Einzelschnitte, durchgezogene Score-Linien (Blau) oder keine Falzlinien.
 */
export function renderPreview2D(
  container: HTMLElement,
  sheets: PackedSheet[],
  page: PageInfo,
  options: Preview2DOptions
): void {
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'preview-2d-grid';

  const availW = Math.max(320, container.clientWidth - 48);
  const availH = Math.max(320, container.clientHeight - 72);
  const isPaper = options.target === 'paper';

  sheets.forEach((sheet, idx) => {
    const pw = page.width > 0 ? page.width : sheet.contentWidth + 20;
    const ph = page.height > 0 ? page.height : sheet.contentHeight + 20;
    const offX = (pw - sheet.contentWidth) / 2;
    const offY = (ph - sheet.contentHeight) / 2;

    const toSvgX = (x: number) => offX + x;
    const toSvgY = (y: number) => ph - (offY + y);

    const cols = sheets.length === 1 ? 1 : Math.min(2, sheets.length);
    const maxCardW = (availW - (cols - 1) * 28) / cols;
    const maxCardH = availH;
    const fitScale = Math.min(maxCardW / pw, maxCardH / ph);
    const pxPerMm = fitScale * options.zoom;
    const cardW = Math.max(120, Math.round(pw * pxPerMm));
    const cardH = Math.max(120, Math.round(ph * pxPerMm));

    const cutPathParts: string[] = [];
    const foldLineParts: string[] = [];
    let hasRotated = false;
    let hasGrid = false;

    for (const part of sheet.parts) {
      if (part.built2D.tile.rot === 90 || part.extraRot === 90) hasRotated = true;
      if (part.built2D.tile.isGrid) hasGrid = true;

      for (const poly of part.built2D.contours) {
        if (poly.length < 3) continue;
        const d =
          poly
            .map((rawPt, i) => {
              const p = transformPlacedPoint(rawPt, part);
              return `${i === 0 ? 'M' : 'L'} ${fmt(toSvgX(p[0]))} ${fmt(toSvgY(p[1]))}`;
            })
            .join(' ') + ' Z';
        cutPathParts.push(d);
      }

      if (isPaper || options.plotterFoldMode !== 'none') {
        for (const [rawA, rawB] of part.built2D.foldLines) {
          const a = transformPlacedPoint(rawA, part);
          const b = transformPlacedPoint(rawB, part);

          if (!isPaper && options.plotterFoldMode === 'perforate') {
            const segs = buildPerforatedSegments(
              a,
              b,
              options.plotterDashLength,
              options.plotterGapLength
            );
            for (const [s0, s1] of segs) {
              foldLineParts.push(
                `<line x1="${fmt(toSvgX(s0[0]))}" y1="${fmt(toSvgY(s0[1]))}" x2="${fmt(toSvgX(s1[0]))}" y2="${fmt(toSvgY(s1[1]))}" />`
              );
            }
          } else {
            foldLineParts.push(
              `<line x1="${fmt(toSvgX(a[0]))}" y1="${fmt(toSvgY(a[1]))}" x2="${fmt(toSvgX(b[0]))}" y2="${fmt(toSvgY(b[1]))}" />`
            );
          }
        }
      }
    }

    const minVisibleMm = 0.75 / Math.max(0.2, pxPerMm);
    let cutStroke = options.pdfLineColor;
    let foldStroke = options.pdfLineColor;
    let strokeW = Math.max(minVisibleMm, options.pdfLineWidth);
    let foldDashAttr = ' stroke-dasharray="3 2.5"';

    if (!isPaper) {
      strokeW = Math.max(minVisibleMm * 1.1, 0.25);
      if (options.plotterFoldMode === 'score') {
        cutStroke = '#1e293b';
        foldStroke = '#2563eb';
        foldDashAttr = ''; // Durchgezogene Falzlinie für Falzwerkzeug
      } else {
        // 'perforate' oder 'none': neutrales Dunkelgrau auf weißem Grund
        cutStroke = '#1e293b';
        foldStroke = '#1e293b';
        foldDashAttr = ''; // Echte Einzelsegmente sind bereits gestückelt!
      }
    }

    const marginRect =
      page.width > 0 && page.margin > 0
        ? `<rect x="${fmt(page.margin)}" y="${fmt(page.margin)}" width="${fmt(page.usableW)}" height="${fmt(page.usableH)}" fill="none" stroke="#e2e8f0" stroke-width="${fmt(Math.max(0.3, minVisibleMm))}" stroke-dasharray="3 2" />`
        : '';

    const foldGroupSvg =
      foldLineParts.length > 0
        ? `<g stroke="${foldStroke}" stroke-width="${fmt(strokeW)}"${foldDashAttr} stroke-linecap="round">${foldLineParts.join('')}</g>`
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
        <path d="${cutPathParts.join(' ')}" fill="none" stroke="${cutStroke}" stroke-width="${fmt(strokeW)}" stroke-linejoin="round" />
        ${foldGroupSvg}
      </svg>
    `;

    const meta = document.createElement('div');
    meta.className = 'page-meta';
    const badges: string[] = [];
    if (hasRotated) badges.push(options.t.badgeRotated);
    if (hasGrid) badges.push(options.t.badgeGrid);
    meta.innerHTML = `
      <span class="page-title">${options.t.sheetLabel(idx + 1, sheets.length, sheet.parts.length)}</span>
      <span class="page-dims">${Math.round(sheet.contentWidth * 10) / 10} × ${Math.round(sheet.contentHeight * 10) / 10} mm</span>
      ${badges.map((b) => `<span class="badge">${b}</span>`).join('')}
    `;

    card.appendChild(svgWrap);
    card.appendChild(meta);
    grid.appendChild(card);
  });

  container.appendChild(grid);
}

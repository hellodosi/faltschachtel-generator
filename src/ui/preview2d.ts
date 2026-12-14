import { BuiltTile2D } from '../core/manifoldEngine';
import { PageInfo } from '../core/types';

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

/**
 * Rendert alle Seiten / Teile als skalierbare, übersichtliche SVG-Karten in den Container.
 */
export function renderPreview2D(
  container: HTMLElement,
  builtTiles: BuiltTile2D[],
  page: PageInfo
): void {
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'preview-2d-grid';

  builtTiles.forEach((bt, idx) => {
    const pw = page.width > 0 ? page.width : bt.tile.width + 20;
    const ph = page.height > 0 ? page.height : bt.tile.height + 20;
    const offX = (pw - bt.tile.width) / 2;
    const offY = (ph - bt.tile.height) / 2;

    const toSvgX = (x: number) => offX + x;
    const toSvgY = (y: number) => ph - (offY + y);

    // Kombinierter Path (evenodd) für die Flächenfüllung (unterstützt Löcher wie Sichtfenster!)
    const fillPath = bt.contours
      .filter((poly) => poly.length >= 3)
      .map((poly) =>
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

    const marginRect =
      page.width > 0 && page.margin > 0
        ? `<rect x="${fmt(page.margin)}" y="${fmt(page.margin)}" width="${fmt(page.usableW)}" height="${fmt(page.usableH)}" fill="none" stroke="#cbd5e1" stroke-width="${fmt(Math.max(0.4, pw * 0.0025))}" stroke-dasharray="${fmt(pw * 0.015)} ${fmt(pw * 0.01)}" />`
        : '';

    const strokeW = Math.max(0.55, Math.min(1.4, pw * 0.0038));
    const dashA = Math.max(2.5, pw * 0.018);
    const dashB = Math.max(1.8, pw * 0.012);

    const card = document.createElement('div');
    card.className = 'page-card';

    const svgWrap = document.createElement('div');
    svgWrap.className = 'page-svg-wrap';
    svgWrap.innerHTML = `
      <svg viewBox="0 0 ${fmt(pw)} ${fmt(ph)}" class="page-svg" preserveAspectRatio="xMidYMid meet">
        <rect x="0" y="0" width="${fmt(pw)}" height="${fmt(ph)}" fill="#ffffff" />
        ${marginRect}
        <path d="${fillPath}" fill="#f3efe6" fill-rule="evenodd" stroke="#c4185b" stroke-width="${fmt(strokeW)}" stroke-linejoin="round" />
        <g stroke="#1d6fd6" stroke-width="${fmt(strokeW * 0.9)}" stroke-dasharray="${fmt(dashA)} ${fmt(dashB)}" stroke-linecap="round">
          ${foldLines}
        </g>
      </svg>
    `;

    const meta = document.createElement('div');
    meta.className = 'page-meta';
    const badges: string[] = [];
    if (bt.tile.rot === 90) badges.push('90° gedreht');
    if (bt.tile.isGrid) badges.push('Raster-Schnitt');
    meta.innerHTML = `
      <span class="page-title">Teil ${idx + 1} / ${builtTiles.length}</span>
      <span class="page-dims">${Math.round(bt.tile.width * 10) / 10} × ${Math.round(bt.tile.height * 10) / 10} mm</span>
      ${badges.map((b) => `<span class="badge">${b}</span>`).join('')}
    `;

    card.appendChild(svgWrap);
    card.appendChild(meta);
    grid.appendChild(card);
  });

  container.appendChild(grid);
}

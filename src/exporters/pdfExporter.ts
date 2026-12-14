import { jsPDF } from 'jspdf';
import { PackedSheet, transformPlacedPoint } from '../core/nesting';
import { BoxConfigMM, PageInfo } from '../core/types';
import { buildFileSlug } from './download';

export interface PDFExportOptions {
  lineWidth: number; // mm (Standard 0.15)
  lineColor: string; // Hex (Standard #9ca3af)
  footerFormatter?: (L: number, B: number, H: number, idx: number, total: number) => string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [156, 163, 175];
}

/**
 * Erzeugt eine mehrseitige 1:1-PDF in Millimetern für Papier-/Kartondruck.
 * Jedes PackedSheet entspricht genau einer PDF-Seite (inkl. genesteter Teile).
 */
export function exportPDF(
  sheets: PackedSheet[],
  cfg: BoxConfigMM,
  page: PageInfo,
  options: PDFExportOptions = { lineWidth: 0.15, lineColor: '#9ca3af' }
): void {
  if (sheets.length === 0) return;

  const lw = Math.max(0.05, Math.min(2.0, options.lineWidth || 0.15));
  const [r, g, b] = hexToRgb(options.lineColor || '#9ca3af');

  const getPageDims = (s: PackedSheet): [number, number] => {
    if (page.width > 0 && page.height > 0) return [page.width, page.height];
    return [s.contentWidth + 20, s.contentHeight + 20];
  };

  const [initW, initH] = getPageDims(sheets[0]);
  const doc = new jsPDF({
    orientation: initW > initH ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [initW, initH],
  });

  sheets.forEach((sheet, idx) => {
    const [pw, ph] = getPageDims(sheet);
    if (idx > 0) {
      doc.addPage([pw, ph], pw > ph ? 'landscape' : 'portrait');
    }

    const offX = (pw - sheet.contentWidth) / 2;
    const offY = (ph - sheet.contentHeight) / 2;

    const toPdfX = (x: number) => offX + x;
    const toPdfY = (y: number) => ph - (offY + y);

    // 1. Schnittkonturen aller Teile auf dieser Seite
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(lw);
    doc.setLineDashPattern([], 0);

    for (const part of sheet.parts) {
      for (const poly of part.built2D.contours) {
        if (poly.length < 2) continue;
        const pts = poly.map((rawPt) => transformPlacedPoint(rawPt, part));
        const lines: Array<[number, number]> = [];
        for (let i = 1; i < pts.length; i++) {
          lines.push([
            toPdfX(pts[i][0]) - toPdfX(pts[i - 1][0]),
            toPdfY(pts[i][1]) - toPdfY(pts[i - 1][1]),
          ]);
        }
        doc.lines(lines, toPdfX(pts[0][0]), toPdfY(pts[0][1]), [1, 1], 'S', true);
      }
    }

    // 2. Falzlinien aller Teile auf dieser Seite
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(lw);
    doc.setLineDashPattern([3.0, 2.5], 0);

    for (const part of sheet.parts) {
      for (const [rawA, rawB] of part.built2D.foldLines) {
        const a = transformPlacedPoint(rawA, part);
        const bPt = transformPlacedPoint(rawB, part);
        doc.line(toPdfX(a[0]), toPdfY(a[1]), toPdfX(bPt[0]), toPdfY(bPt[1]));
      }
    }

    // 3. Dezente Fußzeile & 50 mm Kontroll-Maßstab
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(150, 150, 150);
    doc.setTextColor(135, 135, 135);
    doc.setLineWidth(0.15);
    doc.setFontSize(7.5);

    const footerY = ph - Math.max(3.5, Math.min(page.margin * 0.6, 5));
    const leftX = Math.max(5, page.margin);
    const info = options.footerFormatter
      ? options.footerFormatter(Math.round(cfg.L), Math.round(cfg.B), Math.round(cfg.H), idx + 1, sheets.length)
      : `Faltschachtel ${Math.round(cfg.L)}×${Math.round(cfg.B)}×${Math.round(cfg.H)} mm  |  Seite ${idx + 1}/${sheets.length}  |  100% / Tatsächliche Größe drucken`;
    doc.text(info, leftX, footerY);

    if (pw >= 120) {
      const barLen = 50;
      const bx1 = pw - Math.max(5, page.margin);
      const bx0 = bx1 - barLen;
      const by = footerY - 1;
      doc.line(bx0, by, bx1, by);
      doc.line(bx0, by - 1.2, bx0, by + 1.2);
      doc.line(bx1, by - 1.2, bx1, by + 1.2);
      doc.text('50 mm', (bx0 + bx1) / 2, by - 1.5, { align: 'center' });
    }
  });

  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);
  doc.save(`${slug}_${page.preset}.pdf`);
}

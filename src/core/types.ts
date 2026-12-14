export type Unit = 'mm' | 'cm' | 'inch';

export type BoxStyle = 'wrap' | 't_fold';

export type BottomStyle = 'tuck' | 'glued';

export type OutputTarget = 'paper' | 'plotter' | '3d';

export type PlotterFoldMode = 'perforate' | 'score' | 'none';

export type FoldProfile3D = 'v_nut' | 'flach_nut';

export type JoineryMode3D = 'alle' | 'nur_trennlaschen' | 'aus';

export type PagePreset =
  // Papier & Plotter
  | 'A5'
  | 'A4'
  | 'A3'
  | 'Letter'
  // Plotter-spezifisch
  | 'Cricut_Joy'
  | 'Cricut_Joy_Xtra'
  | 'Cricut_12x12'
  | 'Cricut_12x24'
  | 'Silhouette_Portrait'
  | 'Silhouette_Cameo_12x12'
  | 'Silhouette_Cameo_12x24'
  | 'Brother_ScanNCut_12x12'
  | 'Brother_ScanNCut_12x24'
  | 'xTool_M1'
  // 3D-Drucker / Druckbetten
  | 'Druckbett_180x180'
  | 'Druckbett_220x220'
  | 'Druckbett_250x210'
  | 'Druckbett_256x256'
  | 'Druckbett_300x300'
  | 'Druckbett_350x350'
  // Allgemein
  | 'Benutzerdefiniert'
  | 'Unbegrenzt';

export interface PresetDef {
  label: string;
  w: number;
  h: number;
  targets: OutputTarget[];
  group?: string;
}

export const PAGE_PRESETS: Record<PagePreset, PresetDef> = {
  // Papierformate (für Papierdruck & Plotter)
  A5: { label: 'A5 (148 × 210 mm)', w: 148, h: 210, targets: ['paper', 'plotter'], group: 'Papierformate' },
  A4: { label: 'A4 (210 × 297 mm)', w: 210, h: 297, targets: ['paper', 'plotter'], group: 'Papierformate' },
  A3: { label: 'A3 (297 × 420 mm)', w: 297, h: 420, targets: ['paper', 'plotter'], group: 'Papierformate' },
  Letter: { label: 'US Letter (215,9 × 279,4 mm)', w: 215.9, h: 279.4, targets: ['paper', 'plotter'], group: 'Papierformate' },

  // Plotter-Matten & Schneideflächen
  Cricut_Joy: {
    label: 'Cricut Joy — 4,5"×12" (114 × 305 mm)',
    w: 114,
    h: 305,
    targets: ['plotter'],
    group: 'Cricut',
  },
  Cricut_Joy_Xtra: {
    label: 'Cricut Joy Xtra — 8,5"×12" (216 × 305 mm)',
    w: 216,
    h: 305,
    targets: ['plotter'],
    group: 'Cricut',
  },
  Cricut_12x12: {
    label: 'Cricut Explore / Maker — 12"×12" (292 × 292 mm)',
    w: 292,
    h: 292,
    targets: ['plotter'],
    group: 'Cricut',
  },
  Cricut_12x24: {
    label: 'Cricut Explore / Maker — 12"×24" (292 × 597 mm)',
    w: 292,
    h: 597,
    targets: ['plotter'],
    group: 'Cricut',
  },
  Silhouette_Portrait: {
    label: 'Silhouette Portrait — 8"×12" (203 × 305 mm)',
    w: 203,
    h: 305,
    targets: ['plotter'],
    group: 'Silhouette',
  },
  Silhouette_Cameo_12x12: {
    label: 'Silhouette Cameo — 12"×12" (305 × 305 mm)',
    w: 305,
    h: 305,
    targets: ['plotter'],
    group: 'Silhouette',
  },
  Silhouette_Cameo_12x24: {
    label: 'Silhouette Cameo — 12"×24" (305 × 610 mm)',
    w: 305,
    h: 610,
    targets: ['plotter'],
    group: 'Silhouette',
  },
  Brother_ScanNCut_12x12: {
    label: 'Brother ScanNCut — 12"×12" (297 × 297 mm)',
    w: 297,
    h: 297,
    targets: ['plotter'],
    group: 'Brother & Laser',
  },
  Brother_ScanNCut_12x24: {
    label: 'Brother ScanNCut — 12"×24" (297 × 603 mm)',
    w: 297,
    h: 603,
    targets: ['plotter'],
    group: 'Brother & Laser',
  },
  xTool_M1: {
    label: 'xTool M1 / Laser (385 × 300 mm)',
    w: 385,
    h: 300,
    targets: ['plotter'],
    group: 'Brother & Laser',
  },

  // 3D-Drucker / Druckbetten
  Druckbett_180x180: {
    label: '180 × 180 mm (Bambu A1 mini / Prusa MINI+)',
    w: 180,
    h: 180,
    targets: ['3d'],
    group: '3D-Drucker',
  },
  Druckbett_220x220: {
    label: '220 × 220 mm (Ender 3 / K1 / Anycubic Kobra)',
    w: 220,
    h: 220,
    targets: ['3d'],
    group: '3D-Drucker',
  },
  Druckbett_250x210: {
    label: '250 × 210 mm (Prusa MK4 / MK4S / CORE One)',
    w: 250,
    h: 210,
    targets: ['3d'],
    group: '3D-Drucker',
  },
  Druckbett_256x256: {
    label: '256 × 256 mm (Bambu Lab X1 / P1 / A1)',
    w: 256,
    h: 256,
    targets: ['3d'],
    group: '3D-Drucker',
  },
  Druckbett_300x300: {
    label: '300 × 300 mm (Voron 300 / K1 Max / CR-10)',
    w: 300,
    h: 300,
    targets: ['3d'],
    group: '3D-Drucker',
  },
  Druckbett_350x350: {
    label: '350 × 350 mm (Voron 350 / RatRig)',
    w: 350,
    h: 350,
    targets: ['3d'],
    group: '3D-Drucker',
  },

  // Immer verfügbar
  Benutzerdefiniert: {
    label: 'Benutzerdefiniert',
    w: 210,
    h: 297,
    targets: ['paper', 'plotter', '3d'],
    group: 'Sonstige',
  },
  Unbegrenzt: {
    label: 'Unbegrenzt (1 Teil)',
    w: 0,
    h: 0,
    targets: ['paper', 'plotter', '3d'],
    group: 'Sonstige',
  },
};

export function presetsForTarget(target: OutputTarget): PagePreset[] {
  return (Object.keys(PAGE_PRESETS) as PagePreset[]).filter((k) =>
    PAGE_PRESETS[k].targets.includes(target)
  );
}

export function defaultPresetForTarget(target: OutputTarget): PagePreset {
  if (target === '3d') return 'Druckbett_256x256';
  return 'A4';
}

export interface BoxParams {
  boxStyle: BoxStyle;
  bottomStyle: BottomStyle;
  unit: Unit;
  length: number;
  width: number;
  height: number;
  thumbDiameter: number;
  tuckFlap: number;
  glueWidth: number;
  glueAngle: number;
  materialThickness: number;
  cornerRadius: number;

  // Sichtfenster (Vorderseite = gegenüber Daumenloch)
  windowEnabled: boolean;
  windowWidth: number;
  windowHeight: number;
  windowCornerRadius: number;
  windowOffsetY: number;

  // Ausgabe & Fertigung
  outputTarget: OutputTarget;
  foldThickness3D: number;
  foldProfile3D: FoldProfile3D;
  foldGrooveWidthOverride: number;
  joineryMode3D: JoineryMode3D;
  joineryClearance3D: number;

  // Seitengröße & Aufteilung
  pagePreset: PagePreset;
  customPageWidth: number;
  customPageHeight: number;
  pageMargin: number;
  autoRotate: boolean;
  seamGlueWidth: number; // 0 = wie glueWidth

  // PDF-Druckoptionen
  pdfLineWidth: number; // mm
  pdfLineColor: string; // Hex, z.B. #9ca3af

  // Plotter-Optionen
  plotterFoldMode: PlotterFoldMode;
  plotterDashLength: number; // mm
  plotterGapLength: number;  // mm
}

/** Alle Maße normalisiert in Millimetern */
export interface BoxConfigMM {
  boxStyle: BoxStyle;
  bottomStyle: BottomStyle;
  L: number;
  B: number;
  H: number;
  thumbD: number;
  tuck: number;
  glue: number;
  glueAngle: number;
  matT: number;
  cornerR: number;
  seamGlue: number;
  windowEnabled: boolean;
  windowW: number;
  windowH: number;
  windowR: number;
  windowOY: number;
  is3D: boolean;
  foldT3D: number;
  foldProfile3D: FoldProfile3D;
  foldGrooveWOverride: number;
  joineryMode3D: JoineryMode3D;
  joineryClearance3D: number;
}

export type Vec2 = [number, number];
export type Segment2D = [Vec2, Vec2];
export type BBox = [number, number, number, number]; // [minX, minY, maxX, maxY]

export const PANEL_LEFT = 0;
export const PANEL_FRONT = 1;
export const PANEL_RIGHT = 2;
export const PANEL_BOTTOM = 3;
export const PANEL_BACK = 4;
export const PANEL_LID = 5;
export type PanelId = 0 | 1 | 2 | 3 | 4 | 5;

export interface SeamTab {
  p1: Vec2;
  p2: Vec2;
  dir: 1 | -1;
}

export interface SemanticGroup {
  panels: PanelId[];
  tabs: SeamTab[];
}

export interface TileSpec {
  index: number;
  group: SemanticGroup;
  rot: 0 | 90;
  clipBB: BBox;
  gridRight: boolean;
  gridTop: boolean;
  isGrid: boolean;
  effectiveBB: BBox;
  width: number;
  height: number;
}

export interface PageInfo {
  preset: PagePreset;
  width: number;  // 0 = unbegrenzt
  height: number; // 0 = unbegrenzt
  margin: number;
  usableW: number;
  usableH: number;
}

export const DEFAULT_PARAMS: BoxParams = {
  boxStyle: 'wrap',
  bottomStyle: 'tuck',
  unit: 'mm',
  length: 50,
  width: 50,
  height: 60,
  thumbDiameter: 20,
  tuckFlap: 15,
  glueWidth: 10,
  glueAngle: 60,
  materialThickness: 0.5,
  cornerRadius: 10,

  windowEnabled: false,
  windowWidth: 26,
  windowHeight: 36,
  windowCornerRadius: 4,
  windowOffsetY: 0,

  outputTarget: 'paper',
  foldThickness3D: 0.2,
  foldProfile3D: 'v_nut',
  foldGrooveWidthOverride: 0,
  joineryMode3D: 'alle',
  joineryClearance3D: 0.25,

  pagePreset: 'A4',
  customPageWidth: 210,
  customPageHeight: 297,
  pageMargin: 5,
  autoRotate: true,
  seamGlueWidth: 0,

  pdfLineWidth: 0.15,
  pdfLineColor: '#9ca3af',

  plotterFoldMode: 'perforate',
  plotterDashLength: 3.0,
  plotterGapLength: 2.0,
};

export function unitToMM(unit: Unit): number {
  if (unit === 'cm') return 10;
  if (unit === 'inch') return 25.4;
  return 1;
}

export function paramsToConfigMM(p: BoxParams): BoxConfigMM {
  const s = unitToMM(p.unit);
  const glue = Math.max(0, p.glueWidth * s);
  return {
    boxStyle: p.boxStyle,
    bottomStyle: p.bottomStyle,
    L: Math.max(5, p.length * s),
    B: Math.max(5, p.width * s),
    H: Math.max(5, p.height * s),
    thumbD: Math.max(0, p.thumbDiameter * s),
    tuck: Math.max(0, p.tuckFlap * s),
    glue,
    glueAngle: Math.max(30, Math.min(90, p.glueAngle)),
    matT: Math.max(0.1, p.materialThickness * s),
    cornerR: Math.max(0, p.cornerRadius * s),
    seamGlue: p.seamGlueWidth > 0 ? p.seamGlueWidth * s : Math.max(6, glue),
    windowEnabled: p.windowEnabled,
    windowW: Math.max(0, p.windowWidth * s),
    windowH: Math.max(0, p.windowHeight * s),
    windowR: Math.max(0, p.windowCornerRadius * s),
    windowOY: p.windowOffsetY * s,
    is3D: p.outputTarget === '3d',
    foldT3D: Math.max(0.1, p.foldThickness3D),
    foldProfile3D: p.foldProfile3D,
    foldGrooveWOverride: Math.max(0, p.foldGrooveWidthOverride),
    joineryMode3D: p.joineryMode3D,
    joineryClearance3D: Math.max(0, p.joineryClearance3D),
  };
}

export function getPageInfo(p: BoxParams): PageInfo {
  const presetInfo = PAGE_PRESETS[p.pagePreset];
  const width = p.pagePreset === 'Benutzerdefiniert' ? Math.max(40, p.customPageWidth) : presetInfo.w;
  const height = p.pagePreset === 'Benutzerdefiniert' ? Math.max(40, p.customPageHeight) : presetInfo.h;
  const margin = Math.max(0, p.pageMargin);
  return {
    preset: p.pagePreset,
    width,
    height,
    margin,
    usableW: width > 0 ? Math.max(20, width - 2 * margin) : 0,
    usableH: height > 0 ? Math.max(20, height - 2 * margin) : 0,
  };
}

import './style.css';
import { type ManifoldToplevel } from 'manifold-3d';
import { seamTabThickness3D, windowEffectiveDims, windowMaxSize } from './core/boxGeometry';
import {
  buildFoldedBoxMeshes,
  buildTile2D,
  buildTile3DMesh,
  BuiltTile2D,
  FoldedBoxMeshes,
  initManifold,
  MeshData3D,
} from './core/manifoldEngine';
import { PackedSheet, packTilesOntoSheets, transformPlacedMesh } from './core/nesting';
import { computeAllTiles } from './core/tiling';
import {
  BoxConfigMM,
  BoxParams,
  DEFAULT_PARAMS,
  defaultPresetForTarget,
  getPageInfo,
  OutputTarget,
  PAGE_PRESETS,
  PageInfo,
  PagePreset,
  paramsToConfigMM,
  presetsForTarget,
  TileSpec,
  Unit,
  unitToMM,
} from './core/types';
import { exportPDF } from './exporters/pdfExporter';
import { exportSTL } from './exporters/stlExporter';
import { exportSVG } from './exporters/svgExporter';
import { export3MF, ThreeMFPart } from './exporters/threemfExporter';
import { detectInitialLang, I18N, Lang, saveLang, Translations } from './i18n';
import { renderPreview2D } from './ui/preview2d';
import { Preview3DViewer } from './ui/preview3d';

let wasm: ManifoldToplevel | null = null;
let viewer3D: Preview3DViewer | null = null;
let subView3D: 'plates' | 'folded' = 'plates';
let firstPlatesRender = true;
let firstFoldedRender = true;
let current3DColor = '#8c96a6';
let isDarkTheme = false;
let currentLang: Lang = detectInitialLang();
let zoom2D = 1.0;

let currentParams: BoxParams = { ...DEFAULT_PARAMS };
let currentCfg: BoxConfigMM = paramsToConfigMM(currentParams);
let currentPage: PageInfo = getPageInfo(currentParams);
let currentTiles: TileSpec[] = [];
let currentBuilt2D: BuiltTile2D[] = [];
let currentSheets: PackedSheet[] = [];
let currentMeshes3DByTile: Map<number, MeshData3D> | null = null;
let currentFoldedMeshes: FoldedBoxMeshes | null = null;
let populatedPresetKey = '';
let prevWindowEnabled = false;
let lastPlateFocus = { idx: 0, total: 1 };

const t = (): Translations => I18N[currentLang];

// DOM-Elemente
const form = document.getElementById('params-form') as HTMLFormElement;
const pagePresetSelect = document.getElementById('pagePreset') as HTMLSelectElement;
const pageSectionTitle = document.getElementById('page-section-title') as HTMLElement;
const customPageFields = document.getElementById('custom-page-fields') as HTMLElement;
const windowFields = document.getElementById('window-fields') as HTMLElement;
const windowLimitHint = document.getElementById('window-limit-hint') as HTMLElement;
const windowWidthInput = document.getElementById('windowWidth') as HTMLInputElement;
const windowHeightInput = document.getElementById('windowHeight') as HTMLInputElement;
const windowOffsetYInput = document.getElementById('windowOffsetY') as HTMLInputElement;
const modeHint = document.getElementById('mode-hint') as HTMLElement;
const rowBottomStyle = document.getElementById('row-bottom-style') as HTMLElement;
const sectionPDF = document.getElementById('section-pdf') as HTMLElement;
const sectionPlotter = document.getElementById('section-plotter') as HTMLElement;
const plotterPerfFields = document.getElementById('plotter-perf-fields') as HTMLElement;
const plotterFoldHint = document.getElementById('plotter-fold-hint') as HTMLElement;
const section3D = document.getElementById('section-3d') as HTMLElement;
const pdfLineColorInput = document.getElementById('pdfLineColor') as HTMLInputElement;
const pdfSwatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.pdf-swatch'));
const statusSummary = document.getElementById('status-summary') as HTMLElement;
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const view2DEl = document.getElementById('view-2d') as HTMLElement;
const view3DEl = document.getElementById('view-3d') as HTMLElement;
const view2DLabel = document.getElementById('view-2d-label') as HTMLElement;
const tabs3D = document.getElementById('tabs-3d') as HTMLElement;
const tab3DButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#tabs-3d .tab-btn'));
const controls2D = document.getElementById('controls-2d') as HTMLElement;
const controls3D = document.getElementById('controls-3d') as HTMLElement;
const lidSliderGroup = document.getElementById('lid-slider-group') as HTMLElement;
const lidAngleSlider = document.getElementById('lid-angle-slider') as HTMLInputElement;
const lidAngleVal = document.getElementById('lid-angle-val') as HTMLElement;
const plateFocusHint = document.getElementById('plate-focus-hint') as HTMLElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomFit = document.getElementById('btn-zoom-fit') as HTMLButtonElement;
const zoomLabel = document.getElementById('zoom-label') as HTMLElement;
const btnResetCam = document.getElementById('btn-reset-cam') as HTMLButtonElement;
const btnThemeToggle = document.getElementById('btn-theme-toggle') as HTMLButtonElement;
const btnLangToggle = document.getElementById('btn-lang-toggle') as HTMLButtonElement;
const colorInput3D = document.getElementById('input-3d-color') as HTMLInputElement;
const swatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.swatch'));
const btnPDF = document.getElementById('btn-export-pdf') as HTMLButtonElement;
const btnSVG = document.getElementById('btn-export-svg') as HTMLButtonElement;
const btnSTL = document.getElementById('btn-export-stl') as HTMLButtonElement;
const btn3MF = document.getElementById('btn-export-3mf') as HTMLButtonElement;
const btnGithubIssue = document.getElementById('btn-github-issue') as HTMLAnchorElement;
const btnImprint = document.getElementById('btn-imprint') as HTMLButtonElement;
const imprintModal = document.getElementById('imprint-modal') as HTMLElement;
const imprintModalBody = document.getElementById('imprint-modal-body') as HTMLElement;
const btnImprintClose = document.getElementById('btn-imprint-close') as HTMLButtonElement;
const btnImprintCloseX = document.getElementById('btn-imprint-close-x') as HTMLButtonElement;

// ----------------------------------------------------------------------------
// i18n anwenden
// ----------------------------------------------------------------------------
function translatePresetLabel(key: PagePreset): string {
  if (key === 'Benutzerdefiniert') return t().presetCustom;
  if (key === 'Unbegrenzt') return t().presetUnlimited;
  return PAGE_PRESETS[key].label;
}

function translatePresetGroup(group: string): string {
  if (group === 'Papierformate') return t().presetGroupPaper;
  if (group === 'Brother & Laser') return t().presetGroupBrotherLaser;
  if (group === '3D-Drucker') return t().presetGroup3D;
  if (group === 'Sonstige') return t().presetGroupOther;
  return group;
}

function applyLanguage(): void {
  const tr = t();
  document.documentElement.lang = currentLang;
  document.title = `${tr.appTitle} — PDF, SVG, STL & 3MF`;

  btnLangToggle.textContent = currentLang === 'de' ? 'EN' : 'DE';
  btnLangToggle.title = tr.langSwitchTitle;

  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as keyof Translations;
    const val = tr[key];
    if (typeof val === 'string') {
      el.textContent = val;
    }
  });

  // Tooltips aktualisieren
  btnThemeToggle.title = isDarkTheme ? tr.themeToLight : tr.themeToDark;
  btnZoomOut.title = tr.zoomOut;
  btnZoomIn.title = tr.zoomIn;
  colorInput3D.title = tr.colorCustom;
  btnGithubIssue.title = tr.btnIssueTitle;
  imprintModalBody.innerHTML = tr.imprintBodyHtml;

  const pdfSwatchTitles = [tr.swatchLightGray, tr.swatchMidGray, tr.swatchBlack, tr.swatchMagenta];
  pdfSwatchButtons.forEach((b, i) => { if (pdfSwatchTitles[i]) b.title = pdfSwatchTitles[i]; });

  const c3dTitles = [
    tr.colorNeutralGray,
    tr.colorCharcoal,
    tr.colorWhite,
    tr.colorBlue,
    tr.colorOrange,
    tr.colorGreen,
  ];
  swatchButtons.forEach((b, i) => { if (c3dTitles[i]) b.title = c3dTitles[i]; });

  // Presets neu befüllen (übersetzte Gruppen & Custom/Unlimited)
  populatedPresetKey = '';
  populatePagePresets(currentParams.outputTarget, currentParams.pagePreset);
  updatePlateFocusHint(lastPlateFocus.idx, lastPlateFocus.total);
}

btnLangToggle.addEventListener('click', () => {
  currentLang = currentLang === 'de' ? 'en' : 'de';
  saveLang(currentLang);
  applyLanguage();
  recompute();
});

// ----------------------------------------------------------------------------
// Theme / Darkmode (automatische OS-Erkennung + manueller Umschalter)
// ----------------------------------------------------------------------------
const THEME_STORAGE_KEY = 'faltschachtel-theme';
const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(dark: boolean): void {
  isDarkTheme = dark;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  btnThemeToggle.textContent = dark ? '☀️' : '🌙';
  btnThemeToggle.title = dark ? t().themeToLight : t().themeToDark;
  viewer3D?.setDarkMode(dark);
}

function initTheme(): void {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved === 'dark');
  } else {
    applyTheme(mediaDark.matches);
  }
  mediaDark.addEventListener('change', (e) => {
    if (!localStorage.getItem(THEME_STORAGE_KEY)) {
      applyTheme(e.matches);
    }
  });
}

btnThemeToggle.addEventListener('click', () => {
  const next = !isDarkTheme;
  localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
  applyTheme(next);
});

// ----------------------------------------------------------------------------
// Kontextabhängige Seiten-/Druckbett-/Plotter-Presets
// ----------------------------------------------------------------------------
function populatePagePresets(target: OutputTarget, preferred?: PagePreset): PagePreset {
  const allowed = presetsForTarget(target);
  const selected: PagePreset =
    preferred && allowed.includes(preferred) ? preferred : defaultPresetForTarget(target);

  const keyStr = `${target}:${currentLang}`;
  if (populatedPresetKey === keyStr) {
    pagePresetSelect.value = selected;
    return selected;
  }

  populatedPresetKey = keyStr;
  pagePresetSelect.innerHTML = '';

  const groups = new Map<string, PagePreset[]>();
  for (const key of allowed) {
    const g = PAGE_PRESETS[key].group ?? 'Formate';
    const list = groups.get(g) ?? [];
    list.push(key);
    groups.set(g, list);
  }

  if (groups.size <= 1) {
    for (const key of allowed) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = translatePresetLabel(key);
      if (key === selected) opt.selected = true;
      pagePresetSelect.appendChild(opt);
    }
  } else {
    for (const [groupName, keys] of groups.entries()) {
      const og = document.createElement('optgroup');
      og.label = translatePresetGroup(groupName);
      for (const key of keys) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = translatePresetLabel(key);
        if (key === selected) opt.selected = true;
        og.appendChild(opt);
      }
      pagePresetSelect.appendChild(og);
    }
  }

  pagePresetSelect.value = selected;
  pageSectionTitle.textContent =
    target === '3d'
      ? t().secPage3D
      : target === 'plotter'
        ? t().secPagePlotter
        : t().secPagePaper;

  return selected;
}

// ----------------------------------------------------------------------------
// Formular lesen & Fenster-Auto-Max / Clamping
// ----------------------------------------------------------------------------
function roundFloor1(v: number): number {
  return Math.floor(v * 10 + 1e-6) / 10;
}

function readFormParams(): BoxParams {
  const fd = new FormData(form);
  const num = (name: string, fallback: number) => {
    const v = parseFloat(String(fd.get(name) ?? ''));
    return Number.isFinite(v) ? v : fallback;
  };
  const checked = (id: string) => (document.getElementById(id) as HTMLInputElement).checked;
  const target = (fd.get('outputTarget') as OutputTarget) || 'paper';

  return {
    boxStyle: (fd.get('boxStyle') as BoxParams['boxStyle']) || 'wrap',
    bottomStyle: (fd.get('bottomStyle') as BoxParams['bottomStyle']) || 'tuck',
    unit: (fd.get('unit') as Unit) || 'mm',
    length: num('length', 50),
    width: num('width', 50),
    height: num('height', 60),
    thumbDiameter: num('thumbDiameter', 20),
    tuckFlap: num('tuckFlap', 15),
    glueWidth: num('glueWidth', 10),
    glueAngle: num('glueAngle', 60),
    materialThickness: num('materialThickness', 0.5),
    cornerRadius: num('cornerRadius', 10),

    windowEnabled: checked('windowEnabled'),
    windowWidth: num('windowWidth', 26),
    windowHeight: num('windowHeight', 36),
    windowCornerRadius: num('windowCornerRadius', 4),
    windowOffsetY: num('windowOffsetY', 0),

    outputTarget: target,
    foldThickness3D: num('foldThickness3D', 0.2),
    foldProfile3D: (fd.get('foldProfile3D') as BoxParams['foldProfile3D']) || 'v_nut',
    foldGrooveWidthOverride: 0,
    joineryMode3D: (fd.get('joineryMode3D') as BoxParams['joineryMode3D']) || 'alle',
    joineryClearance3D: num('joineryClearance3D', 0.25),

    pagePreset: (fd.get('pagePreset') as PagePreset) || defaultPresetForTarget(target),
    customPageWidth: num('customPageWidth', 210),
    customPageHeight: num('customPageHeight', 297),
    pageMargin: num('pageMargin', 5),
    autoRotate: checked('autoRotate'),
    seamGlueWidth: num('seamGlueWidth', 0),

    pdfLineWidth: num('pdfLineWidth', 0.15),
    pdfLineColor: String(fd.get('pdfLineColor') || '#9ca3af'),

    plotterFoldMode: (fd.get('plotterFoldMode') as BoxParams['plotterFoldMode']) || 'perforate',
    plotterDashLength: num('plotterDashLength', 3),
    plotterGapLength: num('plotterGapLength', 2),
  };
}

function enforceWindowLimits(justEnabled: boolean): void {
  const cfg = paramsToConfigMM(currentParams);
  const { maxW, maxH } = windowMaxSize(cfg);
  const s = unitToMM(currentParams.unit);
  const maxWUnit = Math.max(0, roundFloor1(maxW / s));
  const maxHUnit = Math.max(0, roundFloor1(maxH / s));

  windowWidthInput.max = String(maxWUnit);
  windowHeightInput.max = String(maxHUnit);

  if (justEnabled) {
    currentParams.windowWidth = maxWUnit;
    currentParams.windowHeight = maxHUnit;
    currentParams.windowOffsetY = 0;
    windowWidthInput.value = String(maxWUnit);
    windowHeightInput.value = String(maxHUnit);
    windowOffsetYInput.value = '0';
  } else if (currentParams.windowEnabled) {
    if (currentParams.windowWidth > maxWUnit) {
      currentParams.windowWidth = maxWUnit;
      windowWidthInput.value = String(maxWUnit);
    }
    if (currentParams.windowHeight > maxHUnit) {
      currentParams.windowHeight = maxHUnit;
      windowHeightInput.value = String(maxHUnit);
    }
    const maxOYUnit = Math.max(0, roundFloor1((maxHUnit - currentParams.windowHeight) / 2));
    windowOffsetYInput.min = String(-maxOYUnit);
    windowOffsetYInput.max = String(maxOYUnit);
    if (Math.abs(currentParams.windowOffsetY) > maxOYUnit) {
      const clampedOY = Math.sign(currentParams.windowOffsetY) * maxOYUnit;
      currentParams.windowOffsetY = clampedOY;
      windowOffsetYInput.value = String(clampedOY);
    }
  }
}

function updateUIState(): void {
  const p = currentParams;
  const tr = t();

  p.pagePreset = populatePagePresets(p.outputTarget, p.pagePreset);

  document.querySelectorAll('.u-label').forEach((el) => {
    el.textContent = p.unit;
  });

  const isPaper = p.outputTarget === 'paper';
  const isPlotter = p.outputTarget === 'plotter';
  const is3D = p.outputTarget === '3d';

  // Formular-Sektionen
  rowBottomStyle.classList.toggle('hidden', p.boxStyle !== 'wrap');
  windowFields.classList.toggle('hidden', !p.windowEnabled);
  customPageFields.classList.toggle('hidden', p.pagePreset !== 'Benutzerdefiniert');
  sectionPDF.classList.toggle('hidden', !isPaper);
  sectionPlotter.classList.toggle('hidden', !isPlotter);
  plotterPerfFields.classList.toggle('hidden', p.plotterFoldMode !== 'perforate');
  section3D.classList.toggle('hidden', !is3D);

  // Plotter-Falz-Hinweis
  plotterFoldHint.textContent =
    p.plotterFoldMode === 'perforate'
      ? tr.plotterHintPerforate
      : p.plotterFoldMode === 'score'
        ? tr.plotterHintScore
        : tr.plotterHintNone;

  // Modus-Hinweis
  modeHint.textContent = is3D ? tr.hint3D : isPlotter ? tr.hintPlotter : tr.hintPaper;

  // Kontextabhängige Export-Buttons
  btnPDF.classList.toggle('hidden', !isPaper);
  btnSVG.classList.toggle('hidden', !(isPaper || isPlotter));
  btnSTL.classList.toggle('hidden', !is3D);
  btn3MF.classList.toggle('hidden', !is3D);

  btnPDF.classList.toggle('btn-primary', isPaper);
  btnSVG.classList.toggle('btn-primary', isPlotter);
  btn3MF.classList.toggle('btn-primary', is3D);
  btnSTL.classList.remove('btn-primary');

  // Kontextabhängige Vorschau:
  // - Papier / Plotter -> nur 2D-Vorschau + Zoom
  // - 3D-Druck -> nur 3D-Vorschau (Tabs: Druckplatten / Fertige Box) + 3D-Controls
  view2DLabel.classList.toggle('hidden', is3D);
  tabs3D.classList.toggle('hidden', !is3D);
  view2DEl.classList.toggle('hidden', is3D);
  view3DEl.classList.toggle('hidden', !is3D);
  controls2D.classList.toggle('hidden', is3D);
  controls3D.classList.toggle('hidden', !is3D);
  lidSliderGroup.classList.toggle('hidden', !(is3D && subView3D === 'folded'));
}

function updateExportButtonLabels(): void {
  const tr = t();
  const multiSheets = currentSheets.length > 1;
  btnPDF.textContent = tr.btnPdf;
  btnSVG.textContent =
    currentParams.outputTarget === 'plotter'
      ? multiSheets
        ? tr.btnSvgPlotterZip
        : tr.btnSvgPlotter
      : multiSheets
        ? tr.btnSvgZip
        : tr.btnSvg;
  btnSTL.textContent = multiSheets ? tr.btnStlZip : tr.btnStl;
  btn3MF.textContent = tr.btn3mf;
}

function updatePlateFocusHint(plateIdx: number, total: number): void {
  lastPlateFocus = { idx: plateIdx, total };
  if (currentParams.outputTarget === '3d' && subView3D === 'plates' && total > 1) {
    plateFocusHint.textContent = t().platePivotHint(plateIdx + 1, total);
    plateFocusHint.classList.remove('hidden');
  } else {
    plateFocusHint.classList.add('hidden');
  }
}

function ensureViewer3D(): Preview3DViewer {
  if (!viewer3D) {
    viewer3D = new Preview3DViewer(view3DEl, {
      initialColor: current3DColor,
      initialDark: isDarkTheme,
      onFocusChange: updatePlateFocusHint,
    });
    viewer3D.setLidOpenAngle(parseFloat(lidAngleSlider.value));
  }
  return viewer3D;
}

function ensureMeshes3DMap(): Map<number, MeshData3D> {
  if (!wasm) return new Map();
  if (!currentMeshes3DByTile) {
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const map = new Map<number, MeshData3D>();
    for (const tItem of currentTiles) {
      map.set(tItem.index, buildTile3DMesh(wasm, tItem, cfg3D));
    }
    currentMeshes3DByTile = map;
  }
  return currentMeshes3DByTile;
}

function getPlacedSheetMeshes3D(): Array<{ sheet: PackedSheet; meshes: MeshData3D[] }> {
  const meshMap = ensureMeshes3DMap();
  return currentSheets.map((sheet) => ({
    sheet,
    meshes: sheet.parts.map((part) => {
      const raw = meshMap.get(part.built2D.tile.index)!;
      return transformPlacedMesh(raw, part);
    }),
  }));
}

function render3DActiveSubView(): void {
  if (!wasm || currentParams.outputTarget !== '3d') return;
  const v = ensureViewer3D();
  const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };

  if (subView3D === 'folded') {
    if (!currentFoldedMeshes) {
      currentFoldedMeshes = buildFoldedBoxMeshes(wasm, cfg3D);
    }
    v.updateFoldedBox(currentFoldedMeshes, cfg3D, firstFoldedRender);
    firstFoldedRender = false;
  } else {
    const sheetMeshes = getPlacedSheetMeshes3D();
    v.updateMeshes(
      sheetMeshes.map(({ sheet, meshes }) => ({
        contentWidth: sheet.contentWidth,
        contentHeight: sheet.contentHeight,
        meshes,
      })),
      currentPage,
      firstPlatesRender
    );
    firstPlatesRender = false;
  }
}

function render2DView(): void {
  if (currentParams.outputTarget === '3d') return;
  renderPreview2D(view2DEl, currentSheets, currentPage, {
    target: currentParams.outputTarget,
    pdfLineWidth: currentParams.pdfLineWidth,
    pdfLineColor: currentParams.pdfLineColor,
    plotterFoldMode: currentParams.plotterFoldMode,
    plotterDashLength: currentParams.plotterDashLength,
    plotterGapLength: currentParams.plotterGapLength,
    zoom: zoom2D,
    t: t(),
  });
  zoomLabel.textContent = `${Math.round(zoom2D * 100)}%`;
}

function recompute(): void {
  if (!wasm) return;
  const tr = t();

  currentParams = readFormParams();
  updateUIState();

  const justEnabledWindow = currentParams.windowEnabled && !prevWindowEnabled;
  prevWindowEnabled = currentParams.windowEnabled;
  enforceWindowLimits(justEnabledWindow);

  currentCfg = paramsToConfigMM(currentParams);
  currentPage = getPageInfo(currentParams);
  currentTiles = computeAllTiles(
    currentCfg,
    currentPage.usableW,
    currentPage.usableH,
    currentParams.autoRotate
  );
  currentBuilt2D = currentTiles
    .map((tItem) => buildTile2D(wasm!, tItem, currentCfg))
    .filter((bt) => bt.contours.length > 0);
  currentTiles = currentBuilt2D.map((bt) => bt.tile);
  currentSheets = packTilesOntoSheets(
    wasm!,
    currentBuilt2D,
    currentPage,
    currentParams.autoRotate,
    4.0
  );
  currentMeshes3DByTile = null;
  currentFoldedMeshes = null;

  updateExportButtonLabels();

  // Fenster-Hinweis
  if (currentCfg.windowEnabled) {
    const wInfo = windowEffectiveDims(currentCfg);
    const s = unitToMM(currentParams.unit);
    const maxWU = Math.floor((wInfo.maxW / s) * 10 + 1e-6) / 10;
    const maxHU = Math.floor((wInfo.maxH / s) * 10 + 1e-6) / 10;
    windowLimitHint.textContent = tr.windowMaxHint(maxWU, maxHU, currentParams.unit);
    windowLimitHint.className = 'hint';
  }

  // Statuszeile
  const nParts = currentTiles.length;
  const nSheets = currentSheets.length;
  const partsTxt = nParts === 1 ? tr.partSingle : tr.partMulti(nSheets, nParts);
  let extra = '';
  if (currentCfg.is3D) {
    const actualT = Math.max(currentCfg.matT, currentCfg.foldT3D);
    const tabT = Math.round(seamTabThickness3D(actualT, currentCfg.foldT3D) * 100) / 100;
    extra = `  ·  ${tr.statusWall(Math.round(currentCfg.matT * 100) / 100, currentCfg.foldT3D)}`;
    if (currentCfg.joineryMode3D !== 'aus' && currentCfg.matT > currentCfg.foldT3D + 0.25) {
      extra += `, ${tr.statusJoinery(tabT)}`;
    }
  }
  statusSummary.textContent = `${partsTxt}  ·  ${translatePresetLabel(currentPage.preset)}${extra}`;

  // Aktive Vorschau rendern
  if (currentParams.outputTarget === '3d') {
    render3DActiveSubView();
  } else {
    render2DView();
  }
}

// ----------------------------------------------------------------------------
// Events
// ----------------------------------------------------------------------------

// 3D Sub-Tabs (Druckplatten / Fertige Box)
tab3DButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset['3dSubview'] as 'plates' | 'folded';
    if (next === subView3D) return;
    subView3D = next;
    tab3DButtons.forEach((b) => b.classList.toggle('active', b.dataset['3dSubview'] === next));
    lidSliderGroup.classList.toggle('hidden', next !== 'folded');
    if (next === 'plates') firstPlatesRender = true;
    else firstFoldedRender = true;
    render3DActiveSubView();
    updatePlateFocusHint(lastPlateFocus.idx, lastPlateFocus.total);
  });
});

// Deckel-Öffnungs-Slider
lidAngleSlider.addEventListener('input', () => {
  const deg = parseFloat(lidAngleSlider.value);
  lidAngleVal.textContent = `${Math.round(deg)}°`;
  viewer3D?.setLidOpenAngle(deg);
});

// 2D-Zoom Controls
function setZoom2D(next: number): void {
  zoom2D = Math.max(0.4, Math.min(3.5, Math.round(next * 100) / 100));
  render2DView();
}

btnZoomOut.addEventListener('click', () => setZoom2D(zoom2D - 0.25));
btnZoomIn.addEventListener('click', () => setZoom2D(zoom2D + 0.25));
btnZoomFit.addEventListener('click', () => setZoom2D(1.0));

// 2D-Vorschau bei Fenster-Resize neu skalieren
const resizeObs2D = new ResizeObserver(() => {
  if (currentParams.outputTarget !== '3d' && currentBuilt2D.length > 0) {
    render2DView();
  }
});
resizeObs2D.observe(view2DEl);

// 3D-Farbauswahl
function set3DColor(hex: string): void {
  current3DColor = hex;
  colorInput3D.value = hex;
  swatchButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.color?.toLowerCase() === hex.toLowerCase())
  );
  viewer3D?.setModelColor(hex);
}

swatchButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.color) set3DColor(btn.dataset.color);
  });
});

colorInput3D.addEventListener('input', () => {
  set3DColor(colorInput3D.value);
});

// PDF-Linienfarbe Swatches (aktualisiert sofort auch die 2D-Vorschau!)
function setPdfColor(hex: string): void {
  pdfLineColorInput.value = hex;
  currentParams.pdfLineColor = hex;
  pdfSwatchButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.pdfColor?.toLowerCase() === hex.toLowerCase())
  );
  render2DView();
}

pdfSwatchButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.pdfColor) setPdfColor(btn.dataset.pdfColor);
  });
});

pdfLineColorInput.addEventListener('input', () => {
  setPdfColor(pdfLineColorInput.value);
});

// Debounced Neuberechnung bei Formular-Eingaben
let debounceTimer = 0;
form.addEventListener('input', () => {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(recompute, 60);
});
form.addEventListener('change', () => {
  window.clearTimeout(debounceTimer);
  recompute();
});

btnResetCam.addEventListener('click', () => {
  viewer3D?.resetCamera();
});

// Impressum Modal
function closeImprint(): void {
  imprintModal.classList.add('hidden');
}
btnImprint.addEventListener('click', () => {
  imprintModal.classList.remove('hidden');
});
btnImprintClose.addEventListener('click', closeImprint);
btnImprintCloseX.addEventListener('click', closeImprint);
imprintModal.addEventListener('click', (e) => {
  if (e.target === imprintModal) closeImprint();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !imprintModal.classList.contains('hidden')) {
    closeImprint();
  }
});

// Exporte
btnPDF.addEventListener('click', () => {
  if (currentSheets.length === 0) return;
  exportPDF(currentSheets, currentCfg, currentPage, {
    lineWidth: currentParams.pdfLineWidth,
    lineColor: currentParams.pdfLineColor,
    footerFormatter: t().pdfFooter,
  });
});

btnSVG.addEventListener('click', async () => {
  if (currentSheets.length === 0) return;
  btnSVG.disabled = true;
  try {
    const svgOpts =
      currentParams.outputTarget === 'plotter'
        ? {
            foldMode: currentParams.plotterFoldMode,
            dashLength: currentParams.plotterDashLength,
            gapLength: currentParams.plotterGapLength,
          }
        : {
            foldMode: 'perforate' as const,
            dashLength: 3.5,
            gapLength: 2.5,
          };
    await exportSVG(currentSheets, currentCfg, currentPage, svgOpts);
  } finally {
    btnSVG.disabled = false;
  }
});

btnSTL.addEventListener('click', async () => {
  if (!wasm) return;
  btnSTL.disabled = true;
  try {
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const placedSheets = getPlacedSheetMeshes3D();
    await exportSTL(
      placedSheets.map(({ meshes }, i) => ({ name: `Platte_${i + 1}`, meshes })),
      cfg3D
    );
  } finally {
    btnSTL.disabled = false;
  }
});

btn3MF.addEventListener('click', async () => {
  if (!wasm) return;
  btn3MF.disabled = true;
  try {
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const placedSheets = getPlacedSheetMeshes3D();
    const plateGap = 20;
    let cursorX = 0;
    const parts: ThreeMFPart[] = [];
    let partCounter = 1;

    placedSheets.forEach(({ sheet, meshes }) => {
      const pw = currentPage.width > 0 ? currentPage.width : sheet.contentWidth;
      meshes.forEach((mesh) => {
        parts.push({
          name: `Faltschachtel_Teil_${partCounter++}`,
          mesh,
          offsetX: cursorX,
          offsetY: 0,
        });
      });
      cursorX += pw + plateGap;
    });
    await export3MF(parts, cfg3D);
  } finally {
    btn3MF.disabled = false;
  }
});

// Start
initTheme();
applyLanguage();

initManifold()
  .then((m) => {
    wasm = m;
    loadingOverlay.classList.add('hidden');
    recompute();
  })
  .catch((err) => {
    console.error('Manifold-3D Initialisierung fehlgeschlagen:', err);
    loadingOverlay.innerHTML = `<div style="color:#b91c1c;padding:20px;text-align:center;">${t().engineError(String(err))}</div>`;
  });

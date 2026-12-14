import './style.css';
import { type ManifoldToplevel } from 'manifold-3d';
import { seamTabThickness3D, windowEffectiveDims, windowMaxSize } from './core/boxGeometry';
import {
  buildTile2D,
  buildTile3DMesh,
  BuiltTile2D,
  initManifold,
  MeshData3D,
} from './core/manifoldEngine';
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
import { renderPreview2D } from './ui/preview2d';
import { Preview3DViewer } from './ui/preview3d';

let wasm: ManifoldToplevel | null = null;
let viewer3D: Preview3DViewer | null = null;
let activeView: '2d' | '3d' = '2d';
let first3DRender = true;
let current3DColor = '#8c96a6';
let isDarkTheme = false;

let currentParams: BoxParams = { ...DEFAULT_PARAMS };
let currentCfg: BoxConfigMM = paramsToConfigMM(currentParams);
let currentPage: PageInfo = getPageInfo(currentParams);
let currentTiles: TileSpec[] = [];
let currentBuilt2D: BuiltTile2D[] = [];
let currentMeshes3D: MeshData3D[] | null = null;
let populatedTargetForPresets: OutputTarget | null = null;
let prevWindowEnabled = false;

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
const sectionPDF = document.getElementById('section-pdf') as HTMLElement;
const section3D = document.getElementById('section-3d') as HTMLElement;
const pdfLineColorInput = document.getElementById('pdfLineColor') as HTMLInputElement;
const pdfSwatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.pdf-swatch'));
const statusSummary = document.getElementById('status-summary') as HTMLElement;
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const view2DEl = document.getElementById('view-2d') as HTMLElement;
const view3DEl = document.getElementById('view-3d') as HTMLElement;
const controls3D = document.getElementById('controls-3d') as HTMLElement;
const plateFocusHint = document.getElementById('plate-focus-hint') as HTMLElement;
const btnResetCam = document.getElementById('btn-reset-cam') as HTMLButtonElement;
const btnThemeToggle = document.getElementById('btn-theme-toggle') as HTMLButtonElement;
const colorInput3D = document.getElementById('input-3d-color') as HTMLInputElement;
const swatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.swatch'));
const btnPDF = document.getElementById('btn-export-pdf') as HTMLButtonElement;
const btnSVG = document.getElementById('btn-export-svg') as HTMLButtonElement;
const btnSTL = document.getElementById('btn-export-stl') as HTMLButtonElement;
const btn3MF = document.getElementById('btn-export-3mf') as HTMLButtonElement;
const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));

// ----------------------------------------------------------------------------
// Theme / Darkmode (automatische OS-Erkennung + manueller Umschalter)
// ----------------------------------------------------------------------------
const THEME_STORAGE_KEY = 'faltschachtel-theme';
const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(dark: boolean): void {
  isDarkTheme = dark;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  btnThemeToggle.textContent = dark ? '☀️' : '🌙';
  btnThemeToggle.title = dark ? 'In den Hellmodus wechseln' : 'In den Dunkelmodus wechseln';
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

  if (populatedTargetForPresets === target) {
    pagePresetSelect.value = selected;
    return selected;
  }

  populatedTargetForPresets = target;
  pagePresetSelect.innerHTML = '';

  // Nach Gruppe sortiert als <optgroup> einfügen (bei Plotter & 3D super übersichtlich)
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
      opt.textContent = PAGE_PRESETS[key].label;
      if (key === selected) opt.selected = true;
      pagePresetSelect.appendChild(opt);
    }
  } else {
    for (const [groupName, keys] of groups.entries()) {
      const og = document.createElement('optgroup');
      og.label = groupName;
      for (const key of keys) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = PAGE_PRESETS[key].label;
        if (key === selected) opt.selected = true;
        og.appendChild(opt);
      }
      pagePresetSelect.appendChild(og);
    }
  }

  pagePresetSelect.value = selected;
  pageSectionTitle.textContent =
    target === '3d'
      ? 'Druckbett / 3D-Drucker'
      : target === 'plotter'
        ? 'Plotter-Matte / Format'
        : 'Seitengröße';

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

  return {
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

    outputTarget: (fd.get('outputTarget') as OutputTarget) || 'paper',
    foldThickness3D: num('foldThickness3D', 0.2),
    foldProfile3D: (fd.get('foldProfile3D') as BoxParams['foldProfile3D']) || 'v_nut',
    foldGrooveWidthOverride: 0,
    joineryMode3D: (fd.get('joineryMode3D') as BoxParams['joineryMode3D']) || 'alle',
    joineryClearance3D: num('joineryClearance3D', 0.25),

    pagePreset: (fd.get('pagePreset') as PagePreset) || defaultPresetForTarget((fd.get('outputTarget') as OutputTarget) || 'paper'),
    customPageWidth: num('customPageWidth', 210),
    customPageHeight: num('customPageHeight', 297),
    pageMargin: num('pageMargin', 5),
    autoRotate: checked('autoRotate'),
    seamGlueWidth: num('seamGlueWidth', 0),

    pdfLineWidth: num('pdfLineWidth', 0.15),
    pdfLineColor: String(fd.get('pdfLineColor') || '#9ca3af'),
  };
}

/**
 * Stellt sicher, dass das Sichtfenster beim Aktivieren auf Maximalgröße gesetzt wird
 * und keine größeren Maße im Formular zulässt (sofortige Korrektur auf das Maximum).
 */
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

function updateUIState(prevTarget: OutputTarget): void {
  const p = currentParams;

  // Presets je nach Ausgabemodus aktualisieren
  p.pagePreset = populatePagePresets(p.outputTarget, p.pagePreset);

  // Einheiten-Labels aktualisieren
  document.querySelectorAll('.u-label').forEach((el) => {
    el.textContent = p.unit;
  });

  // Sichtbarkeit Untergruppen
  windowFields.classList.toggle('hidden', !p.windowEnabled);
  customPageFields.classList.toggle('hidden', p.pagePreset !== 'Benutzerdefiniert');
  sectionPDF.classList.toggle('hidden', p.outputTarget !== 'paper');
  section3D.classList.toggle('hidden', p.outputTarget !== '3d');

  // Hinweis zum Ausgabemodus
  if (p.outputTarget === '3d') {
    modeHint.textContent =
      '3D-Druck: Dicke = Materialdicke, Falzkanten = 0,2 mm Filmscharniere, einheitliche Klebelaschen & Nuten.';
  } else if (p.outputTarget === 'plotter') {
    modeHint.textContent =
      'Plotter: SVG mit getrennten Schnitt- (Rot) & Falz-Layern (Blau). Bodenlaschen je 50 %.';
  } else {
    modeHint.textContent =
      'Papier/Karton: Mehrseitiges 1:1-PDF inkl. Kontroll-Maßstab. Bodenlaschen verdoppeln den Boden (je 50 %).';
  }

  // Kontextabhängige Export-Buttons (nur sinnvolle Formate anzeigen!)
  const isPaper = p.outputTarget === 'paper';
  const isPlotter = p.outputTarget === 'plotter';
  const is3D = p.outputTarget === '3d';

  btnPDF.classList.toggle('hidden', !isPaper);
  btnSVG.classList.toggle('hidden', !(isPaper || isPlotter));
  btnSTL.classList.toggle('hidden', !is3D);
  btn3MF.classList.toggle('hidden', !is3D);

  btnPDF.classList.toggle('btn-primary', isPaper);
  btnSVG.classList.toggle('btn-primary', isPlotter);
  btn3MF.classList.toggle('btn-primary', is3D);
  btnSTL.classList.remove('btn-primary');

  // Wenn Nutzer den Ausgabemodus wechselt, passende Ansicht wählen
  if (prevTarget !== p.outputTarget) {
    if (is3D) {
      switchView('3d');
    } else if (activeView === '3d') {
      switchView('2d');
    }
  }
}

function updateExportButtonLabels(): void {
  const multi = currentTiles.length > 1;
  btnSVG.textContent =
    currentParams.outputTarget === 'plotter'
      ? multi
        ? 'SVG Plotter (ZIP)'
        : 'SVG (Plotter)'
      : multi
        ? 'SVG (ZIP)'
        : 'SVG';
  btnSTL.textContent = multi ? 'STL (ZIP)' : 'STL';
  btn3MF.textContent = '3MF';
}

function updatePlateFocusHint(plateIdx: number, total: number): void {
  if (total > 1) {
    plateFocusHint.textContent = `Drehpunkt: Platte ${plateIdx + 1}/${total} (Klick wechselt)`;
    plateFocusHint.classList.remove('hidden');
  } else {
    plateFocusHint.classList.add('hidden');
  }
}

function switchView(view: '2d' | '3d'): void {
  activeView = view;
  tabButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
  view2DEl.classList.toggle('hidden', view !== '2d');
  view3DEl.classList.toggle('hidden', view !== '3d');
  controls3D.classList.toggle('hidden', view !== '3d');

  if (view === '3d') {
    if (!viewer3D) {
      viewer3D = new Preview3DViewer(view3DEl, {
        initialColor: current3DColor,
        initialDark: isDarkTheme,
        onFocusChange: updatePlateFocusHint,
      });
    }
    ensureMeshes3DAndRender();
  }
}

function ensureMeshes3D(): MeshData3D[] {
  if (!wasm) return [];
  if (!currentMeshes3D) {
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const tiles3D = currentCfg.is3D
      ? currentTiles
      : computeAllTiles(cfg3D, currentPage.usableW, currentPage.usableH, currentParams.autoRotate);
    currentMeshes3D = tiles3D.map((t) => buildTile3DMesh(wasm!, t, cfg3D));
  }
  return currentMeshes3D;
}

function ensureMeshes3DAndRender(): void {
  if (!wasm || !viewer3D) return;
  const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
  const tiles3D = currentCfg.is3D
    ? currentTiles
    : computeAllTiles(cfg3D, currentPage.usableW, currentPage.usableH, currentParams.autoRotate);
  const meshes = ensureMeshes3D();
  viewer3D.updateMeshes(
    tiles3D.map((tile, i) => ({ tile, mesh: meshes[i] })),
    currentPage,
    first3DRender
  );
  first3DRender = false;
}

function recompute(): void {
  if (!wasm) return;

  const prevTarget = currentParams.outputTarget;
  currentParams = readFormParams();
  updateUIState(prevTarget);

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
  currentBuilt2D = currentTiles.map((t) => buildTile2D(wasm!, t, currentCfg));
  currentMeshes3D = null;

  updateExportButtonLabels();

  // Fenster-Hinweis aktualisieren
  if (currentCfg.windowEnabled) {
    const wInfo = windowEffectiveDims(currentCfg);
    const s = unitToMM(currentParams.unit);
    const maxWU = Math.floor((wInfo.maxW / s) * 10 + 1e-6) / 10;
    const maxHU = Math.floor((wInfo.maxH / s) * 10 + 1e-6) / 10;
    windowLimitHint.textContent = `Maximal zulässig (Klebelaschen-Rand): ${maxWU} × ${maxHU} ${currentParams.unit}`;
    windowLimitHint.className = 'hint';
  }

  // Statuszeile aktualisieren
  const n = currentTiles.length;
  const partsTxt = n === 1 ? '1 Teil (passt komplett)' : `${n} Teile (mit Trenn-Klebelaschen)`;
  let extra = '';
  if (currentCfg.is3D) {
    const actualT = Math.max(currentCfg.matT, currentCfg.foldT3D);
    const tabT = Math.round(seamTabThickness3D(actualT, currentCfg.foldT3D) * 100) / 100;
    extra = `  ·  Wand ${Math.round(currentCfg.matT * 100) / 100} mm, Falz ${currentCfg.foldT3D} mm`;
    if (currentCfg.joineryMode3D !== 'aus' && currentCfg.matT > currentCfg.foldT3D + 0.25) {
      extra += `, Klebenut ${tabT} mm`;
    }
  }
  statusSummary.textContent = `${partsTxt}  ·  ${PAGE_PRESETS[currentPage.preset].label}${extra}`;

  // 2D-Vorschau rendern
  renderPreview2D(view2DEl, currentBuilt2D, currentPage);

  // 3D-Vorschau bei Bedarf sofort aktualisieren
  if (activeView === '3d') {
    ensureMeshes3DAndRender();
  }
}

// 3D-Farbauswahl Events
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

// PDF-Linienfarbe Swatches
function setPdfColor(hex: string): void {
  pdfLineColorInput.value = hex;
  currentParams.pdfLineColor = hex;
  pdfSwatchButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.pdfColor?.toLowerCase() === hex.toLowerCase())
  );
}

pdfSwatchButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.pdfColor) setPdfColor(btn.dataset.pdfColor);
  });
});

pdfLineColorInput.addEventListener('input', () => {
  setPdfColor(pdfLineColorInput.value);
});

// Debounced Neuberechnung bei Eingaben
let debounceTimer = 0;
form.addEventListener('input', () => {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(recompute, 60);
});
form.addEventListener('change', () => {
  window.clearTimeout(debounceTimer);
  recompute();
});

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const v = btn.dataset.view as '2d' | '3d';
    switchView(v);
  });
});

btnResetCam.addEventListener('click', () => {
  viewer3D?.resetCamera();
});

// Exporte
btnPDF.addEventListener('click', () => {
  if (currentBuilt2D.length === 0) return;
  exportPDF(currentBuilt2D, currentCfg, currentPage, {
    lineWidth: currentParams.pdfLineWidth,
    lineColor: currentParams.pdfLineColor,
  });
});

btnSVG.addEventListener('click', async () => {
  if (currentBuilt2D.length === 0) return;
  btnSVG.disabled = true;
  try {
    await exportSVG(currentBuilt2D, currentCfg, currentPage, true);
  } finally {
    btnSVG.disabled = false;
  }
});

btnSTL.addEventListener('click', async () => {
  if (!wasm) return;
  btnSTL.disabled = true;
  try {
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const meshes = ensureMeshes3D();
    await exportSTL(
      meshes.map((mesh, i) => ({ name: `Teil_${i + 1}`, mesh })),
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
    const tiles3D = currentCfg.is3D
      ? currentTiles
      : computeAllTiles(cfg3D, currentPage.usableW, currentPage.usableH, currentParams.autoRotate);
    const meshes = ensureMeshes3D();
    const gap = 15;
    let cursorX = 0;
    const parts: ThreeMFPart[] = tiles3D.map((t, i) => {
      const p: ThreeMFPart = {
        name: `Faltschachtel_Teil_${i + 1}`,
        mesh: meshes[i],
        offsetX: cursorX,
        offsetY: 0,
      };
      cursorX += t.width + gap;
      return p;
    });
    await export3MF(parts, cfg3D);
  } finally {
    btn3MF.disabled = false;
  }
});

// Start
initTheme();
populatePagePresets(DEFAULT_PARAMS.outputTarget, DEFAULT_PARAMS.pagePreset);

initManifold()
  .then((m) => {
    wasm = m;
    loadingOverlay.classList.add('hidden');
    recompute();
  })
  .catch((err) => {
    console.error('Manifold-3D Initialisierung fehlgeschlagen:', err);
    loadingOverlay.innerHTML = `<div style="color:#b91c1c;padding:20px;text-align:center;">Fehler beim Laden der 3D-Engine: ${String(err)}</div>`;
  });

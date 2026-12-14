import './style.css';
import { type ManifoldToplevel } from 'manifold-3d';
import { seamTabThickness3D, windowEffectiveDims } from './core/boxGeometry';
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
  getPageInfo,
  OutputTarget,
  PAGE_PRESETS,
  PageInfo,
  PagePreset,
  paramsToConfigMM,
  TileSpec,
  Unit,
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

let currentParams: BoxParams = { ...DEFAULT_PARAMS };
let currentCfg: BoxConfigMM = paramsToConfigMM(currentParams);
let currentPage: PageInfo = getPageInfo(currentParams);
let currentTiles: TileSpec[] = [];
let currentBuilt2D: BuiltTile2D[] = [];
let currentMeshes3D: MeshData3D[] | null = null;

// DOM-Elemente
const form = document.getElementById('params-form') as HTMLFormElement;
const pagePresetSelect = document.getElementById('pagePreset') as HTMLSelectElement;
const customPageFields = document.getElementById('custom-page-fields') as HTMLElement;
const windowFields = document.getElementById('window-fields') as HTMLElement;
const windowLimitHint = document.getElementById('window-limit-hint') as HTMLElement;
const modeHint = document.getElementById('mode-hint') as HTMLElement;
const section3D = document.getElementById('section-3d') as HTMLElement;
const statusSummary = document.getElementById('status-summary') as HTMLElement;
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const view2DEl = document.getElementById('view-2d') as HTMLElement;
const view3DEl = document.getElementById('view-3d') as HTMLElement;
const btnResetCam = document.getElementById('btn-reset-cam') as HTMLButtonElement;
const btnPDF = document.getElementById('btn-export-pdf') as HTMLButtonElement;
const btnSVG = document.getElementById('btn-export-svg') as HTMLButtonElement;
const btnSTL = document.getElementById('btn-export-stl') as HTMLButtonElement;
const btn3MF = document.getElementById('btn-export-3mf') as HTMLButtonElement;
const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));

// Seiten-Presets befüllen
(Object.keys(PAGE_PRESETS) as PagePreset[]).forEach((key) => {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = PAGE_PRESETS[key].label;
  if (key === DEFAULT_PARAMS.pagePreset) opt.selected = true;
  pagePresetSelect.appendChild(opt);
});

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
    thumbDiameter: num('thumbDiameter', 15),
    tuckFlap: num('tuckFlap', 15),
    glueWidth: num('glueWidth', 10),
    glueAngle: num('glueAngle', 80),
    materialThickness: num('materialThickness', 1.2),
    cornerRadius: num('cornerRadius', 10),

    windowEnabled: checked('windowEnabled'),
    windowWidth: num('windowWidth', 26),
    windowHeight: num('windowHeight', 34),
    windowCornerRadius: num('windowCornerRadius', 4),
    windowOffsetY: num('windowOffsetY', 0),

    outputTarget: (fd.get('outputTarget') as OutputTarget) || 'paper',
    foldThickness3D: num('foldThickness3D', 0.2),
    foldProfile3D: (fd.get('foldProfile3D') as BoxParams['foldProfile3D']) || 'v_nut',
    foldGrooveWidthOverride: 0,
    joineryMode3D: (fd.get('joineryMode3D') as BoxParams['joineryMode3D']) || 'alle',
    joineryClearance3D: num('joineryClearance3D', 0.25),

    pagePreset: (fd.get('pagePreset') as PagePreset) || 'A4',
    customPageWidth: num('customPageWidth', 210),
    customPageHeight: num('customPageHeight', 297),
    pageMargin: num('pageMargin', 5),
    autoRotate: checked('autoRotate'),
    seamGlueWidth: num('seamGlueWidth', 0),
  };
}

function updateUIState(prevTarget: OutputTarget): void {
  const p = currentParams;

  // Einheiten-Labels aktualisieren
  document.querySelectorAll('.u-label').forEach((el) => {
    el.textContent = p.unit;
  });

  // Sichtbarkeit Untergruppen
  windowFields.classList.toggle('hidden', !p.windowEnabled);
  customPageFields.classList.toggle('hidden', p.pagePreset !== 'Benutzerdefiniert');
  section3D.classList.toggle('hidden', p.outputTarget !== '3d');

  // Hinweis zum Ausgabemodus + sinnvolle Defaults bei Moduswechsel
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

  // Export-Button-Hervorhebung je nach Zielmodus
  btnPDF.classList.toggle('btn-primary', p.outputTarget === 'paper');
  btnSVG.classList.toggle('btn-primary', p.outputTarget === 'plotter');
  btn3MF.classList.toggle('btn-primary', p.outputTarget === '3d');
  btnSTL.classList.remove('btn-primary');

  // Wenn Nutzer auf 3D-Druck wechselt, automatisch auf 3D-Vorschau schalten
  if (prevTarget !== p.outputTarget) {
    if (p.outputTarget === '3d') {
      if (p.pagePreset === 'A4' || p.pagePreset === 'A3' || p.pagePreset === 'A5') {
        pagePresetSelect.value = 'Druckbett_256x256';
        currentParams.pagePreset = 'Druckbett_256x256';
      }
      switchView('3d');
    } else if (activeView === '3d') {
      switchView('2d');
    }
  }
}

function switchView(view: '2d' | '3d'): void {
  activeView = view;
  tabButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
  view2DEl.classList.toggle('hidden', view !== '2d');
  view3DEl.classList.toggle('hidden', view !== '3d');
  btnResetCam.classList.toggle('hidden', view !== '3d');

  if (view === '3d') {
    if (!viewer3D) {
      viewer3D = new Preview3DViewer(view3DEl);
    }
    ensureMeshes3DAndRender();
  }
}

function ensureMeshes3D(): MeshData3D[] {
  if (!wasm) return [];
  if (!currentMeshes3D) {
    // Im 3D-Export / 3D-Viewer sicherstellen, dass wir mit mindestens sinnvoller 3D-Dicke arbeiten
    const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
    const tiles3D =
      currentCfg.is3D
        ? currentTiles
        : computeAllTiles(cfg3D, currentPage.usableW, currentPage.usableH, currentParams.autoRotate);
    currentMeshes3D = tiles3D.map((t) => buildTile3DMesh(wasm!, t, cfg3D));
  }
  return currentMeshes3D;
}

function ensureMeshes3DAndRender(): void {
  if (!wasm || !viewer3D) return;
  const cfg3D: BoxConfigMM = { ...currentCfg, is3D: true };
  const tiles3D =
    currentCfg.is3D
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

  // Fenster-Hinweis aktualisieren
  if (currentCfg.windowEnabled) {
    const wInfo = windowEffectiveDims(currentCfg);
    if (wInfo.clamped) {
      windowLimitHint.textContent = `Begrenzt auf max. ${Math.round(wInfo.maxW * 10) / 10} × ${Math.round(wInfo.maxH * 10) / 10} mm (Klebelaschen-Rand).`;
      windowLimitHint.className = 'hint warn';
    } else {
      windowLimitHint.textContent = `Erlaubt bis max. ${Math.round(wInfo.maxW * 10) / 10} × ${Math.round(wInfo.maxH * 10) / 10} mm.`;
      windowLimitHint.className = 'hint';
    }
  }

  // Statuszeile aktualisieren
  const n = currentTiles.length;
  const partsTxt = n === 1 ? '1 Teil (passt komplett)' : `${n} Teile (mit Trenn-Klebelaschen)`;
  let extra = '';
  if (currentCfg.is3D) {
    const tabT = Math.round(seamTabThickness3D(Math.max(currentCfg.matT, currentCfg.foldT3D), currentCfg.foldT3D) * 100) / 100;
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
  exportPDF(currentBuilt2D, currentCfg, currentPage);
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
    const tiles3D = currentCfg.is3D
      ? currentTiles
      : computeAllTiles(cfg3D, currentPage.usableW, currentPage.usableH, currentParams.autoRotate);
    const meshes = ensureMeshes3D();
    await exportSTL(
      meshes.map((mesh, i) => ({ name: `Teil_${i + 1}`, mesh })),
      cfg3D
    );
    void tiles3D;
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

// Start: Manifold WASM laden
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

export type Lang = 'de' | 'en';

const LANG_STORAGE_KEY = 'faltschachtel-lang';

export function detectInitialLang(): Lang {
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  if (saved === 'de' || saved === 'en') return saved;

  const langs = navigator.languages && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language || 'en'];
  for (const l of langs) {
    if (l.toLowerCase().startsWith('de')) return 'de';
  }
  return 'en';
}

export function saveLang(lang: Lang): void {
  localStorage.setItem(LANG_STORAGE_KEY, lang);
}

export interface Translations {
  appTitle: string;
  appSubtitle: string;
  themeToLight: string;
  themeToDark: string;
  langSwitchTitle: string;

  // Sections
  secOutputMode: string;
  secDimensions: string;
  secDetails: string;
  secWindow: string;
  secPdfLines: string;
  secPlotter: string;
  sec3D: string;
  secPagePaper: string;
  secPagePlotter: string;
  secPage3D: string;

  // Output modes
  secBoxStyle: string;
  boxStyleLabel: string;
  boxStyleWrap: string;
  boxStyleTFold: string;
  bottomStyleLabel: string;
  bottomStyleTuck: string;
  bottomStyleGlued: string;
  modePaper: string;
  modePlotter: string;
  mode3D: string;
  hintPaper: string;
  hintPlotter: string;
  hint3D: string;

  // Fields
  unit: string;
  length: string;
  width: string;
  height: string;
  thumbDiameter: string;
  tuckFlap: string;
  glueWidth: string;
  glueAngle: string;
  materialThickness: string;
  cornerRadius: string;

  // Window
  active: string;
  windowWidth: string;
  windowHeight: string;
  windowCornerRadius: string;
  windowOffsetY: string;
  windowMaxHint: (w: number, h: number, unit: string) => string;

  // PDF options
  pdfLineWidth: string;
  pdfLineColor: string;
  pdfHint: string;
  swatchLightGray: string;
  swatchMidGray: string;
  swatchBlack: string;
  swatchMagenta: string;

  // Plotter options
  plotterFoldMode: string;
  plotterModePerforate: string;
  plotterModeScore: string;
  plotterModeNone: string;
  plotterDashLength: string;
  plotterGapLength: string;
  plotterHintPerforate: string;
  plotterHintScore: string;
  plotterHintNone: string;

  // 3D options
  foldThickness3D: string;
  foldProfile3D: string;
  profileVGroove: string;
  profileFlatGroove: string;
  joineryMode3D: string;
  joineryAll: string;
  joinerySeamOnly: string;
  joineryOff: string;
  joineryClearance3D: string;

  // Page options
  format: string;
  customWidth: string;
  customHeight: string;
  pageMargin: string;
  seamGlueWidth: string;
  autoRotate: string;
  presetGroupPaper: string;
  presetGroupBrotherLaser: string;
  presetGroup3D: string;
  presetGroupOther: string;
  presetCustom: string;
  presetUnlimited: string;

  // Toolbar & Views
  tab2DLayout: string;
  tab3DPlates: string;
  tab3DFolded: string;
  btnPdf: string;
  btnSvg: string;
  btnSvgZip: string;
  btnSvgPlotter: string;
  btnSvgPlotterZip: string;
  btnStl: string;
  btnStlZip: string;
  btn3mf: string;

  // Status & Controls
  loadingEngine: string;
  engineError: (err: string) => string;
  partSingle: string;
  partMulti: (sheets: number, parts: number) => string;
  statusWall: (mat: number, fold: number) => string;
  statusJoinery: (tabT: number) => string;
  sheetLabel: (idx: number, total: number, partCount: number) => string;
  badgeRotated: string;
  badgeGrid: string;

  // 2D Zoom
  zoomFit: string;
  zoomOut: string;
  zoomIn: string;

  // 3D Controls
  colorLabel: string;
  colorNeutralGray: string;
  colorCharcoal: string;
  colorWhite: string;
  colorBlue: string;
  colorOrange: string;
  colorGreen: string;
  colorCustom: string;
  lidOpenLabel: string;
  platePivotHint: (idx: number, total: number) => string;
  resetCamera: string;

  // PDF Footer
  pdfFooter: (L: number, B: number, H: number, idx: number, total: number) => string;

  // Footer & Imprint Modal
  btnIssue: string;
  btnIssueTitle: string;
  btnImprint: string;
  imprintTitle: string;
  imprintClose: string;
  imprintBodyHtml: string;
}

const DE: Translations = {
  appTitle: 'Faltschachtel-Generator',
  appSubtitle: 'PDF · Plotter-SVG · 3D-Druck (STL / 3MF)',
  themeToLight: 'In den Hellmodus wechseln',
  themeToDark: 'In den Dunkelmodus wechseln',
  langSwitchTitle: 'Switch to English',

  secOutputMode: 'Ausgabemodus',
  secDimensions: 'Maße & Einheit',
  secDetails: 'Details & Laschen',
  secWindow: 'Sichtfenster (Vorderseite)',
  secPdfLines: 'PDF-Linien (Druck)',
  secPlotter: 'Plotter-Falzkanten',
  sec3D: '3D-Druck & Falzkanten',
  secPagePaper: 'Seitengröße',
  secPagePlotter: 'Plotter-Matte / Format',
  secPage3D: 'Druckbett / 3D-Drucker',

  secBoxStyle: 'Bauform',
  boxStyleLabel: 'Faltart',
  boxStyleWrap: 'Rundum-Faltung (Steckschachtel)',
  boxStyleTFold: 'T-Faltung (Klappdeckel)',
  bottomStyleLabel: 'Bodenart',
  bottomStyleTuck: 'Steckboden (wie Deckel)',
  bottomStyleGlued: 'Geklebter Boden',
  modePaper: 'Papier / Karton',
  modePlotter: 'Plotter',
  mode3D: '3D-Druck',
  hintPaper: 'Papier/Karton: Mehrseitiges 1:1-PDF inkl. Kontroll-Maßstab. Bodenlaschen verdoppeln den Boden (je 50 %).',
  hintPlotter: 'Plotter: SVG mit getrennten Schnitt- (Rot) & Falz-Layern (Blau). Bodenlaschen je 50 %.',
  hint3D: '3D-Druck: Dicke = Materialdicke, Falzkanten = 0,2 mm Filmscharniere, einheitliche Klebelaschen & Nuten.',

  unit: 'Einheit',
  length: 'Länge',
  width: 'Breite',
  height: 'Höhe',
  thumbDiameter: 'Daumenlochdurchmesser',
  tuckFlap: 'Einstecklaschengröße',
  glueWidth: 'Klebeflächengröße',
  glueAngle: 'Klebeflächenwinkel',
  materialThickness: 'Materialdicke',
  cornerRadius: 'Radius abgerundete Ecken',

  active: 'Aktiv',
  windowWidth: 'Fensterbreite',
  windowHeight: 'Fensterhöhe',
  windowCornerRadius: 'Fenster-Eckenradius',
  windowOffsetY: 'Vertikaler Versatz',
  windowMaxHint: (w, h, u) => `Maximal zulässig (Klebelaschen-Rand): ${w} × ${h} ${u}`,

  pdfLineWidth: 'Liniendicke',
  pdfLineColor: 'Linienfarbe',
  pdfHint: 'Wird direkt in der 2D-Vorschau und im PDF-Export angezeigt.',
  swatchLightGray: 'Hellgrau (unauffällig)',
  swatchMidGray: 'Mittelgrau',
  swatchBlack: 'Schwarz',
  swatchMagenta: 'Magenta',

  plotterFoldMode: 'Falzkanten-Bearbeitung',
  plotterModePerforate: 'Perforieren (Messer)',
  plotterModeScore: 'Falzwerkzeug (separater Layer)',
  plotterModeNone: 'Keine Falzkanten',
  plotterDashLength: 'Schnittlänge',
  plotterGapLength: 'Steg / Abstand',
  plotterHintPerforate: 'Exportiert echte Einzelschnitte (kein CSS-Dash), sodass jeder Plotter zuverlässig perforiert statt durchzuschneiden.',
  plotterHintScore: 'Exportiert durchgezogene Falzlinien in einer eigenen blauen Gruppe (#score) — ideal für Cricut (auf „Falzen“ stellen), Silhouette (nach Linienfarbe), Brother & Laser.',
  plotterHintNone: 'Exportiert nur die reine Außenkontur (inkl. Fenster & Daumenloch) ohne Falzlinien.',

  foldThickness3D: 'Falzkantendicke',
  foldProfile3D: 'Falz-Profil',
  profileVGroove: 'V-Nut (90° Gehrung)',
  profileFlatGroove: 'Flachnut',
  joineryMode3D: 'Klebenuten am Gegenstück',
  joineryAll: 'Alle Klebelaschen',
  joinerySeamOnly: 'Nur Trenn-Klebelaschen',
  joineryOff: 'Aus',
  joineryClearance3D: 'Klebenut-Spiel (XY)',

  format: 'Format',
  customWidth: 'Breite',
  customHeight: 'Höhe',
  pageMargin: 'Sicherheitsrand',
  seamGlueWidth: 'Trenn-Klebelasche (0=Auto)',
  autoRotate: 'Automatisch 90° drehen',
  presetGroupPaper: 'Papierformate',
  presetGroupBrotherLaser: 'Brother & Laser',
  presetGroup3D: '3D-Drucker',
  presetGroupOther: 'Sonstige',
  presetCustom: 'Benutzerdefiniert',
  presetUnlimited: 'Unbegrenzt (1 Teil)',

  tab2DLayout: '2D-Schnittplan',
  tab3DPlates: 'Druckplatten (flach)',
  tab3DFolded: 'Fertige Box (gefaltet)',
  btnPdf: 'PDF (1:1)',
  btnSvg: 'SVG',
  btnSvgZip: 'SVG (ZIP)',
  btnSvgPlotter: 'SVG (Plotter)',
  btnSvgPlotterZip: 'SVG Plotter (ZIP)',
  btnStl: 'STL',
  btnStlZip: 'STL (ZIP)',
  btn3mf: '3MF',

  loadingEngine: 'Lade Manifold-3D Engine…',
  engineError: (err) => `Fehler beim Laden der 3D-Engine: ${err}`,
  partSingle: '1 Seite · 1 Teil (passt komplett)',
  partMulti: (sheets, parts) =>
    sheets === 1
      ? `1 Seite · ${parts} Teile (platzsparend kombiniert)`
      : `${sheets} Seiten · ${parts} Teile (mit Trenn-Klebelaschen)`,
  statusWall: (mat, fold) => `Wand ${mat} mm, Falz ${fold} mm`,
  statusJoinery: (tabT) => `Klebenut ${tabT} mm`,
  sheetLabel: (idx, total, partCount) =>
    partCount > 1 ? `Seite ${idx} / ${total} (${partCount} Teile)` : `Seite ${idx} / ${total}`,
  badgeRotated: '90° gedreht',
  badgeGrid: 'Raster-Schnitt',

  zoomFit: 'Einpassen',
  zoomOut: 'Verkleinern',
  zoomIn: 'Vergrößern',

  colorLabel: 'Farbe:',
  colorNeutralGray: 'Neutralgrau',
  colorCharcoal: 'Anthrazit',
  colorWhite: 'Weiß',
  colorBlue: 'Blau',
  colorOrange: 'Orange',
  colorGreen: 'Grün',
  colorCustom: 'Eigene Farbe wählen',
  lidOpenLabel: 'Deckel:',
  platePivotHint: (idx, total) => `Drehpunkt: Platte ${idx}/${total} (Klick wechselt)`,
  resetCamera: 'Kamera zurücksetzen',

  pdfFooter: (L, B, H, idx, total) =>
    `Faltschachtel ${L}×${B}×${H} mm  |  Teil ${idx}/${total}  |  100% / Tatsächliche Größe drucken`,

  btnIssue: 'Problem / Idee melden',
  btnIssueTitle: 'Neues Issue auf GitHub erstellen',
  btnImprint: 'Impressum',
  imprintTitle: 'Impressum & Datenschutz',
  imprintClose: 'Schließen',
  imprintBodyHtml: `
    <h3>Angaben gemäß § 5 DDG</h3>
    <p>
      Privates, nicht-kommerzielles Open-Source-Projekt.<br />
      Betreiber / Verantwortlicher: <strong>hellodosi</strong> (<a href="https://dosimo.de" target="_blank" rel="noopener noreferrer">dosimo.de</a>)<br />
      Kontakt &amp; Projektseite: <a href="https://github.com/hellodosi/faltschachtel-generator" target="_blank" rel="noopener noreferrer">github.com/hellodosi/faltschachtel-generator</a>
    </p>
    <h3>Datenschutz (DSGVO)</h3>
    <p>
      Diese Web-App läuft <strong>vollständig lokal in deinem Browser</strong>. Alle Berechnungen
      (2D-Schnittplan, PDF, SVG, STL, 3MF) erfolgen clientseitig — es werden keine Eingaben oder
      Dateien an einen Server übertragen. Es werden keine Tracking-Dienste oder Cookies eingesetzt;
      lediglich die gewählte Sprache und das Farbschema (Hell/Dunkel) werden lokal im
      <code>localStorage</code> deines Browsers gespeichert.
    </p>
    <p>
      Das Hosting dieser statischen Website erfolgt über <strong>GitHub Pages</strong> (GitHub, Inc.).
      Beim Aufruf der Seite verarbeitet GitHub technisch notwendige Zugriffsdaten (z. B. IP-Adresse)
      gemäß der <a href="https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener noreferrer">GitHub-Datenschutzerklärung</a>.
    </p>
    <h3>Haftungsausschluss &amp; Lizenz</h3>
    <p>
      Die erzeugten Vorlagen und 3D-Dateien werden ohne Gewähr auf Maßhaltigkeit oder Eignung
      für bestimmte Zwecke bereitgestellt. Bitte prüfe Maße und Druckeinstellungen vor dem
      Drucken bzw. Schneiden.
    </p>
  `,
};

const EN: Translations = {
  appTitle: 'Folding Box Generator',
  appSubtitle: 'PDF · Plotter SVG · 3D Print (STL / 3MF)',
  themeToLight: 'Switch to light mode',
  themeToDark: 'Switch to dark mode',
  langSwitchTitle: 'Auf Deutsch wechseln',

  secOutputMode: 'Output Mode',
  secDimensions: 'Dimensions & Unit',
  secDetails: 'Details & Flaps',
  secWindow: 'Front Window',
  secPdfLines: 'PDF Lines (Print)',
  secPlotter: 'Plotter Fold Lines',
  sec3D: '3D Print & Hinges',
  secPagePaper: 'Page Size',
  secPagePlotter: 'Plotter Mat / Size',
  secPage3D: 'Build Plate / 3D Printer',

  secBoxStyle: 'Box Style',
  boxStyleLabel: 'Folding style',
  boxStyleWrap: 'Wrap-around (Tuck-end box)',
  boxStyleTFold: 'T-fold (Hinged lid)',
  bottomStyleLabel: 'Bottom style',
  bottomStyleTuck: 'Tuck bottom (same as lid)',
  bottomStyleGlued: 'Glued bottom',
  modePaper: 'Paper / Card',
  modePlotter: 'Plotter',
  mode3D: '3D Print',
  hintPaper: 'Paper/Card: Multi-page 1:1 PDF with scale bar. Bottom flaps double the floor (50% each).',
  hintPlotter: 'Plotter: SVG with separate cut (red) & fold (blue) layers. Bottom flaps 50% each.',
  hint3D: '3D Print: Thickness = wall thickness, 0.2 mm living hinges, uniform glue tabs & pockets.',

  unit: 'Unit',
  length: 'Length',
  width: 'Width',
  height: 'Height',
  thumbDiameter: 'Thumb notch diameter',
  tuckFlap: 'Tuck flap size',
  glueWidth: 'Glue tab width',
  glueAngle: 'Glue tab angle',
  materialThickness: 'Material thickness',
  cornerRadius: 'Rounded corner radius',

  active: 'Enabled',
  windowWidth: 'Window width',
  windowHeight: 'Window height',
  windowCornerRadius: 'Window corner radius',
  windowOffsetY: 'Vertical offset',
  windowMaxHint: (w, h, u) => `Maximum allowed (glue tab margin): ${w} × ${h} ${u}`,

  pdfLineWidth: 'Line width',
  pdfLineColor: 'Line color',
  pdfHint: 'Reflected directly in both the 2D preview and the exported PDF.',
  swatchLightGray: 'Light gray (subtle)',
  swatchMidGray: 'Medium gray',
  swatchBlack: 'Black',
  swatchMagenta: 'Magenta',

  plotterFoldMode: 'Fold line handling',
  plotterModePerforate: 'Perforate (blade cuts)',
  plotterModeScore: 'Scoring tool (separate layer)',
  plotterModeNone: 'No fold lines',
  plotterDashLength: 'Cut length',
  plotterGapLength: 'Gap / bridge',
  plotterHintPerforate: 'Exports real individual line segments (no CSS dasharray) so every plotter cuts clean perforations instead of solid lines.',
  plotterHintScore: 'Exports solid fold lines in a separate blue group (#score) — ready for Cricut (set layer to Score), Silhouette (cut by color), Brother & lasers.',
  plotterHintNone: 'Exports only the cut outline (including window & thumb notch) with no fold lines.',

  foldThickness3D: 'Hinge thickness',
  foldProfile3D: 'Fold groove profile',
  profileVGroove: 'V-Groove (90° miter)',
  profileFlatGroove: 'Flat groove',
  joineryMode3D: 'Glue pockets on mating side',
  joineryAll: 'All glue tabs',
  joinerySeamOnly: 'Seam tabs only',
  joineryOff: 'Off',
  joineryClearance3D: 'Glue pocket clearance (XY)',

  format: 'Format',
  customWidth: 'Width',
  customHeight: 'Height',
  pageMargin: 'Safety margin',
  seamGlueWidth: 'Seam glue tab (0=Auto)',
  autoRotate: 'Auto-rotate 90°',
  presetGroupPaper: 'Paper Sizes',
  presetGroupBrotherLaser: 'Brother & Laser',
  presetGroup3D: '3D Printers',
  presetGroupOther: 'Other',
  presetCustom: 'Custom',
  presetUnlimited: 'Unlimited (1 part)',

  tab2DLayout: '2D Cut Layout',
  tab3DPlates: 'Build Plates (flat)',
  tab3DFolded: 'Assembled Box (3D)',
  btnPdf: 'PDF (1:1)',
  btnSvg: 'SVG',
  btnSvgZip: 'SVG (ZIP)',
  btnSvgPlotter: 'SVG (Plotter)',
  btnSvgPlotterZip: 'SVG Plotter (ZIP)',
  btnStl: 'STL',
  btnStlZip: 'STL (ZIP)',
  btn3mf: '3MF',

  loadingEngine: 'Loading Manifold-3D Engine…',
  engineError: (err) => `Failed to load 3D engine: ${err}`,
  partSingle: '1 sheet · 1 part (fits completely)',
  partMulti: (sheets, parts) =>
    sheets === 1
      ? `1 sheet · ${parts} parts (nested on 1 sheet)`
      : `${sheets} sheets · ${parts} parts (with seam glue tabs)`,
  statusWall: (mat, fold) => `Wall ${mat} mm, Hinge ${fold} mm`,
  statusJoinery: (tabT) => `Pocket ${tabT} mm`,
  sheetLabel: (idx, total, partCount) =>
    partCount > 1 ? `Sheet ${idx} / ${total} (${partCount} parts)` : `Sheet ${idx} / ${total}`,
  badgeRotated: 'Rotated 90°',
  badgeGrid: 'Grid split',

  zoomFit: 'Fit',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',

  colorLabel: 'Color:',
  colorNeutralGray: 'Neutral gray',
  colorCharcoal: 'Charcoal',
  colorWhite: 'White',
  colorBlue: 'Blue',
  colorOrange: 'Orange',
  colorGreen: 'Green',
  colorCustom: 'Custom color',
  lidOpenLabel: 'Lid:',
  platePivotHint: (idx, total) => `Pivot: Plate ${idx}/${total} (click to switch)`,
  resetCamera: 'Reset camera',

  pdfFooter: (L, B, H, idx, total) =>
    `Folding Box ${L}×${B}×${H} mm  |  Part ${idx}/${total}  |  Print at 100% / Actual Size`,

  btnIssue: 'Report Issue / Idea',
  btnIssueTitle: 'Open a new issue on GitHub',
  btnImprint: 'Imprint',
  imprintTitle: 'Imprint & Privacy',
  imprintClose: 'Close',
  imprintBodyHtml: `
    <h3>Legal Notice</h3>
    <p>
      Private, non-commercial open-source project.<br />
      Maintainer: <strong>hellodosi</strong> (<a href="https://dosimo.de" target="_blank" rel="noopener noreferrer">dosimo.de</a>)<br />
      Project &amp; Contact: <a href="https://github.com/hellodosi/faltschachtel-generator" target="_blank" rel="noopener noreferrer">github.com/hellodosi/faltschachtel-generator</a>
    </p>
    <h3>Privacy Notice</h3>
    <p>
      This web app runs <strong>100% locally in your browser</strong>. All geometry calculations
      and exports (PDF, SVG, STL, 3MF) happen client-side — no inputs or generated files are ever
      sent to a server. No tracking tools or cookies are used; only your selected language and
      theme preference are stored in your browser's <code>localStorage</code>.
    </p>
    <p>
      This static website is hosted on <strong>GitHub Pages</strong> (GitHub, Inc.), which may
      process standard technical access logs (e.g. IP address) in accordance with the
      <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener noreferrer">GitHub Privacy Statement</a>.
    </p>
    <h3>Disclaimer</h3>
    <p>
      Generated templates and 3D files are provided "as is" without warranty of any kind.
      Please verify dimensions and printer/cutter settings before printing or cutting.
    </p>
  `,
};

export const I18N: Record<Lang, Translations> = { de: DE, en: EN };

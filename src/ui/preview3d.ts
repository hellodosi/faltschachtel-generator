import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FoldedBoxMeshes, MeshData3D } from '../core/manifoldEngine';
import { BoxConfigMM, PageInfo, TileSpec } from '../core/types';

export interface Preview3DSheet {
  contentWidth: number;
  contentHeight: number;
  meshes: MeshData3D[];
}

interface PlateMeta {
  index: number;
  center: THREE.Vector3;
  size: number;
  borderLine: THREE.LineSegments | null;
}

export class Preview3DViewer {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private modelGroup: THREE.Group;
  private rafId = 0;
  private resizeObserver: ResizeObserver;

  private modelColorHex = '#8c96a6'; // Neutrales Grau (hebt sich auf Hell & Dunkel gut ab)
  private isDark = false;
  private bodyMaterials: THREE.MeshStandardMaterial[] = [];
  private edgeMaterials: THREE.LineBasicMaterial[] = [];
  private plateMaterials: THREE.MeshBasicMaterial[] = [];
  private plates: PlateMeta[] = [];
  private focusedPlateIndex = 0;
  private pickables: THREE.Object3D[] = [];

  // Gefaltete Box: Gelenke für Deckel-Öffnungs-Slider
  private lidPivot: THREE.Group | null = null;
  private lidOpenDeg = 28;
  private foldedBoxCenter: THREE.Vector3 | null = null;
  private foldedBoxSize = 100;

  // Sanfte Drehpunkt-Animation beim Anklicken einer Platte
  private targetGoal: THREE.Vector3 | null = null;
  private cameraGoal: THREE.Vector3 | null = null;

  // Click vs. Drag Erkennung
  private pointerDownPos = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private onFocusChange?: (plateIndex: number, total: number) => void;

  constructor(
    container: HTMLElement,
    options?: {
      initialColor?: string;
      initialDark?: boolean;
      onFocusChange?: (plateIndex: number, total: number) => void;
    }
  ) {
    this.container = container;
    if (options?.initialColor) this.modelColorHex = options.initialColor;
    if (options?.initialDark !== undefined) this.isDark = options.initialDark;
    this.onFocusChange = options?.onFocusChange;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.isDark ? 0x0f172a : 0xf1f5f9);

    const w = Math.max(300, container.clientWidth);
    const h = Math.max(300, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 6000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(140, -210, 180);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.94;

    // Wenn der Nutzer manuell dreht/zoomt, laufende Focus-Animation stoppen
    this.controls.addEventListener('start', () => {
      this.targetGoal = null;
      this.cameraGoal = null;
    });

    // Beleuchtung für gute Lesbarkeit der 0,2 mm V-Nuten & Klebenuten
    const hemi = new THREE.HemisphereLight(0xffffff, 0x64748b, 0.95);
    this.scene.add(hemi);

    const dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
    dir1.position.set(180, -160, 280);
    this.scene.add(dir1);

    const dir2 = new THREE.DirectionalLight(0xdbeafe, 0.45);
    dir2.position.set(-180, 140, 140);
    this.scene.add(dir2);

    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    // Klick-Handler zum Setzen des Drehpunkts auf eine Platte
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.plates.length <= 1) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // War ein Drag/Orbit, kein Klick

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.plateIndex as number | undefined;
      if (idx !== undefined && idx >= 0 && idx < this.plates.length) {
        this.focusPlate(idx, true);
      }
    }
  };

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);

    if (this.targetGoal && this.cameraGoal) {
      this.controls.target.lerp(this.targetGoal, 0.16);
      this.camera.position.lerp(this.cameraGoal, 0.16);
      if (
        this.controls.target.distanceTo(this.targetGoal) < 0.3 &&
        this.camera.position.distanceTo(this.cameraGoal) < 0.5
      ) {
        this.controls.target.copy(this.targetGoal);
        this.camera.position.copy(this.cameraGoal);
        this.targetGoal = null;
        this.cameraGoal = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  private computeEdgeColor(hex: string): THREE.Color {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    // Bei dunklem Filament hellere Kanten, bei hellem Filament dunklere Kanten
    return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.6), hsl.l < 0.32 ? 0.78 : 0.18);
  }

  public setModelColor(hex: string): void {
    this.modelColorHex = hex;
    const bodyColor = new THREE.Color(hex);
    const edgeColor = this.computeEdgeColor(hex);
    this.bodyMaterials.forEach((m) => m.color.copy(bodyColor));
    this.edgeMaterials.forEach((m) => m.color.copy(edgeColor));
  }

  public setDarkMode(isDark: boolean): void {
    this.isDark = isDark;
    this.scene.background = new THREE.Color(isDark ? 0x0f172a : 0xf1f5f9);
    const plateCol = new THREE.Color(isDark ? 0x1e293b : 0xe2e8f0);
    this.plateMaterials.forEach((m) => m.color.copy(plateCol));
    this.updatePlateBorders();
  }

  private updatePlateBorders(): void {
    const activeCol = new THREE.Color(this.isDark ? 0x38bdf8 : 0xc4185b);
    const idleCol = new THREE.Color(this.isDark ? 0x475569 : 0x94a3b8);
    this.plates.forEach((p) => {
      if (!p.borderLine) return;
      const mat = p.borderLine.material as THREE.LineBasicMaterial;
      mat.color.copy(p.index === this.focusedPlateIndex ? activeCol : idleCol);
    });
  }

  public focusPlate(plateIndex: number, smooth = true): void {
    if (this.plates.length === 0) return;
    const clamped = Math.max(0, Math.min(plateIndex, this.plates.length - 1));
    this.focusedPlateIndex = clamped;
    this.updatePlateBorders();

    const plate = this.plates[clamped];
    const currentOffset = this.camera.position.clone().sub(this.controls.target);

    if (smooth) {
      this.targetGoal = plate.center.clone();
      this.cameraGoal = plate.center.clone().add(currentOffset);
    } else {
      this.targetGoal = null;
      this.cameraGoal = null;
      const dist = Math.max(plate.size, 90) * 1.25;
      this.controls.target.copy(plate.center);
      this.camera.position.set(
        plate.center.x + dist * 0.35,
        plate.center.y - dist * 0.85,
        dist * 0.78
      );
      this.controls.update();
    }

    this.onFocusChange?.(this.focusedPlateIndex, this.plates.length);
  }

  public setLidOpenAngle(deg: number): void {
    this.lidOpenDeg = Math.max(0, Math.min(115, deg));
    if (this.lidPivot) {
      // Deckel klappt um die vordere Oberkante (y = -B/2, z = H) nach vorne/oben auf
      this.lidPivot.rotation.x = (this.lidOpenDeg * Math.PI) / 180;
    }
  }

  private clearModelGroup(): void {
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      this.modelGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
    this.bodyMaterials = [];
    this.edgeMaterials = [];
    this.plateMaterials = [];
    this.plates = [];
    this.pickables = [];
    this.lidPivot = null;
    this.foldedBoxCenter = null;
  }

  private makePartGroup(meshData: MeshData3D): THREE.Group {
    const bodyColor = new THREE.Color(this.modelColorHex);
    const edgeColor = this.computeEdgeColor(this.modelColorHex);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(meshData.vertices, 3));
    geo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
    geo.computeVertexNormals();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.42,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.bodyMaterials.push(bodyMat);

    const mesh = new THREE.Mesh(geo, bodyMat);
    const edgeMat = new THREE.LineBasicMaterial({
      color: edgeColor,
      transparent: true,
      opacity: 0.38,
    });
    this.edgeMaterials.push(edgeMat);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), edgeMat);

    const grp = new THREE.Group();
    grp.add(mesh);
    grp.add(edges);
    return grp;
  }

  /** Zeigt die fertig zusammengefaltete 3D-Schachtel inkl. beweglichem Klappdeckel. */
  public updateFoldedBox(meshes: FoldedBoxMeshes, cfg: BoxConfigMM, fitCamera = false): void {
    this.clearModelGroup();

    const { L, B, H } = cfg;
    const t = Math.max(0.35, cfg.matT);
    const boxRoot = new THREE.Group();

    // 1. Boden (flach auf z = 0)
    const bottom = this.makePartGroup(meshes.bottom);
    bottom.position.set(-L / 2, -B / 2, 0);
    boxRoot.add(bottom);

    // 2. Vorderseite (Schauseite mit Sichtfenster, y = -B/2, zeigt nach -Y zur Kamera)
    const frontWin = this.makePartGroup(meshes.frontWindowWall);
    frontWin.rotation.x = Math.PI / 2;
    frontWin.position.set(-L / 2, -B / 2 + t, 0);
    boxRoot.add(frontWin);

    // 3. Rückseite (mit Daumenloch, y = +B/2)
    const backThumb = this.makePartGroup(meshes.backThumbWall);
    backThumb.rotation.x = Math.PI / 2;
    backThumb.position.set(-L / 2, B / 2, 0);
    boxRoot.add(backThumb);

    // 4. Linke Seitenwand (x = -L/2 .. -L/2 + t, y = -B/2 .. +B/2, z = 0 .. H)
    // Reihenfolge ZXY: zuerst X=+90° (x,-z,y), dann Z=+90° (z,x,y) -> B auf +Y, H auf +Z, t auf +X
    const leftWall = this.makePartGroup(meshes.sideWall);
    leftWall.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY');
    leftWall.position.set(-L / 2, -B / 2, 0);
    boxRoot.add(leftWall);

    // 5. Rechte Seitenwand (x = +L/2 - t .. +L/2, y = -B/2 .. +B/2, z = 0 .. H)
    const rightWall = this.makePartGroup(meshes.sideWall);
    rightWall.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY');
    rightWall.position.set(L / 2 - t, -B / 2, 0);
    boxRoot.add(rightWall);

    // 6. Obere Staublaschen (nach INNEN geklappt unter dem Deckel)
    // Lokal dustFlap: x in [0..B], y in [0..dh], z in [0..t]
    // Links: Z=-90° -> (y, -x, z) => dh zeigt nach +X (innen!), y in [0..-B]
    const dustLeft = this.makePartGroup(meshes.dustFlap);
    dustLeft.rotation.z = -Math.PI / 2;
    dustLeft.position.set(-L / 2 + t, B / 2, H - t * 2);
    boxRoot.add(dustLeft);

    // Rechts: Z=+90° -> (-y, x, z) => dh zeigt nach -X (innen!), y in [0..+B]
    const dustRight = this.makePartGroup(meshes.dustFlap);
    dustRight.rotation.z = Math.PI / 2;
    dustRight.position.set(L / 2 - t, -B / 2, H - t * 2);
    boxRoot.add(dustRight);

    // 7. Deckel + Einstecklasche am Gelenk (Oberkante der Vorderseite: y = -B/2, z = H)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, -B / 2, H);

    const lid = this.makePartGroup(meshes.lid);
    lid.position.set(-L / 2, 0, -t);
    lidPivot.add(lid);

    if (meshes.tuckFlap) {
      const tuck = this.makePartGroup(meshes.tuckFlap);
      // Von der Hinterkante des Deckels (y = B - t) 90° nach unten (-Z) geklappt
      tuck.rotation.x = -Math.PI / 2;
      tuck.position.set(-L / 2, B - t * 1.2, -t);
      lidPivot.add(tuck);
    }

    this.lidPivot = lidPivot;
    this.setLidOpenAngle(this.lidOpenDeg);
    boxRoot.add(lidPivot);

    // Dezente Boden-Schattenplatte als Standfläche
    const padSize = Math.max(L, B) * 1.8;
    const padGeo = new THREE.PlaneGeometry(padSize, padSize);
    const padMat = new THREE.MeshBasicMaterial({
      color: this.isDark ? 0x1e293b : 0xe2e8f0,
      side: THREE.DoubleSide,
    });
    this.plateMaterials.push(padMat);
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(0, 0, -0.2);
    boxRoot.add(pad);

    this.modelGroup.add(boxRoot);
    this.modelGroup.position.set(0, 0, 0);

    this.foldedBoxCenter = new THREE.Vector3(0, 0, H * 0.5);
    this.foldedBoxSize = Math.max(L, B, H) * 1.45;
    this.onFocusChange?.(0, 1);

    if (fitCamera) {
      this.resetCamera();
    }
  }

  public updateMeshes(sheets: Preview3DSheet[], page: PageInfo, fitCamera = false): void {
    this.clearModelGroup();

    const bodyColor = new THREE.Color(this.modelColorHex);
    const edgeColor = this.computeEdgeColor(this.modelColorHex);
    const plateColor = new THREE.Color(this.isDark ? 0x1e293b : 0xe2e8f0);

    const gap = 28;
    let cursorX = 0;

    sheets.forEach((sheet, idx) => {
      const pw = page.width > 0 ? page.width : sheet.contentWidth;
      const ph = page.height > 0 ? page.height : sheet.contentHeight;
      const offX = page.width > 0 ? (pw - sheet.contentWidth) / 2 : 0;
      const offY = page.height > 0 ? (ph - sheet.contentHeight) / 2 : 0;

      const center = new THREE.Vector3(cursorX + pw / 2, ph / 2, 0);
      let borderLine: THREE.LineSegments | null = null;

      // Druckbett-Platte als Referenz & Klick-Fläche
      const plateGeo = new THREE.PlaneGeometry(pw, ph);
      const plateMat = new THREE.MeshBasicMaterial({
        color: plateColor.clone(),
        side: THREE.DoubleSide,
      });
      this.plateMaterials.push(plateMat);

      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.set(center.x, center.y, -0.15);
      plate.userData.plateIndex = idx;
      this.modelGroup.add(plate);
      this.pickables.push(plate);

      const borderGeo = new THREE.EdgesGeometry(plateGeo);
      const borderMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
      borderLine = new THREE.LineSegments(borderGeo, borderMat);
      borderLine.position.copy(plate.position);
      this.modelGroup.add(borderLine);

      // Alle 3D-Teile auf dieser Druckplatte
      for (const meshData of sheet.meshes) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(meshData.vertices, 3));
        geo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
        geo.computeVertexNormals();

        const bodyMat = new THREE.MeshStandardMaterial({
          color: bodyColor.clone(),
          roughness: 0.42,
          metalness: 0.06,
          side: THREE.DoubleSide,
        });
        this.bodyMaterials.push(bodyMat);

        const mesh = new THREE.Mesh(geo, bodyMat);
        mesh.position.set(cursorX + offX, offY, 0);
        mesh.userData.plateIndex = idx;
        this.modelGroup.add(mesh);
        this.pickables.push(mesh);

        const edgeMat = new THREE.LineBasicMaterial({
          color: edgeColor.clone(),
          transparent: true,
          opacity: 0.38,
        });
        this.edgeMaterials.push(edgeMat);

        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), edgeMat);
        edges.position.copy(mesh.position);
        this.modelGroup.add(edges);
      }

      this.plates.push({
        index: idx,
        center,
        size: Math.max(pw, ph),
        borderLine,
      });

      cursorX += pw + gap;
    });

    // Modellgruppe bleibt bei [0,0,0], sodass die erste Platte ihr eigenes sauberes Zentrum hat
    this.modelGroup.position.set(0, 0, 0);

    if (this.focusedPlateIndex >= this.plates.length) {
      this.focusedPlateIndex = 0;
    }
    this.updatePlateBorders();

    if (fitCamera && this.plates.length > 0) {
      this.focusPlate(0, false);
    } else if (this.plates.length > 0) {
      this.onFocusChange?.(this.focusedPlateIndex, this.plates.length);
    }
  }

  public resetCamera(): void {
    if (this.foldedBoxCenter) {
      const c = this.foldedBoxCenter;
      const dist = Math.max(this.foldedBoxSize, 75) * 1.35;
      this.targetGoal = null;
      this.cameraGoal = null;
      this.controls.target.copy(c);
      this.camera.position.set(c.x + dist * 0.62, c.y - dist * 0.95, c.z + dist * 0.52);
      this.controls.update();
      return;
    }
    if (this.plates.length === 0) return;
    this.focusPlate(0, false);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}

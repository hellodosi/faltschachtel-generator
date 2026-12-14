import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshData3D } from '../core/manifoldEngine';
import { PageInfo, TileSpec } from '../core/types';

export interface Preview3DItem {
  tile: TileSpec;
  mesh: MeshData3D;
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
  private lastBounds = new THREE.Box3();

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf1f5f9);

    const w = Math.max(300, container.clientWidth);
    const h = Math.max(300, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 5000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(160, -220, 190);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.92;

    // Beleuchtung für gute Lesbarkeit der 0,2 mm V-Nuten & Klebenuten
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.85);
    this.scene.add(hemi);

    const dir1 = new THREE.DirectionalLight(0xffffff, 0.95);
    dir1.position.set(180, -160, 260);
    this.scene.add(dir1);

    const dir2 = new THREE.DirectionalLight(0xe0f2fe, 0.45);
    dir2.position.set(-180, 140, 120);
    this.scene.add(dir2);

    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.animate();
  }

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
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public updateMeshes(items: Preview3DItem[], page: PageInfo, fitCamera = false): void {
    // Alte Meshes sauber freigeben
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

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.42,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x78350f,
      transparent: true,
      opacity: 0.35,
    });

    const gap = 25;
    let cursorX = 0;

    items.forEach((item) => {
      const pw = page.width > 0 ? page.width : item.tile.width;
      const ph = page.height > 0 ? page.height : item.tile.height;
      const offX = page.width > 0 ? (pw - item.tile.width) / 2 : 0;
      const offY = page.height > 0 ? (ph - item.tile.height) / 2 : 0;

      // Druckbett-Platte als Referenz
      if (page.width > 0 && page.height > 0) {
        const plateGeo = new THREE.PlaneGeometry(pw, ph);
        const plateMat = new THREE.MeshBasicMaterial({
          color: 0xe2e8f0,
          side: THREE.DoubleSide,
        });
        const plate = new THREE.Mesh(plateGeo, plateMat);
        plate.position.set(cursorX + pw / 2, ph / 2, -0.15);
        this.modelGroup.add(plate);

        const borderGeo = new THREE.EdgesGeometry(plateGeo);
        const borderMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
        const border = new THREE.LineSegments(borderGeo, borderMat);
        border.position.copy(plate.position);
        this.modelGroup.add(border);
      }

      // 3D-Teil
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(item.mesh.vertices, 3));
      geo.setIndex(new THREE.BufferAttribute(item.mesh.indices, 1));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, bodyMat.clone());
      mesh.position.set(cursorX + offX, offY, 0);
      this.modelGroup.add(mesh);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), edgeMat.clone());
      edges.position.copy(mesh.position);
      this.modelGroup.add(edges);

      cursorX += pw + gap;
    });

    // Gesamt-Bounding-Box zentrieren
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      this.modelGroup.position.set(-center.x, -center.y, 0);
      this.lastBounds.setFromObject(this.modelGroup);
      if (fitCamera) {
        this.resetCamera();
      }
    }
  }

  public resetCamera(): void {
    if (this.lastBounds.isEmpty()) return;
    const size = this.lastBounds.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, 80);
    const dist = maxDim * 1.15;
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(dist * 0.42, -dist * 0.85, dist * 0.78);
    this.controls.update();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}

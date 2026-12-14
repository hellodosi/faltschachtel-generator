import JSZip from 'jszip';
import { MeshData3D } from '../core/manifoldEngine';
import { BoxConfigMM } from '../core/types';
import { buildFileSlug, triggerBlobDownload } from './download';

/** Erzeugt ein binäres STL-ArrayBuffer aus einem Manifold-Mesh (in mm). */
export function buildBinarySTL(mesh: MeshData3D, headerText = 'Faltschachtel-Generator'): ArrayBuffer {
  const triCount = mesh.triangleCount;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);

  // 80-Byte Header
  for (let i = 0; i < Math.min(80, headerText.length); i++) {
    view.setUint8(i, headerText.charCodeAt(i) & 0x7f);
  }
  view.setUint32(80, triCount, true);

  const verts = mesh.vertices;
  const idx = mesh.indices;
  let offset = 84;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;

    const ax = verts[i0], ay = verts[i0 + 1], az = verts[i0 + 2];
    const bx = verts[i1], by = verts[i1 + 1], bz = verts[i1 + 2];
    const cx = verts[i2], cy = verts[i2 + 1], cz = verts[i2 + 2];

    // Flächennormale (b - a) × (c - a)
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len;
      ny /= len;
      nz /= len;
    }

    view.setFloat32(offset, nx, true); offset += 4;
    view.setFloat32(offset, ny, true); offset += 4;
    view.setFloat32(offset, nz, true); offset += 4;

    view.setFloat32(offset, ax, true); offset += 4;
    view.setFloat32(offset, ay, true); offset += 4;
    view.setFloat32(offset, az, true); offset += 4;

    view.setFloat32(offset, bx, true); offset += 4;
    view.setFloat32(offset, by, true); offset += 4;
    view.setFloat32(offset, bz, true); offset += 4;

    view.setFloat32(offset, cx, true); offset += 4;
    view.setFloat32(offset, cy, true); offset += 4;
    view.setFloat32(offset, cz, true); offset += 4;

    view.setUint16(offset, 0, true); offset += 2;
  }

  return buffer;
}

/** Kombiniert mehrere 3D-Meshes (z. B. mehrere Teile auf derselben Druckplatte) zu einem Mesh. */
export function mergeMeshes3D(meshes: MeshData3D[]): MeshData3D {
  if (meshes.length === 1) return meshes[0];
  let totalVerts = 0;
  let totalIndices = 0;
  for (const m of meshes) {
    totalVerts += m.vertexCount;
    totalIndices += m.indices.length;
  }
  const vertices = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);
  let vOff = 0;
  let iOff = 0;
  for (const m of meshes) {
    vertices.set(m.vertices, vOff * 3);
    for (let k = 0; k < m.indices.length; k++) {
      indices[iOff + k] = m.indices[k] + vOff;
    }
    vOff += m.vertexCount;
    iOff += m.indices.length;
  }
  return {
    vertices,
    indices,
    vertexCount: totalVerts,
    triangleCount: totalIndices / 3,
  };
}

export async function exportSTL(
  plates: Array<{ name: string; meshes: MeshData3D[] }>,
  cfg: BoxConfigMM
): Promise<void> {
  if (plates.length === 0) return;
  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);

  if (plates.length === 1) {
    const merged = mergeMeshes3D(plates[0].meshes);
    const buf = buildBinarySTL(merged, `${slug} ${plates[0].name}`);
    triggerBlobDownload(new Blob([buf], { type: 'application/octet-stream' }), `${slug}.stl`);
    return;
  }

  const zip = new JSZip();
  plates.forEach((item, idx) => {
    const merged = mergeMeshes3D(item.meshes);
    const buf = buildBinarySTL(merged, `${slug} Platte ${idx + 1}`);
    zip.file(`${slug}_platte_${idx + 1}_von_${plates.length}.stl`, buf);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slug}_stl_${plates.length}_platten.zip`);
}

import JSZip from 'jszip';
import { MeshData3D } from '../core/manifoldEngine';
import { BoxConfigMM } from '../core/types';
import { buildFileSlug, triggerBlobDownload } from './download';

function fmt(n: number): string {
  return (Math.round(n * 10000) / 10000).toString();
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`;

const RELS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;

export interface ThreeMFPart {
  name: string;
  mesh: MeshData3D;
  offsetX: number;
  offsetY: number;
}

/**
 * Erzeugt ein valides 3MF-Paket (kompatibel mit Bambu Studio, OrcaSlicer, PrusaSlicer, Cura).
 * Alle Teile werden als getrennte, benannte Objekte mit Millimeter-Einheit in einer Datei gespeichert.
 */
export async function export3MF(parts: ThreeMFPart[], cfg: BoxConfigMM): Promise<void> {
  if (parts.length === 0) return;

  const objectChunks: string[] = [];
  const buildItems: string[] = [];

  parts.forEach((part, idx) => {
    const id = idx + 1;
    const verts = part.mesh.vertices;
    const indices = part.mesh.indices;

    const vLines: string[] = [];
    for (let i = 0; i < part.mesh.vertexCount; i++) {
      vLines.push(
        `          <vertex x="${fmt(verts[i * 3])}" y="${fmt(verts[i * 3 + 1])}" z="${fmt(verts[i * 3 + 2])}" />`
      );
    }

    const tLines: string[] = [];
    for (let t = 0; t < part.mesh.triangleCount; t++) {
      tLines.push(
        `          <triangle v1="${indices[t * 3]}" v2="${indices[t * 3 + 1]}" v3="${indices[t * 3 + 2]}" />`
      );
    }

    objectChunks.push(
`    <object id="${id}" name="${part.name}" type="model">
      <mesh>
        <vertices>
${vLines.join('\n')}
        </vertices>
        <triangles>
${tLines.join('\n')}
        </triangles>
      </mesh>
    </object>`
    );

    // 3x4 affine Transformationsmatrix (Spalten 1..3 = Identität, Spalte 4 = Translation)
    const transform = `1 0 0 0 1 0 0 0 1 ${fmt(part.offsetX)} ${fmt(part.offsetY)} 0`;
    buildItems.push(`    <item objectid="${id}" transform="${transform}" />`);
  });

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">Faltschachtel-Generator</metadata>
  <metadata name="Title">Faltschachtel ${Math.round(cfg.L)}x${Math.round(cfg.B)}x${Math.round(cfg.H)}mm</metadata>
  <resources>
${objectChunks.join('\n')}
  </resources>
  <build>
${buildItems.join('\n')}
  </build>
</model>
`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
  zip.file('_rels/.rels', RELS_XML);
  zip.file('3D/3dmodel.model', modelXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const slug = buildFileSlug(cfg.L, cfg.B, cfg.H);
  triggerBlobDownload(blob, `${slug}.3mf`);
}

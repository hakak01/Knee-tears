// Dev / test helper: read models/knee (knee.glb with Draco, knee_sdf.bin) in Node. Needs `npm install` in tools/parts.
// Returns { man, parts: { name: { pos (Float32Array x,y,z… metres, knee frame), idx (Uint32Array) } }, sdf }. Prints nothing.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { parseSDF } from '../../js/sdf.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../models/knee');

export async function readKnee() {
  const man = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const doc = await io.read(path.join(DIR, man.glb.file)), parts = {};
  for (const mesh of doc.getRoot().listMeshes()) {
    const prim = mesh.listPrimitives()[0];
    parts[mesh.getName()] = { pos: new Float32Array(prim.getAttribute('POSITION').getArray()), idx: new Uint32Array(prim.getIndices().getArray()) };
  }
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(DIR, man.sdf.file)));
  const sdf = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return { man, parts, sdf };
}

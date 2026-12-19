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

/** knee-tears step 2A: one torn meniscus file (models/knee/tears/<id>.glb): { pos, uv (w, a/100 mm), idx }. */
export async function readTear(file) {
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const doc = await io.read(path.join(DIR, file)), prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  return { pos: new Float32Array(prim.getAttribute('POSITION').getArray()), uv: new Float32Array(prim.getAttribute('TEXCOORD_0').getArray()), idx: new Uint32Array(prim.getIndices().getArray()) };
}

/** knee-tears repair R2: models/knee/skin.glb (no Draco): { pos (m), uv, raw (_SKIN bytes: tibia, femur, patella weight, kind),
 *  idx, info (skin.json) }. */
export async function readSkin() {
  const info = JSON.parse(fs.readFileSync(path.join(DIR, 'skin.json'), 'utf8'));
  const doc = await new NodeIO().read(path.join(DIR, info.file)), prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  return { info, pos: new Float32Array(prim.getAttribute('POSITION').getArray()), uv: new Float32Array(prim.getAttribute('TEXCOORD_0').getArray()),
    raw: new Uint8Array(prim.getAttribute('_SKIN').getArray()), idx: new Uint32Array(prim.getIndices().getArray()) };
}

/** knee-tears repair R2 (tests): signed distance (m) from a point to a closed surface (pos m, idx): + inside (winding
 *  number), − outside. */
export async function surfaceGap(pos, idx) {
  const THREE = await import('three'), { MeshBVH } = await import('three-mesh-bvh'), { makeWinding } = await import('./sdfbuild.mjs');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  const bvh = new MeshBVH(g), wind = makeWinding(Float64Array.from(pos), Uint32Array.from(idx)), v = new THREE.Vector3(), hit = {};
  return (x, y, z) => { v.set(x, y, z); bvh.closestPointToPoint(v, hit); return wind(x, y, z) > 0.5 ? hit.distance : -hit.distance; };
}

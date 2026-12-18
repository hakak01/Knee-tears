// v4.6: the arthroscope LOOK (Scope page "Look: real"), drawn around the scope controller like a real scope in the hand:
// camera head (black, blue 4-way button pad, cable tail), coupler ring, scope with light post, steel sheath hub with the
// blue inflow stopcock. A generic camera head (no brand, no logo). Drawing only: tracking, contact stop and the scope view
// still use the rod line. Built in the rod frame (rod.aim): origin = the grip point on the rod line, -Z = to the tip,
// +Y = up from the controller (buttons up). Sizes in metres, close to a real 4 mm arthroscope + camera head.
import * as THREE from 'three';

const D2R = THREE.MathUtils.DEG2RAD;
export const HUB_END_M = 0.094;   // the sheath hub ends this far in front of the grip point (the bare shaft starts here)
const STOPCOCK_DEG = 180;         // inflow stopcock: opposite the light post (both turn with the post)

// shiny black plastic, matte black, steel, blue (Phong: cheap on the Quest, shiny without an environment map)
const mat = {
  black: new THREE.MeshPhongMaterial({ color: 0x17191d, specular: 0x7d838a, shininess: 70 }),
  matte: new THREE.MeshPhongMaterial({ color: 0x1d2025, specular: 0x30343a, shininess: 15, flatShading: true }),
  steel: new THREE.MeshPhongMaterial({ color: 0xaab2b9, specular: 0xffffff, shininess: 90 }),
  blue: new THREE.MeshPhongMaterial({ color: 0x1f8fe6, specular: 0x9cc8ff, shininess: 50 }),
  cable: new THREE.MeshPhongMaterial({ color: 0x262a31, specular: 0x30343a, shininess: 20 }),
};
/** Steel for the rod shaft and tip in the real look (js/rod.js; turned red when tracking is lost). */
export const steelMaterial = () => new THREE.MeshPhongMaterial({ color: 0xb9c1c8, specular: 0xffffff, shininess: 100 });

/** A solid of revolution about the rod: pts = [[radius, z], ...] from front (tip side) to back (z rising: else inside-out), m. */
function lathe(pts, m, seg = 32) {
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg);
  g.rotateX(Math.PI / 2);   // lathe height (y) -> rod axis (+z)
  return new THREE.Mesh(g, m);
}
/** A cylinder along the rod from z0 to z1. */
function tube(r, z0, z1, m, seg = 24) {
  const g = new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), seg);
  g.rotateX(Math.PI / 2); g.translate(0, 0, (z0 + z1) / 2);
  return new THREE.Mesh(g, m);
}

/** The button pad top: blue ring, a centre button and 4 arrow buttons (canvas picture). */
function padTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), C = 128;
  x.fillStyle = '#1f8fe6'; x.fillRect(0, 0, 256, 256);
  const button = (cx, cy, r) => { x.fillStyle = '#2b2f36'; x.beginPath(); x.arc(cx, cy, r, 0, 2 * Math.PI); x.fill(); };
  button(C, C, 30);
  x.strokeStyle = '#d8e6f2'; x.lineWidth = 5; x.beginPath(); x.arc(C, C, 12, 0, 2 * Math.PI); x.stroke();
  for (let k = 0; k < 4; k++) {   // arrow buttons at 12, 3, 6 and 9 o'clock, each with a white triangle pointing out
    const a = k * Math.PI / 2, bx = C + 78 * Math.sin(a), by = C - 78 * Math.cos(a);
    button(bx, by, 28);
    x.save(); x.translate(bx, by); x.rotate(a);
    x.strokeStyle = '#d8e6f2'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, -12); x.lineTo(11, 8); x.lineTo(-11, 8); x.closePath(); x.stroke();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Build the look. Returns { group, spin }: spin = the parts that turn with the light post (scope + sheath). */
export function buildScopeLook() {
  const group = new THREE.Group(); group.name = 'scope look';

  // ---- camera head: neck, body (widest in the hand), groove, cable strain relief, cable stub ----
  const curve = new THREE.SplineCurve([[0.0095, -0.036], [0.012, -0.030], [0.0155, -0.024], [0.019, -0.012], [0.0215, 0.004],
    [0.022, 0.024], [0.020, 0.042], [0.016, 0.056], [0.0125, 0.065]].map(([r, z]) => new THREE.Vector2(r, z)));
  const body = lathe(curve.getPoints(40).map(v => [v.x, v.y]), mat.black);   // smooth egg; open end: the coupler fills it
  const tail = lathe([[0.0112, 0.0655], [0.0118, 0.069], [0.0080, 0.090], [0.0056, 0.106]], mat.black);   // strain relief
  body.scale.y = tail.scale.y = 0.92;                   // a little flatter than wide
  const cable = tube(0.0052, 0.100, 0.150, mat.cable, 16);
  // button pad on top, over the hand: blue cylinder, picture on its top
  const padG = new THREE.CylinderGeometry(0.0105, 0.0105, 0.006, 32);
  const top = new THREE.MeshPhongMaterial({ map: padTexture(), specular: 0x6688aa, shininess: 40 });
  const pad = new THREE.Mesh(padG, [mat.blue, top, mat.blue]);   // groups: side, top, bottom
  pad.position.set(0, 0.0183, 0.015);

  // ---- coupler ring: faceted black ring, a small steel screw, a front lip ----
  const ring = tube(0.0175, -0.036, -0.050, mat.matte, 14);
  const lip = tube(0.012, -0.050, -0.054, mat.black);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 12), mat.steel);
  screw.position.set(0.0175 * Math.sin(60 * D2R), 0.0175 * Math.cos(60 * D2R), -0.043);
  screw.rotation.z = -60 * D2R;                         // sticks out of the ring at 2 o'clock
  group.add(body, tail, cable, pad, ring, lip, screw);

  // ---- scope + sheath (turn with the light post): eyepiece, light post, hub, stopcock ----
  const spin = new THREE.Group(); spin.name = 'scope + sheath (light post)';
  const eyepiece = tube(0.008, -0.050, -0.060, mat.black);
  const band = tube(0.0085, -0.060, -0.0625, mat.steel);
  // light post: straight up from the eyepiece (+Y = the post side), steel, with a wider end for the light cable
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0032, 0.014, 16), mat.steel);
  post.position.set(0, 0.0145, -0.0555);
  const postEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.004, 16), mat.steel);
  postEnd.position.set(0, 0.0225, -0.0555);
  // sheath hub: steel, one groove, then a taper down to the shaft
  const hub = lathe([[0.0026, -HUB_END_M], [0.0055, -0.082], [0.0068, -0.080], [0.0068, -0.068], [0.0060, -0.067],
    [0.0068, -0.066], [0.0068, -0.0625]], mat.steel, 24);   // open ends: band + shaft fill them
  // inflow stopcock: steel fitting out of the hub, collar, blue lever leaning back toward the camera head
  const cock = new THREE.Group(); cock.rotation.z = -STOPCOCK_DEG * D2R; cock.position.z = -0.074;
  const fit = new THREE.Mesh(new THREE.CylinderGeometry(0.0023, 0.0023, 0.009, 12), mat.steel); fit.position.y = 0.0100;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 16), mat.steel); collar.position.y = 0.0145;
  const lever = new THREE.Mesh(new THREE.CapsuleGeometry(0.0024, 0.020, 4, 12), mat.blue);
  lever.rotation.x = 25 * D2R;                          // top end leans back (+z) toward the camera head
  lever.position.set(0, 0.0165 + 0.0122 * Math.cos(25 * D2R), 0.0122 * Math.sin(25 * D2R));
  cock.add(fit, collar, lever);
  spin.add(eyepiece, band, post, postEnd, hub, cock);
  group.add(spin);
  return { group, spin };
}

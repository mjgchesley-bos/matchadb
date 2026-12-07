import * as THREE from "three";
import { RY, hairShell, lockProfile, paint, skull, smooth, sweep, type Shell } from "@/lib/avatar3d-shapes";

// Every hair style and hat, in the order of HAIR_STYLES. Shapes are placed relative to the head centre (the `head` group).
type Ctx = {
  head: THREE.Group;
  hair: THREE.Material;
  /** a plain material in any colour */
  phys: (color: string, o?: THREE.MeshPhysicalMaterialParameters) => THREE.MeshPhysicalMaterial;
  color: string;
  dark: string;
};

const D = Math.PI / 180;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where the hair ends at each angle: hairline in front, then sides, then back. */
const line = (front: number, side: number, back: number, from = 38, to = 78): Shell["hem"] => (th) => {
  const a = Math.abs(th);
  const f = front - 0.035 * Math.cos(th * 9) * (1 - smooth(from * D, to * D, a));
  const s = f + (side - f) * smooth(from * D, to * D, a);
  return s + (back - s) * smooth(100 * D, 150 * D, a);
};

export function buildHair(hs: number, { head, hair, phys, color, dark }: Ctx) {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material = hair, x = 0, y = 0, z = 0) => {
    if (mat === hair && !geo.attributes.color) paint(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    head.add(m);
    return m;
  };
  const shell = (o: Shell) => add(hairShell(o));
  /** a lock through points given as [angle, polar angle, distance off the skull] */
  const onSkull = (pts: [number, number, number][], w: number, d: number, tip = 0.1) =>
    add(sweep(pts.map(([th, ph, off]) => skull(th * D, ph * D, off)), lockProfile(w, tip), lockProfile(d, tip), 5));
  const free = (pts: THREE.Vector3[], w: number, d: number, tip = 0.12) => add(sweep(pts, lockProfile(w, tip), lockProfile(d, tip), 6));
  const tie = (r: number, x: number, y: number, z: number, rx = Math.PI / 2, rz = 0) => add(new THREE.TorusGeometry(r, r * 0.26, 10, 28), phys("#c0577a", { roughness: 0.5 }), x, y, z).rotation.set(rx, 0, rz);
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    // a bun: a core wrapped in coils
    add(new THREE.SphereGeometry(r * 0.9, 28, 20), hair, x, y, z).scale.set(sx, sy, sz);
    for (let i = 0; i < 4; i++) {
      const t = add(new THREE.TorusGeometry(r * 0.72, r * 0.27, 12, 32), hair, x, y, z);
      t.rotation.set(Math.PI / 2 + (i - 1.5) * 0.42, (i % 2 ? 1 : -1) * 0.35, i * 0.8);
      t.scale.set(sx, sz, sy);
    }
  };
  /** a fringe of overlapping locks falling from the top of the head to just above the brows */
  const fringe = (low = 0.27) => {
    const ph = Math.acos(low / RY) / D;
    for (const [from, to, w] of [[-20, -52, 0.1], [-10, -30, 0.12], [0, -10, 0.13], [6, 11, 0.13], [14, 32, 0.12], [22, 53, 0.1]] as const)
      onSkull([[from * 0.5, 12, 0.07], [(from + to) / 2, ph - 26, 0.1], [to, ph + (Math.abs(to) > 40 ? 8 : 0), 0.055]], w, 0.04, 0.25);
  };
  /** a side-swept front: locks that rise from a parting and cross the forehead */
  const sweepFront = (dir: 1 | -1, drop = 62, lift = 0.1) => {
    for (const [a, b, w] of [[0, 0, 0.12], [1, 1, 0.11], [2, 2, 0.095]] as const)
      onSkull([[dir * (-48 + a * 4), 40 - b * 9, 0.03], [dir * -8, 36 - b * 6, lift + 0.02], [dir * (26 + a * 6), drop - 16 - b * 7, lift], [dir * (58 + a * 7), drop + 4 - b * 5, 0.035]], w, 0.055);
  };
  /** short back and sides with the ears showing */
  const cropped = (o: Partial<Shell> = {}) => shell({ hem: line(0.37, 0.14, -0.27, 52, 80), thick: 0.055, crown: 0.07, ...o });
  /** hair pulled back tight (ponytails, buns) */
  const pulled = () => {
    shell({ hem: line(0.36, -0.02, -0.34), thick: 0.05, crown: 0.025, grooves: 34, groove: 0.007 });
    for (const sx of [-1, 1]) onSkull([[sx * 48, 52, 0.045], [sx * 62, 74, 0.05], [sx * 66, 100, 0.04], [sx * 62, 122, 0.025]], 0.036, 0.022, 0.05);
  };
  const longShell = (hem: number, o: Partial<Shell> = {}) => shell({ hem: line(0.35, hem, hem - 0.1, 36, 74), hang: true, thick: 0.085, crown: 0.045, grooves: 30, ...o });
  /** locks that start at the parting, run past the cheeks and lie on the chest */
  const frontLocks = (len: number, wavy = 0) => {
    for (const sx of [-1, 1]) {
      const w = (y: number, k: number) => wavy * Math.sin(y * 11 + k);
      free([skull(sx * 18 * D, 30 * D, 0.03), skull(sx * 62 * D, 60 * D, 0.09), V(sx * 0.56, -0.12, 0.2), V(sx * (0.46 + w(0.45, 0)), -0.46, 0.29), V(sx * (0.31 + w(0.8, 1)), -0.8, 0.34), V(sx * 0.26, -len, 0.31)], 0.155, 0.064, 0.3);
      free([skull(sx * 40 * D, 40 * D, 0.03), skull(sx * 80 * D, 70 * D, 0.1), V(sx * 0.62, -0.2, 0.06), V(sx * (0.54 + w(0.5, 2)), -0.54, 0.2), V(sx * (0.41 + w(0.8, 3)), -0.82, 0.28), V(sx * 0.38, -len + 0.14, 0.27)], 0.135, 0.056, 0.24);
    }
  };
  const parting = () => {
    for (const sx of [-1, 1]) onSkull([[sx * 3, 22, 0.075], [sx * 34, 46, 0.085], [sx * 58, 68, 0.075], [sx * 68, 94, 0.055]], 0.095, 0.036, 0.08);
  };

  switch (hs) {
    case 1: // short
      cropped();
      sweepFront(1, 58, 0.07);
      break;
    case 2: // long
      longShell(-1.02);
      parting();
      break;
    case 3: // bun
      pulled();
      ball(0.22, 0, 0.67, -0.16);
      tie(0.15, 0, 0.56, -0.14);
      break;
    case 4: // bob
      shell({ hem: line(0.34, -0.43, -0.47, 36, 70), hang: true, thick: 0.115, crown: 0.045, curl: 0.12, flare: 0.1 });
      parting();
      break;
    case 5: { // curly
      const hem = line(0.34, -0.2, -0.38, 40, 80);
      shell({ hem, thick: 0.08, crown: 0.06, groove: 0 });
      const n = 170;
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / n) * 1.75, th = (i * 2.39996) % (Math.PI * 2) - Math.PI;
        const ph = Math.acos(y);
        if (Math.cos(ph) * RY < hem(th) + 0.05) continue;
        const p = skull(th, ph, 0.1 + 0.025 * Math.sin(i * 7.3));
        const r = 0.105 + 0.025 * Math.sin(i * 3.1);
        const curlM = add(new THREE.TorusGeometry(r * 0.62, r * 0.52, 10, 18), hair, p.x, p.y, p.z);
        curlM.lookAt(p.x * 3, p.y * 3, p.z * 3);
        curlM.rotateZ(i);
      }
      break;
    }
    case 6: { // cap
      cropped({ thick: 0.035, crown: 0 });
      const capM = phys(color, { roughness: 0.75, side: THREE.DoubleSide });
      const dome = add(new THREE.SphereGeometry(0.63, 56, 28, 0, Math.PI * 2, 0, Math.PI * 0.43), capM, 0, 0.07, -0.02);
      dome.rotation.x = -0.16;
      const brim = new THREE.Shape();
      brim.absellipse(0, 0, 0.43, 0.43, 0, Math.PI, false, 0);
      const b = add(new THREE.ExtrudeGeometry(brim, { depth: 0.025, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 32 }), capM, 0, 0.33, 0.44);
      b.rotation.x = Math.PI / 2 + 0.12;
      add(new THREE.SphereGeometry(0.05, 14, 10), phys(dark), 0, 0.7, -0.12).scale.set(1, 0.6, 1);
      break;
    }
    case 7: { // bamboo hat
      longShell(-0.5, { thick: 0.07, crown: 0 });
      const straw = phys("#e0bd72", { roughness: 0.85, side: THREE.DoubleSide });
      const lathe = new THREE.LatheGeometry([[0.001, 0.84], [0.1, 0.8], [0.5, 0.55], [0.94, 0.32], [0.93, 0.29], [0.6, 0.4], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 64);
      add(lathe, straw);
      for (const [r, y] of [[0.32, 0.68], [0.64, 0.48], [0.9, 0.34]]) add(new THREE.TorusGeometry(r, 0.012, 6, 64), phys("#b8923f"), 0, y, 0).rotation.x = Math.PI / 2;
      break;
    }
    case 8: { // headband
      longShell(-0.62, { curl: 0.06 });
      const band = add(new THREE.TorusGeometry(0.665, 0.045, 14, 64, Math.PI), phys("#c0577a", { roughness: 0.5 }), 0, 0.02, 0.03);
      band.rotation.x = -0.12;
      band.scale.set(0.98, 1.02, 1);
      break;
    }
    case 9: { // beret
      shell({ hem: line(0.34, -0.4, -0.45, 36, 70), hang: true, thick: 0.095, crown: 0, curl: 0.08, flare: 0.06 });
      const felt = phys("#3f7d3a", { roughness: 0.9, sheen: 1, sheenColor: new THREE.Color("#8fd08a") });
      const top = add(new THREE.SphereGeometry(0.62, 48, 24), felt, 0.07, 0.55, -0.06);
      top.scale.set(1.1, 0.38, 1.05);
      top.rotation.z = -0.2;
      add(new THREE.TorusGeometry(0.47, 0.035, 10, 56), phys("#2f6030", { roughness: 0.9 }), 0.01, 0.43, -0.02).rotation.set(Math.PI / 2 - 0.1, -0.2, 0);
      add(new THREE.CapsuleGeometry(0.022, 0.08, 4, 8), felt, 0.12, 0.81, -0.06).rotation.z = -0.25;
      break;
    }
    case 10: // ponytail
      pulled();
      free([V(0, 0.42, -0.5), V(0, 0.55, -0.78), V(0.05, 0.22, -0.9), V(0.12, -0.3, -0.68), V(0.18, -0.82, -0.5), V(0.2, -1.08, -0.46)], 0.2, 0.16, 0.1);
      free([V(0, 0.42, -0.5), V(-0.08, 0.5, -0.76), V(-0.1, 0.1, -0.82), V(-0.04, -0.4, -0.58), V(0.0, -0.78, -0.45)], 0.12, 0.1, 0.1);
      tie(0.13, 0, 0.44, -0.58, 0.5);
      break;
    case 11: // pigtails
      pulled();
      for (const sx of [-1, 1]) {
        free([V(sx * 0.46, 0.14, -0.12), V(sx * 0.7, 0.08, -0.08), V(sx * 0.74, -0.34, 0.04), V(sx * 0.68, -0.68, 0.16), V(sx * 0.7, -0.94, 0.18)], 0.18, 0.14, 0.1);
        tie(0.11, sx * 0.62, 0.11, -0.1, Math.PI / 2, sx * -1.1);
      }
      break;
    case 12: // pixie
      cropped({ hem: line(0.36, 0.02, -0.24, 48, 76), thick: 0.07 });
      sweepFront(-1, 70, 0.08);
      for (const sx of [-1, 1]) onSkull([[sx * 50, 52, 0.07], [sx * 68, 78, 0.07], [sx * 66, 104, 0.04]], 0.07, 0.035);
      break;
    case 13: // space buns
      pulled();
      for (const sx of [-1, 1]) {
        ball(0.2, sx * 0.43, 0.58, -0.1);
        tie(0.14, sx * 0.37, 0.48, -0.09, Math.PI / 2, sx * -0.6);
      }
      parting();
      break;
    case 14: // long wavy
      longShell(-1.12, { wave: 0.05, thick: 0.095, flare: 0.07 });
      parting();
      for (const sx of [-1, 1]) free([skull(sx * 66 * D, 66 * D, 0.06), V(sx * 0.62, -0.16, 0.12), V(sx * 0.48, -0.42, 0.25), V(sx * 0.54, -0.66, 0.29), V(sx * 0.4, -0.92, 0.33), V(sx * 0.46, -1.1, 0.28)], 0.11, 0.065);
      break;
    case 15: { // braid, brought forward over one shoulder
      pulled();
      parting();
      const path = new THREE.CatmullRomCurve3([V(0.34, -0.22, -0.4), V(0.58, -0.4, -0.12), V(0.52, -0.55, 0.2), V(0.36, -0.8, 0.36), V(0.28, -1.14, 0.35)]);
      free([V(0.1, 0.0, -0.52), V(0.34, -0.22, -0.44), V(0.58, -0.42, -0.12)], 0.17, 0.12, 0.8);
      const links = 13;
      for (let i = 1; i <= links; i++) {
        const s = i / (links + 1), p = path.getPoint(s), r = 0.122 - 0.055 * s;
        for (const sx of [-1, 1]) {
          const link = add(new THREE.SphereGeometry(r, 18, 14), hair, p.x + sx * r * 0.38, p.y, p.z + (sx > 0 ? 0.012 : -0.012));
          link.scale.set(0.72, 1.05, 0.72);
          link.rotation.z = sx * 0.65;
        }
      }
      tie(0.065, 0.28, -1.16, 0.35);
      free([V(0.28, -1.16, 0.35), V(0.27, -1.28, 0.36), V(0.25, -1.38, 0.35)], 0.085, 0.06, 0.1);
      break;
    }
    case 16: // buzz cut
      shell({ hem: line(0.38, 0.1, -0.28, 52, 80), thick: 0.016, crown: 0.004, groove: 0.002, grooves: 60 });
      break;
    case 17: // side part
      cropped({ thick: 0.06 });
      sweepFront(1, 64, 0.09);
      onSkull([[-48, 44, 0.04], [-70, 62, 0.075], [-78, 88, 0.05]], 0.09, 0.04);
      break;
    case 18: // slicked back
      cropped({ hem: line(0.4, 0.04, -0.33, 46, 78), thick: 0.065, groove: 0.004 });
      for (const th of [-44, -22, 0, 22, 44]) onSkull([[th, 50, 0.04], [th * 0.9, 24, 0.12], [180 - th * 0.8, 22, 0.1], [180 - th, 66, 0.045]], 0.1, 0.042);
      break;
    case 19: // man bun
      pulled();
      ball(0.17, 0, 0.58, -0.36);
      add(new THREE.TorusGeometry(0.12, 0.03, 10, 24), phys("#3a3a42"), 0, 0.5, -0.31).rotation.x = Math.PI / 2 - 0.5;
      break;
    case 20: // mohawk
      shell({ hem: line(0.39, 0.08, -0.28, 52, 80), thick: 0.01, crown: 0, groove: 0.001 });
      for (let i = 0; i < 9; i++) {
        const ph = 48 - i * 15; // front of the head over the crown to the nape
        const th = ph >= 0 ? 0 : 180;
        const h = 0.34 - Math.abs(i - 3) * 0.025;
        free([skull(th * D, Math.abs(ph) * D, -0.01), skull(th * D, Math.abs(ph - 3) * D, h * 0.6), skull(th * D, Math.abs(ph - (ph > 0 ? 12 : -4)) * D, h)], 0.07, 0.11, 0.06);
      }
      break;
    case 21: // pompadour
      cropped({ thick: 0.045 });
      for (const [x, w] of [[-0.17, 0.12], [0, 0.17], [0.17, 0.12]] as const)
        free([V(x, 0.4, 0.38), V(x * 1.1, 0.68, 0.52), V(x * 1.2, 0.82, 0.18), V(x, 0.62, -0.28)], w, 0.12, 0.2);
      break;
    case 22: { // beanie
      cropped({ hem: line(0.34, -0.05, -0.34, 44, 78), thick: 0.05, crown: 0 });
      const knit = phys(color, { roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color("#ffffff").multiplyScalar(0.35), side: THREE.DoubleSide });
      const hat = add(new THREE.SphereGeometry(0.645, 56, 28, 0, Math.PI * 2, 0, Math.PI * 0.44), knit, 0, 0.09, -0.03);
      hat.rotation.x = -0.24;
      hat.scale.set(1, 1.1, 1);
      const fold = add(new THREE.TorusGeometry(0.618, 0.07, 14, 72), phys(dark, { roughness: 0.95 }), 0, 0.22, -0.06);
      fold.rotation.x = Math.PI / 2 - 0.24;
      add(new THREE.IcosahedronGeometry(0.13, 3), phys("#efeadc", { roughness: 1, sheen: 1, sheenColor: new THREE.Color("#ffffff") }), 0, 0.82, -0.2);
      break;
    }
    case 23: { // bucket hat
      cropped({ hem: line(0.32, -0.18, -0.34, 40, 76), thick: 0.055, crown: 0 });
      const canvas = phys(color, { roughness: 0.9, side: THREE.DoubleSide });
      const hat = add(new THREE.LatheGeometry([[0.001, 0.82], [0.42, 0.8], [0.52, 0.72], [0.6, 0.38], [0.84, 0.2], [0.83, 0.17], [0.58, 0.32], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 64), canvas, 0, 0.03, -0.02);
      hat.rotation.x = -0.1;
      const band = add(new THREE.TorusGeometry(0.59, 0.03, 8, 64), phys(dark, { roughness: 0.9 }), 0, 0.455, -0.066);
      band.rotation.x = Math.PI / 2 - 0.1;
      break;
    }
    case 24: // undercut
      shell({ hem: line(0.39, 0.08, -0.28, 52, 80), thick: 0.012, crown: 0, groove: 0.001 });
      shell({ hem: line(0.4, 0.34, 0.2, 46, 80), thick: 0.05, crown: 0.07 });
      sweepFront(1, 56, 0.13);
      break;
    case 25: // long, worn in front
      longShell(-0.92);
      parting();
      frontLocks(1.14, 0.015);
      break;
    case 26: // long, down the back (ears showing, everything falls behind the shoulders)
      shell({ hem: line(0.35, 0.02, -1.35, 40, 76), hang: true, thick: 0.08, crown: 0.045, grooves: 30 });
      parting();
      break;
    case 27: // bangs
      shell({ hem: line(0.34, -0.43, -0.47, 36, 70), hang: true, thick: 0.1, crown: 0.045, curl: 0.1, flare: 0.07 });
      fringe();
      break;
    case 28: // long with bangs
      longShell(-1.05);
      fringe();
      break;
  }
}

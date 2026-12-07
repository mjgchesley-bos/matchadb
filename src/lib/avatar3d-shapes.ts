import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The shapes the 3D avatar is sculpted from. Everything is measured from the centre of the head, so hair and face features
// sit exactly on the same surface the head is drawn with (nothing can float off it).
export const RX = 0.55, RY = 0.6, RZ = 0.55;

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// jaw and chin: the lower half of the head narrows
const kx = (uy: number) => 1 - 0.2 * Math.max(0, -uy) ** 2.2;
const kz = (uy: number) => 1 - 0.1 * Math.max(0, -uy) ** 2;

/** A point on the skull: azimuth th (0 = face, +x = the viewer's right), polar angle ph (0 = crown), pushed out by off. */
export function skull(th: number, ph: number, off = 0): THREE.Vector3 {
  const uy = Math.cos(ph), r = Math.sin(ph);
  const p = new THREE.Vector3(Math.sin(th) * r * RX * kx(uy), uy * RY, Math.cos(th) * r * RZ * kz(uy));
  if (off) p.addScaledVector(new THREE.Vector3(p.x / (RX * RX), p.y / (RY * RY), p.z / (RZ * RZ)).normalize(), off);
  return p;
}

/** The front of the face at (x, y). */
export function faceZ(x: number, y: number): number {
  const uy = Math.max(-1, Math.min(1, y / RY));
  const ux = x / (RX * kx(uy));
  return Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)) * RZ * kz(uy);
}

export function headGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 72, 56);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const uy = p.getY(i);
    p.setXYZ(i, p.getX(i) * RX * kx(uy), uy * RY, p.getZ(i) * RZ * kz(uy));
  }
  geo.deleteAttribute("uv");
  geo.deleteAttribute("normal");
  const merged = mergeVertices(geo);
  merged.computeVertexNormals();
  return merged;
}

/** Hair shading is painted per vertex; plain shapes that share the hair material need a white coat. */
export function paint(geo: THREE.BufferGeometry, v = 1): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3));
  return geo;
}

export type Shell = {
  /** lowest point of the hair at each azimuth, measured from the head centre */
  hem: (th: number) => number;
  /** thickness over the skull */
  thick?: number;
  /** extra height at the crown */
  crown?: number;
  /** hair longer than the head hangs from it and lies on the shoulders and back */
  hang?: boolean;
  /** side-to-side wave in the hanging part */
  wave?: number;
  /** strand ridges */
  groove?: number;
  grooves?: number;
  /** ends turn inwards (a bob) */
  curl?: number;
  /** extra width of the hanging part */
  flare?: number;
};

const ARC = 0.58; // skull radius used to turn angles into lengths

/** One continuous sculpted mass of hair: it starts at the crown, follows the skull and then falls, so it is always attached. */
export function hairShell(o: Shell): THREE.BufferGeometry {
  const { thick = 0.07, crown = 0.05, hang = false, wave = 0, groove = 0.011, grooves = 26, curl = 0, flare = 0 } = o;
  const C = 168, R = 56;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const grid = (inner: boolean) => {
    const start = pos.length / 3;
    for (let c = 0; c < C; c++) {
      const th = -Math.PI + (c / C) * Math.PI * 2;
      const h = o.hem(th);
      const falls = hang && h < -0.04;
      const phEnd = falls ? Math.PI / 2 : Math.acos(Math.max(-0.99, Math.min(0.99, h / RY)));
      const arc = phEnd * ARC, drop = falls ? -h : 0, total = arc + drop;
      for (let r = 0; r <= R; r++) {
        const v = r / R, s = v * total;
        const base = new THREE.Vector3(), n = new THREE.Vector3();
        if (s <= arc || !falls) {
          const ph = s / ARC;
          base.copy(skull(th, ph));
          n.set(base.x / (RX * RX), base.y / (RY * RY), base.z / (RZ * RZ)).normalize();
        } else {
          const y = -(s - arc);
          const k = smooth(0, 0.62, -y);
          const sx = Math.sin(th), cz = Math.cos(th);
          const tx = sx * (0.5 + flare), tz = cz > 0 ? cz * (0.47 + flare) : cz * (0.36 + flare * 0.5);
          base.set(sx * RX + (tx - sx * RX) * k, y, cz * RZ + (tz - cz * RZ) * k);
          n.set(base.x, 0, base.z).normalize();
          if (curl) base.addScaledVector(n, -curl * smooth(0.6, 1, v));
          if (wave) base.addScaledVector(n, wave * Math.sin(-y * 12 + th * 4) * smooth(0, 0.3, -y));
        }
        const ridge = Math.sin(th * grooves + Math.sin(s * 3.2 + th * 2) * 1.6);
        const taper = 1 - 0.72 * smooth(0.86, 1, v);
        let t = inner ? 0.004 : (thick + crown * (1 - smooth(0, ARC * 1.3, s)) + groove * ridge * smooth(0.04, 0.3, v)) * taper;
        if (!inner) t = Math.max(t, 0.012);
        const p = base.clone().addScaledVector(n, t);
        pos.push(p.x, p.y, p.z);
        // a soft ring of shine below the crown, darker grooves, darker underneath
        const shine = 0.34 * Math.exp(-(((s - 0.42) / 0.16) ** 2));
        const shadeV = inner ? 0.7 : 1 + shine * smooth(0, 0.1, v) * (0.8 + 0.2 * ridge) + 0.1 * ridge * smooth(0.04, 0.3, v);
        col.push(shadeV, shadeV, shadeV);
      }
    }
    return start;
  };
  const out = grid(false), inn = grid(true);
  const at = (start: number, c: number, r: number) => start + (c % C) * (R + 1) + r;
  for (let c = 0; c < C; c++) {
    for (let r = 0; r < R; r++) {
      idx.push(at(out, c, r), at(out, c, r + 1), at(out, c + 1, r), at(out, c + 1, r), at(out, c, r + 1), at(out, c + 1, r + 1));
      idx.push(at(inn, c, r), at(inn, c + 1, r), at(inn, c, r + 1), at(inn, c + 1, r), at(inn, c + 1, r + 1), at(inn, c, r + 1));
    }
    // close the bottom edge
    idx.push(at(out, c, R), at(inn, c, R), at(out, c + 1, R), at(out, c + 1, R), at(inn, c, R), at(inn, c + 1, R));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

type Profile = (s: number) => number;

/** A shape swept along a curve with a changing width and depth: locks of hair, fringes, arms and legs. */
export function sweep(points: THREE.Vector3[], width: Profile, depth: Profile = width, ridges = 0, seg = 40, rad = 20): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const tan = new THREE.Vector3(), out = new THREE.Vector3(), n = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const s = i / seg;
    const p = curve.getPoint(s);
    curve.getTangent(s, tan);
    out.set(p.x, 0, p.z);
    if (out.lengthSq() < 1e-4) out.set(0, 0, 1);
    out.normalize();
    n.copy(out).addScaledVector(tan, -out.dot(tan));
    if (n.lengthSq() < 1e-4) n.set(0, 0, 1).addScaledVector(tan, -tan.z);
    n.normalize();
    side.crossVectors(tan, n).normalize();
    const w = width(s), d = depth(s);
    for (let j = 0; j < rad; j++) {
      const a = (j / rad) * Math.PI * 2;
      const ridge = ridges ? Math.sin(a * ridges + s * 4) : 0;
      const k = 1 + (ridges ? 0.07 * ridge : 0);
      pos.push(p.x + (side.x * Math.cos(a) * w + n.x * Math.sin(a) * d) * k, p.y + (side.y * Math.cos(a) * w + n.y * Math.sin(a) * d) * k, p.z + (side.z * Math.cos(a) * w + n.z * Math.sin(a) * d) * k);
      const v = 1 + 0.1 * ridge + 0.14 * Math.exp(-(((s - 0.25) / 0.18) ** 2)) * (ridges ? 1 : 0);
      col.push(v, v, v);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < rad; j++) {
      const a = i * rad + j, b = i * rad + ((j + 1) % rad), c = a + rad, d = b + rad;
      idx.push(a, c, b, c, d, b);
    }
  }
  // caps
  for (const [ring, s, flip] of [[0, 0, false], [seg * rad, 1, true]] as const) {
    const p = curve.getPoint(s);
    const centre = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    col.push(1, 1, 1);
    for (let j = 0; j < rad; j++) {
      const a = ring + j, b = ring + ((j + 1) % rad);
      if (flip) idx.push(centre, b, a);
      else idx.push(centre, a, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Radius of a lock of hair: rooted inside the hair, full in the middle, drawn to a soft point. */
export const lockProfile = (w: number, tip = 0.12): Profile => (s) => w * (s < 0.35 ? 0.55 + 0.45 * smooth(0, 0.35, s) : 1 - (1 - tip) * smooth(0.45, 1, s));

/** Radius of a limb with rounded ends. */
export const limbProfile = (a: number, b: number): Profile => (s) => {
  const r = a + (b - a) * s, e = 0.1;
  const k = s < e ? Math.sqrt(Math.max(0, 1 - ((e - s) / e) ** 2)) : s > 1 - e ? Math.sqrt(Math.max(0, 1 - ((s - 1 + e) / e) ** 2)) : 1;
  return Math.max(0.004, r * k);
};

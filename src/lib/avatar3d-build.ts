import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { DESIGN_HAIR, DESIGN_SKIN, OUTFIT_COLORS, SHOE_COLORS, parseDesign, parseOutfit } from "@/lib/avatar-design";
import { RY, faceZ, headGeometry, limbProfile, paint, skull, sweep } from "@/lib/avatar3d-shapes";
import { buildHair } from "@/lib/avatar3d-hair";

// Builds the 3D figure: a sculpted head with expressive eyes, hair modelled as one mass that grows from the scalp,
// smooth limbs and the outfits. Soft materials, no outlines: the look of a rendered collectible figure.
export const HEAD_Y = 2.55;

export const shade = (hex: string, amt: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)), THREE.SRGBColorSpace);
  return `#${c.getHexString()}`;
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function build(code: string) {
  const parts = parseDesign(code)!;
  const [, skin, hs, hc, eyes, mouth, extra] = parts;
  const [style, ci, shoeStyle, shoeCi] = parseOutfit(code);
  const S = DESIGN_SKIN[skin], H = DESIGN_HAIR[hc], C = OUTFIT_COLORS[ci], Cd = shade(C, -0.1), Cl = shade(C, 0.1);
  const g = new THREE.Group();

  // ---- materials
  const phys = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.6, metalness: 0, ...o });
  const cloth = (c: string) => phys(c, { roughness: 0.86, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(shade(c, 0.18)), side: THREE.DoubleSide });
  const skinM = phys(S, { roughness: 0.58, sheen: 0.35, sheenColor: new THREE.Color("#ff9f80"), sheenRoughness: 0.5, emissive: new THREE.Color(S), emissiveIntensity: 0.05 });
  const hairM = phys(H, { roughness: 0.46, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color(shade(H, 0.22)), vertexColors: true, side: THREE.DoubleSide });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = g) => {
    if (mat === hairM && !geo.attributes.color) paint(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  const pants = style === 3 || style === 7 || style === 9 ? "#3e5c8a" : style === 4 || style === 1 ? "#3b3f4a" : style === 5 || style === 6 ? S : style === 8 ? C : style === 10 || style === 13 ? "#3b3f4a" : style === 11 ? "#3e5c8a" : Cd;
  const shirt = style === 1 || style === 4 || style === 8 || style === 12 || style === 13 ? "#f3efe4" : style === 6 ? Cl : C;
  const armIsSkin = style === 3 || style === 5 || style === 6 || style === 8 || style === 9 || style === 11;
  const legM = pants === S ? skinM : cloth(pants);

  // ---- legs and shoes
  add(new THREE.SphereGeometry(1, 36, 24), cloth(pants === S ? shirt : pants), 0, 1.08, 0).scale.set(0.345, 0.17, 0.255);
  for (const sx of [-1, 1]) {
    add(sweep([V(sx * 0.17, 1.14, 0), V(sx * 0.2, 0.62, 0.012), V(sx * 0.2, 0.09, 0)], limbProfile(0.172, 0.128)), legM);
    if (pants !== S) add(new THREE.TorusGeometry(0.133, 0.024, 12, 36), cloth(shade(pants, -0.06)), sx * 0.2, 0.17, 0).rotation.x = Math.PI / 2;
    // shoes: style and colour are the wearer's pick; "Classic" in the first colour keeps the old look (white with a tee, brown otherwise)
    const sc = shoeStyle === 0 && shoeCi === 0 ? (style === 3 || style === 9 ? "#f1ece0" : "#5a4330") : SHOE_COLORS[shoeCi];
    const x = sx * 0.2;
    const body = (sy = 0.58, y = 0.1, mat?: THREE.Material, sxs = 1, sz = 1.5) => { const m = add(new THREE.SphereGeometry(0.22, 36, 24), mat ?? phys(sc, { roughness: 0.4, clearcoat: 0.3 }), x, y, 0.09); m.scale.set(sxs, sy, sz); return m; };
    const sole = (h = 0.2, col = "#f4efe4", y = 0.045) => { const m = add(new THREE.SphereGeometry(0.22, 32, 14), phys(col, { roughness: 0.6 }), x, y, 0.09); m.scale.set(1.04, h, 1.54); };
    if (shoeStyle === 1) { body(0.6); sole(0.34, "#f4efe4", 0.05); const cap = add(new THREE.SphereGeometry(0.12, 22, 16), phys("#f4efe4", { roughness: 0.5 }), x, 0.1, 0.27); cap.scale.set(1.1, 0.7, 0.9); add(new THREE.BoxGeometry(0.16, 0.012, 0.012), phys("#f4efe4"), x, 0.19, 0.12); }
    else if (shoeStyle === 2) { body(0.6); sole(0.34, "#f4efe4", 0.05); add(new THREE.CylinderGeometry(0.15, 0.16, 0.2, 32), phys(sc, { roughness: 0.4, clearcoat: 0.3 }), x, 0.24, 0); add(new THREE.TorusGeometry(0.152, 0.02, 10, 32), phys("#f4efe4"), x, 0.34, 0).rotation.x = Math.PI / 2; }
    else if (shoeStyle === 3) { body(0.55); sole(0.26, "#2b2118", 0.045); add(new THREE.CylinderGeometry(0.17, 0.18, 0.56, 32), phys(sc, { roughness: 0.5, clearcoat: 0.25 }), x, 0.38, -0.01); add(new THREE.TorusGeometry(0.17, 0.022, 10, 32), phys(shade(sc, -0.08)), x, 0.66, -0.01).rotation.x = Math.PI / 2; }
    else if (shoeStyle === 4) { body(0.46, 0.14, undefined, 0.88, 1.45); const sl = add(new THREE.CylinderGeometry(0.028, 0.02, 0.12, 14), phys(sc, { roughness: 0.3, clearcoat: 0.5 }), x, 0.06, -0.06); sl.rotation.x = 0.1; }
    else if (shoeStyle === 5) { sole(0.12, sc, 0.04); const ft = add(new THREE.SphereGeometry(0.2, 28, 18), skinM, x, 0.1, 0.1); ft.scale.set(0.85, 0.5, 1.4); for (const z of [0.0, 0.2]) { const st = add(new THREE.TorusGeometry(0.16, 0.018, 10, 28), phys(sc), x, 0.12, z); st.scale.set(1, 0.5, 1); } }
    else if (shoeStyle === 6) { body(0.55, 0.1, phys(sc, { roughness: 0.2, clearcoat: 0.8 })); sole(0.2, "#2b2118"); add(new THREE.BoxGeometry(0.1, 0.03, 0.03), phys("#d9b46a", { metalness: 0.7, roughness: 0.3 }), x, 0.2, 0.14); }
    else if (shoeStyle === 7) { body(0.7, 0.11, phys(sc, { roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(shade(sc, 0.2)) }), 1.08, 1.4); add(new THREE.TorusGeometry(0.14, 0.04, 10, 28), phys(shade(sc, 0.12), { roughness: 0.95 }), x, 0.22, 0.02).rotation.x = Math.PI / 2; }
    else { body(); sole(); }
  }

  // ---- torso: a smooth lathe profile gives shoulders, chest, waist and hips
  const outline = new THREE.SplineCurve([[0.345, 0], [0.38, 0.1], [0.35, 0.34], [0.36, 0.55], [0.405, 0.78], [0.425, 0.92], [0.37, 1.02], [0.23, 1.085], [0.16, 1.1]].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(48);
  const prof = (grow = 0) => outline.map((p) => new THREE.Vector2(p.x + grow * (p.y > 1.05 ? 0.3 : 1), p.y));
  const shell = (mat: THREE.Material, grow = 0, gap = 0) => {
    const m = add(new THREE.LatheGeometry(prof(grow), 64, gap, Math.PI * 2 - gap * 2), mat, 0, 1.0, 0);
    m.scale.set(1, 1, 0.76);
    return m;
  };
  shell(cloth(shirt));
  const front = 0.32;

  // ---- arms hang from shoulder pivots so they can be raised
  const sleeveCol = style === 1 ? "#f3efe4" : C;
  const armPath = (sx: number) => new THREE.CatmullRomCurve3([V(0, 0, 0), V(sx * 0.15, -0.12, 0), V(sx * 0.21, -0.42, 0), V(sx * 0.235, -0.72, 0.035)]);
  const arms = [-1, 1].map((sx) => {
    const piv = new THREE.Group();
    piv.position.set(sx * 0.37, 1.9, 0);
    g.add(piv);
    const path = armPath(sx);
    add(sweep(path.getPoints(12), limbProfile(0.128, 0.094)), armIsSkin ? skinM : cloth(sleeveCol), 0, 0, 0, piv);
    const hand = add(new THREE.SphereGeometry(1, 28, 20), skinM, sx * 0.243, -0.815, 0.045, piv);
    hand.scale.set(0.088, 0.118, 0.092);
    add(new THREE.CapsuleGeometry(0.033, 0.055, 6, 14), skinM, sx * 0.193, -0.79, 0.11, piv).rotation.set(-0.5, 0, sx * -0.45);
    return piv;
  });
  /** a ring around the arm, t of the way from shoulder to wrist */
  const cuff = (mat: THREE.Material, t = 0.93, r = 0.1, tube = 0.034) => arms.forEach((a, k) => {
    const path = armPath(k === 0 ? -1 : 1);
    const p = path.getPoint(t);
    add(new THREE.TorusGeometry(r, tube, 12, 32), mat, p.x, p.y, p.z, a).quaternion.setFromUnitVectors(V(0, 0, 1), path.getTangent(t));
  });
  /** a sleeve over the first part of the arm */
  const sleeve = (mat: THREE.Material, to: number, r0: number, r1: number) => arms.forEach((a, k) => {
    const path = armPath(k === 0 ? -1 : 1);
    const pts = Array.from({ length: 9 }, (_, i) => path.getPoint((i / 8) * to));
    add(sweep(pts, (s) => (s < 0.12 ? Math.sqrt(Math.max(0.01, 1 - ((0.12 - s) / 0.12) ** 2)) : 1) * (r0 + (r1 - r0) * s)), mat, 0, 0, 0, a);
  });

  // ---- outfits
  const wrap = (pts: [number, number][], phi: number, mat: THREE.Material) => {
    const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40, -phi, phi * 2);
    const m = add(geo, mat, 0, 1.0, 0);
    m.scale.set(1, 1, 0.76);
    return m;
  };
  /** a ring around the body at height y */
  const band = (r: number, tube: number, y: number, mat: THREE.Material, depth = 0.76, arc = Math.PI * 2) => {
    const m = add(new THREE.TorusGeometry(r, tube, 12, 64, arc), mat, 0, y, 0);
    m.rotation.set(Math.PI / 2, 0, arc < Math.PI * 2 ? Math.PI / 2 + (Math.PI * 2 - arc) / 2 : 0);
    m.scale.set(1, depth, 1);
    return m;
  };
  const neckline = (col: string, r = 0.185, tube = 0.03) => band(r, tube, 2.075, cloth(col), 0.9);
  // a flared skirt: a lathe from the waist down to the hem (world heights), with a hem trim
  const skirt = (pts: [number, number][], col: string, trim: string, hemY: number, hemR: number) => {
    const m = add(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(24), 64), cloth(col));
    m.scale.set(1, 1, 0.8);
    band(hemR, 0.026, hemY, cloth(trim), 0.8);
  };
  const shortSleeves = (col: string, trim: string) => {
    sleeve(cloth(col), 0.4, 0.148, 0.138);
    cuff(cloth(trim), 0.4, 0.132, 0.022);
  };
  /** the two front edges of an open top */
  const edges = (grow: number, gap: number, r: number, mat: THREE.Material, out = 1, zoff = 0) => {
    for (const sx of [-1, 1]) {
      const pts = prof(grow).filter((_, i) => i % 3 === 0).map((p) => V(p.x * Math.sin(sx * gap) * out, p.y + 1.0, p.x * Math.cos(gap) * 0.76 + zoff));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 10), mat);
    }
  };

  if (style === 0) {
    // kimono robe: closed wrap, crossed collar over a white under-collar, wide sash with a bow, flared sleeves
    shell(cloth(C), 0.035);
    for (const sx of [-1, 1]) {
      const under = add(new RoundedBoxGeometry(0.075, 0.62, 0.03, 3, 0.012), cloth("#f3efe4"), sx * 0.07, 1.74, front + 0.035);
      under.rotation.z = sx * 0.5;
      const lap = add(new RoundedBoxGeometry(0.1, 0.66, 0.035, 3, 0.015), cloth(sx > 0 ? Cl : Cd), sx * 0.12, 1.72, front + 0.058);
      lap.rotation.z = sx * 0.46;
    }
    add(new THREE.CylinderGeometry(0.392, 0.385, 0.22, 56, 1, true), cloth(shade(C, -0.16)), 0, 1.3, 0).scale.set(1, 1, 0.78);
    add(new RoundedBoxGeometry(0.2, 0.2, 0.06, 4, 0.025), cloth(shade(C, -0.22)), 0, 1.3, front + 0.06);
    for (const sx of [-1, 1]) {
      const tail = add(new RoundedBoxGeometry(0.1, 0.34, 0.035, 3, 0.015), cloth(shade(C, -0.22)), sx * 0.11, 1.12, -front - 0.05);
      tail.rotation.z = sx * 0.2;
      add(new THREE.SphereGeometry(0.1, 22, 16), cloth(shade(C, -0.22)), sx * 0.09, 1.34, -front - 0.04).scale.set(1.2, 0.7, 0.6);
    }
    sleeve(cloth(C), 0.82, 0.15, 0.2);
    cuff(cloth("#f3efe4"), 0.82, 0.19, 0.024);
  } else if (style === 1) {
    // apron over a white shirt: a bib and a skirt that wrap the body, a pocket, a neck strap and a waist tie
    const A = cloth(C), Ad = cloth(Cd);
    neckline("#d8d2c4");
    wrap([[0.368, 0.56], [0.41, 0.78], [0.43, 0.94], [0.41, 1.0]], 0.62, A);
    wrap([[0.36, 0.4], [0.392, 0.18], [0.42, -0.06], [0.43, -0.24]], 1.05, A);
    band(0.375, 0.03, 1.4, Ad, 0.78);
    add(new RoundedBoxGeometry(0.26, 0.17, 0.04, 4, 0.018), Ad, 0, 1.12, front + 0.09);
    for (const sx of [-1, 1]) {
      add(sweep([V(sx * 0.2, 1.94, 0.29), V(sx * 0.19, 2.07, 0.2), V(sx * 0.15, 2.12, 0.0)], () => 0.022), Ad);
      const tie = add(new RoundedBoxGeometry(0.09, 0.3, 0.03, 3, 0.012), Ad, sx * 0.1, 1.2, -front - 0.04);
      tie.rotation.z = sx * 0.3;
    }
    add(new THREE.SphereGeometry(0.07, 20, 14), Ad, 0, 1.4, -front - 0.03);
  } else if (style === 2) {
    // hoodie: hood, kangaroo pocket, drawstrings, ribbed cuffs and hem
    shell(cloth(C), 0.03);
    const hood = add(new THREE.TorusGeometry(0.26, 0.11, 20, 48), cloth(Cd), 0, 2.0, -0.045);
    hood.rotation.x = Math.PI / 2 - 0.42;
    add(new RoundedBoxGeometry(0.48, 0.25, 0.06, 5, 0.028), cloth(Cd), 0, 1.24, front + 0.02);
    for (const sx of [-1, 1]) {
      add(new THREE.CapsuleGeometry(0.014, 0.34, 4, 10), cloth("#f3efe4"), sx * 0.085, 1.76, front + 0.055);
      add(new THREE.SphereGeometry(0.026, 12, 10), phys("#d9d4c6", { metalness: 0.5 }), sx * 0.085, 1.56, front + 0.055);
    }
    band(0.385, 0.042, 1.03, cloth(shade(C, -0.07)));
    cuff(cloth(shade(C, -0.07)));
  } else if (style === 3) {
    // tee: crew neck and short sleeves (bare forearms)
    shell(cloth(C), 0.02);
    neckline(shade(C, -0.09));
    shortSleeves(C, shade(C, -0.07));
    // jeans: stitched seams
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 8), phys("#d9c28a"), sx * 0.353, 0.62, 0.012).rotation.z = sx * 0.022;
  } else if (style === 5) {
    // dress: fitted top, belt and a flared skirt to the knee, bare arms and legs
    shell(cloth(C), 0.02);
    neckline(Cd, 0.19);
    skirt([[0.37, 1.38], [0.44, 1.2], [0.52, 0.95], [0.6, 0.72], [0.64, 0.56]], C, Cl, 0.56, 0.64);
    band(0.382, 0.034, 1.37, cloth(Cd), 0.78);
  } else if (style === 6) {
    // skirt and top: a short-sleeved top over a pleated mini skirt
    shell(cloth(Cl), 0.02);
    neckline(shade(Cl, -0.09));
    shortSleeves(Cl, shade(Cl, -0.07));
    skirt([[0.4, 1.14], [0.47, 1.0], [0.55, 0.84], [0.6, 0.7]], C, Cd, 0.7, 0.6);
    band(0.4, 0.03, 1.14, cloth(Cd), 0.8);
  } else if (style === 7) {
    // chunky sweater: turtleneck, ribbed hem and cuffs
    shell(cloth(C), 0.045);
    add(new THREE.CylinderGeometry(0.19, 0.22, 0.18, 40, 1, true), cloth(Cl), 0, 2.1, 0);
    band(0.19, 0.036, 2.19, cloth(Cl), 1);
    band(0.385, 0.048, 1.03, cloth(Cd));
    cuff(cloth(Cd), 0.92, 0.105, 0.042);
  } else if (style === 8) {
    // overalls over a white tee: a bib, straps with buttons, a pocket and rolled cuffs
    neckline("#d8d2c4");
    shortSleeves("#f3efe4", "#d8d2c4");
    wrap([[0.352, 0], [0.388, 0.1], [0.358, 0.34], [0.374, 0.56]], Math.PI, cloth(C));
    wrap([[0.376, 0.56], [0.418, 0.78], [0.433, 0.94], [0.413, 1.0]], 0.5, cloth(C));
    add(new RoundedBoxGeometry(0.26, 0.17, 0.04, 4, 0.018), cloth(Cd), 0, 1.74, front + 0.07);
    for (const sx of [-1, 1]) {
      add(sweep([V(sx * 0.16, 1.9, 0.33), V(sx * 0.18, 2.08, 0.2), V(sx * 0.17, 2.12, -0.05), V(sx * 0.15, 1.9, -0.33)], () => 0.036, () => 0.018), cloth(C));
      add(new THREE.SphereGeometry(0.035, 14, 12), phys("#d9b46a", { metalness: 0.6, roughness: 0.3 }), sx * 0.16, 1.9, front + 0.05);
      add(new THREE.TorusGeometry(0.14, 0.03, 10, 32), cloth(shade(C, -0.07)), sx * 0.2, 0.22, 0).rotation.x = Math.PI / 2;
    }
  } else if (style === 9) {
    // tank top: scooped neckline, bare arms
    shell(cloth(C), 0.02);
    neckline(shade(C, -0.09), 0.2);
    band(0.385, 0.03, 1.02, cloth(shade(C, -0.07)));
  } else if (style === 10) {
    // button-up shirt: collar, button placket, chest pocket and buttoned cuffs
    shell(cloth(C), 0.02);
    add(new RoundedBoxGeometry(0.05, 0.86, 0.03, 3, 0.012), cloth(Cd), 0, 1.58, front + 0.022);
    for (const y of [1.95, 1.75, 1.55, 1.35, 1.15]) add(new THREE.SphereGeometry(0.02, 10, 8), phys("#f3efe4"), 0, y, front + 0.043);
    for (const sx of [-1, 1]) { const col = add(new RoundedBoxGeometry(0.15, 0.07, 0.035, 3, 0.015), cloth(Cl), sx * 0.09, 2.07, front - 0.04); col.rotation.z = sx * -0.5; }
    add(new RoundedBoxGeometry(0.13, 0.14, 0.03, 3, 0.012), cloth(Cd), -0.17, 1.78, front + 0.015);
    cuff(cloth(Cd), 0.93, 0.1, 0.03);
  } else if (style === 11) {
    // polo: ribbed collar with a short placket and short sleeves
    shell(cloth(C), 0.02);
    neckline(Cl, 0.19, 0.038);
    for (const sx of [-1, 1]) { const fl = add(new RoundedBoxGeometry(0.13, 0.07, 0.035, 3, 0.015), cloth(Cl), sx * 0.09, 2.05, front - 0.04); fl.rotation.z = sx * -0.45; }
    add(new RoundedBoxGeometry(0.05, 0.28, 0.025, 3, 0.01), cloth(Cd), 0, 1.9, front + 0.022);
    for (const y of [1.97, 1.87]) add(new THREE.SphereGeometry(0.02, 10, 8), phys("#f3efe4"), 0, y, front + 0.04);
    shortSleeves(C, shade(C, -0.07));
  } else if (style === 13) {
    // cardigan: open knit front over a white tee, button edge, ribbed hem and cuffs
    const gap = 0.3;
    const K = cloth(C), Kd = cloth(Cd);
    shell(K, 0.05, gap);
    edges(0.05, gap, 0.032, Kd);
    neckline("#d8d2c4");
    band(0.385, 0.045, 1.03, Kd, 0.76, Math.PI * 2 - gap * 2);
    cuff(Kd, 0.92, 0.105, 0.04);
  } else {
    // jacket: open front over a tee, stand-up collar, folded lapels, zip piping, pockets with flaps, ribbed hem and cuffs
    const gap = 0.36;
    const J = cloth(C), Jd = cloth(Cd);
    shell(J, 0.05, gap);
    edges(0.05, gap, 0.022, Jd);
    edges(0.05, gap, 0.008, phys("#cfcfcf", { metalness: 0.85, roughness: 0.3 }), 0.94, 0.014);
    const collar = add(new THREE.CylinderGeometry(0.22, 0.255, 0.14, 44, 1, true, 0.42, Math.PI * 2 - 0.84), J, 0, 2.08, 0);
    collar.scale.set(1, 1, 0.9);
    for (const sx of [-1, 1]) {
      const lapel = add(new RoundedBoxGeometry(0.13, 0.42, 0.045, 4, 0.02), Jd, sx * 0.17, 1.83, front + 0.04);
      lapel.rotation.z = sx * 0.42;
      lapel.rotation.y = sx * -0.35;
    }
    neckline("#d8d2c4");
    for (const sx of [-1, 1]) {
      add(new RoundedBoxGeometry(0.2, 0.19, 0.045, 4, 0.02), Jd, sx * 0.235, 1.27, front + 0.012).rotation.y = sx * 0.4;
      add(new RoundedBoxGeometry(0.22, 0.055, 0.055, 4, 0.022), J, sx * 0.235, 1.375, front + 0.022).rotation.y = sx * 0.4;
    }
    band(0.385, 0.04, 1.03, Jd, 0.76, Math.PI * 2 - gap * 2);
    cuff(Jd, 0.93, 0.102, 0.038);
  }

  if (style === 12) {
    const tie = phys("#b5472f", { roughness: 0.55, sheen: 0.5 });
    add(new THREE.SphereGeometry(0.05, 18, 14), tie, 0, 2.0, 0.29).scale.set(1.2, 0.9, 0.8);
    add(new RoundedBoxGeometry(0.085, 0.5, 0.025, 3, 0.01), tie, 0, 1.72, 0.335).rotation.x = -0.04;
  }
  if (style === 14) {
    for (const sx of [-1, 1]) add(new RoundedBoxGeometry(0.02, 0.9, 0.09, 3, 0.008), phys("#f3efe4"), sx * 0.355, 0.62, 0).rotation.z = sx * 0.022;
  }

  // ---- neck and head (everything on the head is placed from its centre)
  add(new THREE.CylinderGeometry(0.135, 0.16, 0.28, 28), skinM, 0, 2.08);
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  head.scale.setScalar(0.95);
  g.add(head);
  add(headGeometry(), skinM, 0, 0, 0, head);
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(1, 24, 18), skinM, sx * 0.545, -0.04, -0.01, head).scale.set(0.06, 0.115, 0.085);
    add(new THREE.SphereGeometry(1, 18, 14), phys(shade(S, -0.07)), sx * 0.592, -0.045, 0.005, head).scale.set(0.018, 0.058, 0.042);
  }

  // ---- face
  const onFace = (x: number, y: number, off = 0) => {
    const p = V(x, y, faceZ(x, y));
    const n = V(p.x / 0.3025, p.y / (RY * RY), p.z / 0.3025).normalize();
    const group = new THREE.Group();
    group.position.copy(p).addScaledVector(n, off);
    group.quaternion.setFromUnitVectors(V(0, 0, 1), n);
    head.add(group);
    return group;
  };
  /** a brush stroke that follows the face */
  const stroke = (pts: [number, number][], r: number, mat: THREE.Material, off = 0.006) =>
    add(sweep(pts.map(([x, y]) => V(x, y, faceZ(x, y) + off)), (s) => r * (0.35 + 0.65 * Math.sin(Math.PI * (0.08 + 0.84 * s))), undefined, 0, 28, 12), mat, 0, 0, 0, head);
  const ink = phys("#2a1c14", { roughness: 0.35 });
  const white = phys("#ffffff", { roughness: 0.18, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.12, side: THREE.DoubleSide });
  const iris = phys(skin > 3 || hc === 0 || hc === 11 ? "#4a2a14" : hc === 3 || hc === 8 || hc === 9 ? "#2f6f9a" : hc === 6 || hc === 4 ? "#3f7a45" : "#6a4020", { roughness: 0.08, clearcoat: 1 });
  const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const lidM = phys(shade(S, -0.03), { roughness: 0.6 });
  const browM = phys(shade(H, hc === 3 || hc === 8 ? -0.2 : -0.04), { roughness: 0.7 });
  const ex = 0.2, ey = 0.0;
  const dot = (parent: THREE.Object3D, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => add(new THREE.SphereGeometry(1, 32, 24), mat, x, y, z, parent).scale.set(sx, sy, sz);
  const openEye = (side: number, k = 1, lashes = false) => {
    const e = onFace(side * ex, ey);
    dot(e, white, 0.09 * k, 0.108 * k, 0.04, 0, 0, -0.008);
    dot(e, iris, 0.062 * k, 0.074 * k, 0.022, -side * 0.006, -0.006, 0.022);
    dot(e, ink, 0.033 * k, 0.041 * k, 0.012, -side * 0.006, -0.006, 0.036);
    dot(e, shine, 0.019 * k, 0.021 * k, 0.006, 0.018 * k, 0.026 * k, 0.048);
    dot(e, shine, 0.009 * k, 0.009 * k, 0.004, -0.024 * k, -0.034 * k, 0.046);
    // upper lid line
    const lid = (s: number) => V(Math.cos(s) * 0.095 * k, Math.sin(s) * 0.11 * k, 0.026 - 0.012 * Math.sin(s));
    add(sweep(Array.from({ length: 9 }, (_, i) => lid(Math.PI * (0.1 + 0.8 * (i / 8)))), (s) => 0.006 + 0.012 * Math.sin(Math.PI * s), undefined, 0, 24, 10), ink, 0, 0, 0, e);
    if (lashes) for (const a of [0.12, 0.23, 0.35]) {
      const th = side > 0 ? Math.PI * a : Math.PI * (1 - a);
      const p = lid(th);
      add(new THREE.CapsuleGeometry(0.008, 0.045, 4, 8), ink, p.x + Math.cos(th) * 0.028, p.y + Math.sin(th) * 0.028, p.z, e).rotation.z = th - Math.PI / 2;
    }
  };
  const happyEye = (side: number) => stroke([[side * ex - 0.08, ey - 0.025], [side * ex - 0.04, ey + 0.03], [side * ex, ey + 0.048], [side * ex + 0.04, ey + 0.03], [side * ex + 0.08, ey - 0.025]], 0.024, ink, 0.008);
  /** frames sit in front of the eyes, with arms back to the ears */
  const frames = (mat: THREE.Material) => {
    stroke([[-0.07, ey + 0.02], [0, ey + 0.04], [0.07, ey + 0.02]], 0.014, mat, 0.075);
    for (const side of [-1, 1]) {
      const x = side * (ex + 0.12);
      add(sweep([V(x, ey + 0.03, faceZ(x, ey) + 0.07), V(side * 0.52, ey + 0.04, 0.3), V(side * 0.575, ey + 0.01, 0.02)], () => 0.012), mat, 0, 0, 0, head);
    }
  };
  const rect = (p: THREE.Path, w: number, h: number, r: number) => {
    p.moveTo(-w + r, -h); p.lineTo(w - r, -h); p.quadraticCurveTo(w, -h, w, -h + r); p.lineTo(w, h - r); p.quadraticCurveTo(w, h, w - r, h);
    p.lineTo(-w + r, h); p.quadraticCurveTo(-w, h, -w, h - r); p.lineTo(-w, -h + r); p.quadraticCurveTo(-w, -h, -w + r, -h);
  };
  for (const side of [-1, 1]) {
    if (eyes === 0) openEye(side);
    else if (eyes === 1) happyEye(side);
    else if (eyes === 2) openEye(side, 1.18);
    else if (eyes === 3) {
      openEye(side, 0.95);
      const e = onFace(side * ex, ey);
      add(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), lidM, 0, 0.004, -0.004, e).scale.set(0.095, 0.113, 0.062);
      add(new THREE.CapsuleGeometry(0.011, 0.17, 4, 10), ink, 0, 0.004, 0.058, e).rotation.z = Math.PI / 2;
    }
    else if (eyes === 6) openEye(side, 1, true);
    else if (eyes === 7) { if (side > 0) happyEye(side); else openEye(side); }
    else if (eyes === 4 || eyes === 8 || eyes === 11) openEye(side, 0.82);
    if (eyes === 4) add(new THREE.TorusGeometry(0.128, 0.015, 12, 48), ink, 0, 0, 0.075, onFace(side * ex, ey));
    if (eyes === 8) {
      const rim = phys("#8a2a4a", { roughness: 0.3, clearcoat: 0.6 });
      const e = onFace(side * ex, ey);
      add(new THREE.TorusGeometry(0.128, 0.019, 12, 48), rim, 0, 0, 0.075, e).scale.set(1.04, 0.9, 1);
      add(new THREE.CapsuleGeometry(0.017, 0.09, 4, 10), rim, side * 0.13, 0.08, 0.072, e).rotation.z = side * -1.1;
    }
    if (eyes === 11) {
      const o = new THREE.Shape(), hole = new THREE.Path();
      rect(o, 0.13, 0.1, 0.04);
      rect(hole, 0.105, 0.075, 0.024);
      o.holes.push(hole);
      add(new THREE.ExtrudeGeometry(o, { depth: 0.02, bevelEnabled: false, curveSegments: 10 }), ink, 0, 0, 0.065, onFace(side * ex, ey));
    }
    if (eyes === 5) {
      const e = onFace(side * ex, ey, 0.045);
      dot(e, phys("#1d1d24", { roughness: 0.06, clearcoat: 1 }), 0.138, 0.095, 0.03, 0, 0, 0);
      dot(e, shine, 0.035, 0.009, 0.004, 0.03, 0.035, 0.03);
    }
    if (eyes === 9) {
      const e = onFace(side * ex, ey - 0.01, 0.045);
      dot(e, phys("#2e3a44", { roughness: 0.05, clearcoat: 1, metalness: 0.4 }), 0.13, 0.115, 0.028, 0, 0, 0);
      add(new THREE.TorusGeometry(0.128, 0.012, 10, 48), phys("#c9a23a", { metalness: 0.85, roughness: 0.25 }), 0, 0, 0.008, e).scale.set(1.02, 0.9, 1);
      dot(e, shine, 0.03, 0.01, 0.004, 0.028, 0.045, 0.028);
    }
    if (eyes === 10) {
      const sh = new THREE.Shape();
      sh.moveTo(0, -0.11); sh.bezierCurveTo(-0.2, 0.02, -0.12, 0.15, 0, 0.07); sh.bezierCurveTo(0.12, 0.15, 0.2, 0.02, 0, -0.11);
      add(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 24 }), phys("#d6246a", { roughness: 0.12, clearcoat: 1 }), 0, 0.005, 0.04, onFace(side * ex, ey));
    }
    if (eyes !== 5 && eyes !== 9 && eyes !== 10) {
      const y = ey + (eyes === 2 ? 0.185 : 0.17);
      stroke([[side * 0.11, y - 0.004], [side * 0.19, y + 0.022], [side * 0.285, y]], 0.022, browM, 0.008);
    }
  }
  if (eyes === 4 || eyes === 11) frames(ink);
  if (eyes === 5) frames(phys("#1d1d22"));
  if (eyes === 8) frames(phys("#8a2a4a"));
  if (eyes === 9) frames(phys("#c9a23a", { metalness: 0.85, roughness: 0.25 }));
  if (eyes === 10) frames(phys("#8a1040"));

  // nose and a little warmth on the cheeks
  add(new THREE.SphereGeometry(1, 28, 20), skinM, 0, -0.1, faceZ(0, -0.1) + 0.004, head).scale.set(0.052, 0.045, 0.045);
  const cheek = (alpha: number) => {
    for (const side of [-1, 1]) for (const [r, k] of [[0.095, 0.4], [0.07, 0.35], [0.045, 0.3]] as const) {
      const m = new THREE.MeshBasicMaterial({ color: "#f0607a", transparent: true, opacity: alpha * k, depthWrite: false });
      add(new THREE.CircleGeometry(r, 32), m, 0, 0, 0, onFace(side * 0.31, -0.13, 0.008)).scale.set(1, 0.7, 1);
    }
  };
  cheek(extra === 4 ? 0.75 : 0.22);

  // ---- mouth (kept in a list so a big celebration smile can replace it for a moment)
  const lipM = phys("#8a3a30", { roughness: 0.4 });
  const inside = phys("#6a2020", { roughness: 0.6, side: THREE.DoubleSide });
  const my = -0.245;
  const before = head.children.length;
  const smile = (w = 0.115, d = 0.052, r = 0.019) => stroke([[-w, my + 0.03], [-w / 2, my + 0.03 - d * 0.75], [0, my + 0.03 - d], [w / 2, my + 0.03 - d * 0.75], [w, my + 0.03]], r, lipM);
  const openSmile = (w: number) => {
    const e = onFace(0, my + 0.045, 0.012);
    const d = new THREE.Shape();
    d.moveTo(-w, 0); d.quadraticCurveTo(0, 0.025, w, 0); d.bezierCurveTo(w * 0.8, -w * 1.2, -w * 0.8, -w * 1.2, -w, 0);
    add(new THREE.ShapeGeometry(d, 24), inside, 0, 0, 0.004, e);
    const t = new THREE.Shape();
    t.moveTo(-w * 0.86, -0.004); t.quadraticCurveTo(0, 0.02, w * 0.86, -0.004); t.quadraticCurveTo(w * 0.7, -0.045, 0, -0.045); t.quadraticCurveTo(-w * 0.7, -0.045, -w * 0.86, -0.004);
    add(new THREE.ShapeGeometry(t, 24), white, 0, 0, 0.008, e);
    dot(e, phys("#e0707a", { roughness: 0.4 }), w * 0.45, w * 0.2, 0.008, 0, -w * 0.68, 0.006);
    return e;
  };
  if (mouth === 0) smile();
  else if (mouth === 1) openSmile(0.13);
  else if (mouth === 2) stroke([[-0.085, my], [0, my - 0.004], [0.085, my]], 0.017, lipM);
  else if (mouth === 3) { const m = onFace(0, my, 0.002); dot(m, inside, 0.058, 0.072, 0.022, 0, 0, 0); add(new THREE.TorusGeometry(0.062, 0.012, 10, 36), lipM, 0, 0, 0.012, m).scale.set(0.95, 1.18, 1); }
  else if (mouth === 4) smile(0.062, 0.028, 0.016);
  else if (mouth === 5) stroke([[-0.09, my - 0.015], [0.0, my - 0.022], [0.07, my - 0.002], [0.11, my + 0.035]], 0.018, lipM);
  else if (mouth === 6 || mouth === 7) {
    const lip = phys("#d0405a", { roughness: 0.22, clearcoat: 0.8 });
    const w = mouth === 6 ? 0.105 : 0.06, m = onFace(0, my, 0.004);
    for (const sx of [-1, 1]) dot(m, lip, w * 0.58, 0.027, 0.022, sx * w * 0.36, 0.017, 0);
    dot(m, lip, w * 0.85, mouth === 6 ? 0.036 : 0.04, 0.026, 0, -0.022, 0);
    if (mouth === 6) stroke([[-w, my], [0, my - 0.004], [w, my]], 0.008, phys("#8a1c34"), 0.03);
  }
  else { smile(); dot(onFace(0, my - 0.055, 0.008), phys("#f08a9a", { roughness: 0.35 }), 0.05, 0.062, 0.022, 0, 0, 0); }
  const mouths = head.children.slice(before);
  const grin = openSmile(0.165);
  grin.visible = false;

  // ---- hair and hats
  buildHair(hs, { head, hair: hairM, phys, color: H, dark: shade(H, -0.08) });

  // ---- extras
  const hairy = (rough = 0.65) => phys(H, { roughness: rough, sheen: 0.5, sheenColor: new THREE.Color(shade(H, 0.2)) });
  /** hair on the jaw: a patch of the skull from the given height down to the chin */
  const jaw = (mat: THREE.Material, off: number) => {
    const C = 64, R = 20, pos: number[] = [], idx: number[] = [];
    for (let c = 0; c <= C; c++) {
      const th = -1.7 + (c / C) * 3.4;
      const k = Math.min(1, Math.max(0, (Math.abs(th) - 0.55) / 0.85));
      const top = Math.acos((-0.335 + 0.37 * k * k) / RY);
      for (let r = 0; r <= R; r++) {
        const v = r / R;
        const p = skull(th, top + (Math.PI * 0.985 - top) * v, 0.003 + off * Math.min(1, v * 4) * Math.min(1, Math.min(c, C - c) / 5));
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) {
      const a = c * (R + 1) + r, b = a + R + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    add(geo, mat, 0, 0, 0, head);
  };
  const moustache = (w: number, r: number) => {
    for (const sx of [-1, 1]) stroke([[sx * 0.005, -0.162], [sx * w * 0.55, -0.168], [sx * w, -0.2]], r, hairy(), 0.022);
  };
  if (extra === 2) {
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 14), phys("#8a6a3a"), 0.245, -0.71, 0.15, arms[1]);
    add(new THREE.SphereGeometry(0.11, 24, 18), phys("#c9a86a", { roughness: 0.7 }), 0.245, -0.92, 0.15, arms[1]).scale.set(1, 1.2, 1);
  } else if (extra === 3) {
    const l = add(new THREE.SphereGeometry(0.16, 28, 18), phys("#4a9a4a"), 0.54, 0.47, 0.18, head);
    l.scale.set(1, 0.3, 0.55);
    l.rotation.z = -0.6;
  } else if (extra === 5) {
    for (const [x, y, z] of [[-0.8, 0.5, 0.1], [0.82, 0.74, 0.1]]) add(new THREE.OctahedronGeometry(0.07), new THREE.MeshBasicMaterial({ color: "#e6b93a" }), x, y, z, head);
  } else if (extra === 6) {
    const gold = phys("#e6b93a", { metalness: 0.85, roughness: 0.22 });
    for (const sx of [-1, 1]) { add(new THREE.TorusGeometry(0.058, 0.014, 10, 28), gold, sx * 0.6, -0.2, 0.03, head); add(new THREE.SphereGeometry(0.028, 14, 12), gold, sx * 0.595, -0.135, 0.03, head); }
  } else if (extra === 7 || extra === 8) {
    const on = new THREE.Group();
    on.position.set(0.38, 0.52, 0.42);
    on.rotation.set(-0.5, 0.7, 0);
    head.add(on);
    if (extra === 7) {
      const petal = phys("#f08aa8", { roughness: 0.5 });
      for (let a = 0; a < 5; a++) add(new THREE.SphereGeometry(0.078, 20, 14), petal, Math.sin((a * 2 * Math.PI) / 5) * 0.1, Math.cos((a * 2 * Math.PI) / 5) * 0.1, 0, on).scale.set(1, 1, 0.45);
      add(new THREE.SphereGeometry(0.06, 20, 14), phys("#f2c94c"), 0, 0, 0.012, on);
    } else {
      const bm = phys("#e06a8a", { roughness: 0.45, sheen: 0.6 });
      for (const sx of [-1, 1]) { const w = add(new THREE.SphereGeometry(0.11, 22, 16), bm, sx * 0.12, 0, 0, on); w.scale.set(1.2, 0.9, 0.42); w.rotation.z = sx * 0.25; }
      add(new THREE.SphereGeometry(0.058, 18, 14), phys("#c0405f"), 0, 0, 0.012, on);
    }
  } else if (extra === 9) {
    const dark = phys("#3a3a42", { roughness: 0.4, clearcoat: 0.4 });
    add(new THREE.TorusGeometry(0.69, 0.038, 12, 64, Math.PI), dark, 0, -0.02, -0.02, head).scale.set(0.96, 1.09, 1);
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.155, 0.155, 0.12, 36), dark, sx * 0.665, -0.04, 0, head).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.13, 32), phys("#8fbf7a", { roughness: 0.4 }), sx * 0.668, -0.04, 0, head).rotation.z = Math.PI / 2;
    }
  } else if (extra === 10) {
    const fm = new THREE.MeshBasicMaterial({ color: "#a0623a" });
    for (const sx of [-1, 1]) for (const [dx, dy] of [[0.22, -0.11], [0.28, -0.14], [0.34, -0.1], [0.25, -0.17], [0.31, -0.18]]) add(new THREE.SphereGeometry(0.011, 8, 6), fm, sx * dx, dy, faceZ(sx * dx, dy) + 0.006, head);
  } else if (extra === 11) {
    for (const sx of [-1, 1]) {
      const ear = add(new THREE.ConeGeometry(0.16, 0.3, 24), hairM, sx * 0.38, 0.66, 0.04, head);
      ear.rotation.z = sx * -0.4;
      ear.scale.z = 0.55;
      const inner = add(new THREE.ConeGeometry(0.095, 0.2, 24), phys("#f2a0b8"), sx * 0.385, 0.65, 0.105, head);
      inner.rotation.z = sx * -0.4;
      inner.scale.z = 0.3;
    }
  } else if (extra === 12) {
    jaw(phys(H, { roughness: 0.8, transparent: true, opacity: 0.3, depthWrite: false }), 0.004);
  } else if (extra === 13) {
    jaw(hairy(), 0.055);
    moustache(0.14, 0.036);
  } else if (extra === 14) {
    moustache(0.15, 0.04);
  } else if (extra === 15) {
    add(new THREE.SphereGeometry(0.075, 24, 18), hairy(), 0, -0.42, faceZ(0, -0.42) + 0.012, head).scale.set(1, 1.35, 0.6);
    moustache(0.12, 0.028);
  }
  return { g, arms, mouths, grin };
}

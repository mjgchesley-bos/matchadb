import * as THREE from "three";
import { DESIGN_BG, parseDesign } from "@/lib/avatar-design";
import { HEAD_Y, build } from "@/lib/avatar3d-build";
import { castShadows, disposeObject, makeRenderer, makeStudio } from "@/lib/avatar3d-scene";

// Head-and-shoulders pictures for the small round avatars, taken of the same 3D figure so they always match it.
// One hidden renderer takes them in turn; each picture is kept for the rest of the visit.
const SIZE = 192;
const done = new Map<string, string>();
let rig: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; dispose: () => void } | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function take(code: string): string {
  if (!rig) {
    const renderer = makeRenderer();
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    const studio = makeStudio(renderer);
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
    camera.position.set(0, HEAD_Y + 0.08, 4.1);
    camera.lookAt(0, HEAD_Y - 0.03, 0);
    rig = { renderer, scene: studio.scene, camera, dispose: () => { studio.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
  }
  const { g } = build(code);
  castShadows(g);
  g.rotation.y = -0.16;
  rig.scene.add(g);
  rig.scene.background = new THREE.Color(DESIGN_BG[parseDesign(code)![0]]);
  rig.renderer.render(rig.scene, rig.camera);
  const url = rig.renderer.domElement.toDataURL("image/png");
  rig.scene.remove(g);
  disposeObject(g);
  // give the graphics memory back once no more pictures are wanted
  clearTimeout(idle);
  idle = setTimeout(() => { rig?.dispose(); rig = null; }, 4000);
  return url;
}

export function portrait(code: string): Promise<string> {
  const have = done.get(code);
  if (have) return Promise.resolve(have);
  const next = queue.then(
    () => new Promise<string>((resolve, reject) => {
      // a pause between pictures keeps scrolling and typing smooth
      setTimeout(() => {
        try {
          const url = done.get(code) ?? take(code);
          done.set(code, url);
          resolve(url);
        } catch (e) {
          reject(e);
        }
      }, 0);
    }),
  );
  queue = next.catch(() => {});
  return next;
}

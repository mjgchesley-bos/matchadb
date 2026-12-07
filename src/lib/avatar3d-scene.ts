import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// The studio every avatar is photographed in: soft room light, a warm key light that casts soft shadows (so hair shades the
// face) and two rim lights that separate the figure from the background.
export function makeRenderer(): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  r.toneMapping = THREE.NeutralToneMapping; // keeps the picked colours true
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

export function makeStudio(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pm.fromScene(room, 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight("#fff6ec", "#a79c8c", 0.55));
  const key = new THREE.DirectionalLight("#fff1de", 1.9);
  key.position.set(-2.2, 5.4, 4.6);
  key.target.position.set(0, 1.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -2.2;
  key.shadow.camera.right = key.shadow.camera.top = 2.2;
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight("#cfe8c2", 1.5);
  rim.position.set(3.5, 3.2, -3);
  const rim2 = new THREE.DirectionalLight("#ffe2c4", 0.7);
  rim2.position.set(-3.5, 2.5, -2.5);
  scene.add(rim, rim2);
  return { scene, dispose: () => { env.dispose(); pm.dispose(); room.dispose(); key.shadow.dispose(); } };
}

export function castShadows(figure: THREE.Object3D) {
  figure.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const see = (o.material as THREE.Material).transparent;
      o.castShadow = !see;
      o.receiveShadow = !see;
    }
  });
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}

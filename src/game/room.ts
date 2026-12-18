import * as THREE from "three";
import { isCompactView, isIOS } from "./device";
import type { GameTextures } from "./textures";

export const STUDIO = {
  x0: -2.8,
  x1: 2.8,
  z0: 0,
  z1: 8.4,
  h: 2.95,
  doorX0: 1.05,
  doorX1: 1.95,
  doorH: 2.18,
  winZ0: 1.15,
  winZ1: 2.85,
  winY0: 0.9,
  winY1: 2.26,
};

export interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

function quiet(obj: THREE.Object3D) {
  obj.traverse((child) => {
    child.raycast = () => {};
  });
}

function addBox(
  parent: THREE.Object3D,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  receive = true,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function envScene() {
  const env = new THREE.Scene();
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xf3f0e8, side: THREE.BackSide, roughness: 1 }),
  );
  shell.scale.set(16, 8, 20);
  shell.position.y = 2.2;
  env.add(shell);
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xfff7ea }),
  );
  glow.position.set(-7.6, 2.3, -1.2);
  glow.rotation.y = Math.PI / 2;
  env.add(glow);
  const trees = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 1.6),
    new THREE.MeshBasicMaterial({ color: 0xc5d0a4 }),
  );
  trees.position.set(-7.7, 0.7, -1.2);
  trees.rotation.y = Math.PI / 2;
  env.add(trees);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 18),
    new THREE.MeshStandardMaterial({ color: 0xd5d2cc, roughness: 0.4, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  env.add(floor);
  return env;
}

export function createRoom(scene: THREE.Scene, renderer: THREE.WebGLRenderer, tex: GameTextures) {
  const root = new THREE.Group();
  scene.add(root);

  if (!isIOS()) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(envScene(), 0.045).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.42;
      pmrem.dispose();
      if (renderer.getContext().isContextLost()) {
        scene.environment = null;
        console.warn("environment map dropped");
      }
    } catch (err) {
      console.warn("environment map skipped", err);
      scene.environment = null;
    }
  }

  const wallMap = tex.plaster.map.clone();
  const wallNor = tex.plaster.normal.clone();
  const wallRough = tex.plaster.rough.clone();
  for (const map of [wallMap, wallNor, wallRough]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2.2, 2.2);
    map.needsUpdate = true;
  }
  const plaster = new THREE.MeshPhysicalMaterial({
    map: wallMap,
    normalMap: wallNor,
    roughnessMap: wallRough,
    roughness: 1,
    metalness: 0,
  });
  plaster.normalScale.set(0.35, 0.35);
  plaster.envMapIntensity = 0.2;

  const floorMap = tex.floor.map.clone();
  const floorNor = tex.floor.normal.clone();
  const floorRough = tex.floor.rough.clone();
  for (const map of [floorMap, floorNor, floorRough]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3.2, 4.6);
    map.needsUpdate = true;
  }
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: floorMap,
    normalMap: floorNor,
    roughnessMap: floorRough,
    roughness: 1,
    metalness: 0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.42,
  });
  floorMat.normalScale.set(0.12, 0.12);
  floorMat.envMapIntensity = 0.62;

  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.97, metalness: 0 });
  const trim = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f5, roughness: 0.46, metalness: 0.02 });
  trim.envMapIntensity = 0.25;
  const doorMat = new THREE.MeshPhysicalMaterial({ color: 0xfbfbfa, roughness: 0.62, metalness: 0 });
  doorMat.envMapIntensity = 0.18;
  const gasket = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.72, metalness: 0.05 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc5c8cc, roughness: 0.28, metalness: 0.86 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe7f2f4,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  glassMat.envMapIntensity = 0.55;

  const { x0, x1, z0, z1, h } = STUDIO;
  const width = x1 - x0;
  const depth = z1 - z0;
  const t = 0.14;
  const doorW = STUDIO.doorX1 - STUDIO.doorX0;
  const doorLeaf = doorW - 0.012;
  const hallX0 = STUDIO.doorX0 - 0.42;
  const hallX1 = STUDIO.doorX1 + 0.42;
  const hallZ1 = z1 + 2.7;

  addBox(root, width, t, depth, (x0 + x1) / 2, -t / 2, (z0 + z1) / 2, floorMat);
  addBox(root, width, t, depth, (x0 + x1) / 2, h + t / 2, (z0 + z1) / 2, ceilingMat, false);

  const winH = STUDIO.winY1 - STUDIO.winY0;
  addBox(root, t, STUDIO.winY0, depth, x0 - t / 2, STUDIO.winY0 / 2, (z0 + z1) / 2, plaster);
  addBox(root, t, h - STUDIO.winY1, depth, x0 - t / 2, (h + STUDIO.winY1) / 2, (z0 + z1) / 2, plaster);
  addBox(root, t, winH, STUDIO.winZ0 - z0, x0 - t / 2, (STUDIO.winY0 + STUDIO.winY1) / 2, (z0 + STUDIO.winZ0) / 2, plaster);
  addBox(root, t, winH, z1 - STUDIO.winZ1, x0 - t / 2, (STUDIO.winY0 + STUDIO.winY1) / 2, (STUDIO.winZ1 + z1) / 2, plaster);

  addBox(root, t, h, depth, x1 + t / 2, h / 2, (z0 + z1) / 2, plaster);
  addBox(root, width, h, t, (x0 + x1) / 2, h / 2, z0 - t / 2, plaster);
  addBox(root, STUDIO.doorX0 - x0, h, t, (x0 + STUDIO.doorX0) / 2, h / 2, z1 + t / 2, plaster);
  addBox(root, x1 - STUDIO.doorX1, h, t, (STUDIO.doorX1 + x1) / 2, h / 2, z1 + t / 2, plaster);
  addBox(root, doorW, h - STUDIO.doorH, t, (STUDIO.doorX0 + STUDIO.doorX1) / 2, (h + STUDIO.doorH) / 2, z1 + t / 2, plaster);

  const boardH = 0.075;
  const boardT = 0.018;
  const boardMat = trim;
  addBox(root, boardT, boardH, depth, x0 + boardT / 2, boardH / 2, (z0 + z1) / 2, boardMat);
  addBox(root, boardT, boardH, depth, x1 - boardT / 2, boardH / 2, (z0 + z1) / 2, boardMat);
  addBox(root, width, boardH, boardT, (x0 + x1) / 2, boardH / 2, z0 + boardT / 2, boardMat);
  addBox(root, STUDIO.doorX0 - x0, boardH, boardT, (x0 + STUDIO.doorX0) / 2, boardH / 2, z1 - boardT / 2, boardMat);
  addBox(root, x1 - STUDIO.doorX1, boardH, boardT, (x1 + STUDIO.doorX1) / 2, boardH / 2, z1 - boardT / 2, boardMat);

  const decor = new THREE.Group();
  root.add(decor);
  const seamMat = new THREE.MeshBasicMaterial({
    color: 0x8a847c,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const seam = (len: number, x: number, y: number, z: number, rotY: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.07), seamMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    decor.add(mesh);
  };
  seam(depth, x0 + 0.012, 0.1, (z0 + z1) / 2, Math.PI / 2);
  seam(depth, x1 - 0.012, 0.1, (z0 + z1) / 2, -Math.PI / 2);
  seam(width, (x0 + x1) / 2, 0.1, z0 + 0.012, 0);
  seam(width, (x0 + x1) / 2, h - 0.02, z0 + 0.012, 0);
  seam(depth, x0 + 0.012, h - 0.02, (z0 + z1) / 2, Math.PI / 2);

  const view = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 4.8),
    new THREE.MeshBasicMaterial({ map: tex.windowView }),
  );
  view.position.set(-4.55, 1.9, (STUDIO.winZ0 + STUDIO.winZ1) / 2);
  view.rotation.y = Math.PI / 2;
  decor.add(view);
  const yard = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 7),
    new THREE.MeshBasicMaterial({ color: 0xc9d0b4 }),
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(-5.4, -0.03, 2.1);
  decor.add(yard);

  const decalMat = new THREE.MeshBasicMaterial({
    map: tex.patch,
    color: 0xfff3dc,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const wallPatch = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.65), decalMat);
  wallPatch.position.set(0.05, 1.42, z1 - 0.02);
  wallPatch.rotation.y = Math.PI;
  wallPatch.rotation.z = -0.46;
  decor.add(wallPatch);
  const floorPatch = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 4.6), decalMat.clone());
  (floorPatch.material as THREE.MeshBasicMaterial).opacity = 0.3;
  floorPatch.rotation.x = -Math.PI / 2;
  floorPatch.position.set(-0.15, 0.01, 4.7);
  floorPatch.rotation.z = 0.42;
  decor.add(floorPatch);

  const frameZ0 = STUDIO.winZ0;
  const frameZ1 = STUDIO.winZ1;
  const frameY0 = STUDIO.winY0;
  const frameY1 = STUDIO.winY1;
  const fz = (frameZ0 + frameZ1) / 2;
  const fy = (frameY0 + frameY1) / 2;
  const fDepth = frameZ1 - frameZ0;
  const fHeight = frameY1 - frameY0;
  addBox(root, 0.07, 0.07, fDepth + 0.14, x0 + 0.02, frameY1 + 0.02, fz, trim);
  addBox(root, 0.16, 0.05, fDepth + 0.18, x0 + 0.07, frameY0 - 0.01, fz, trim);
  addBox(root, 0.06, fHeight, 0.07, x0 + 0.02, fy, frameZ0 - 0.02, trim);
  addBox(root, 0.06, fHeight, 0.07, x0 + 0.02, fy, frameZ1 + 0.02, trim);

  const openingZ0 = frameZ0 + 0.05;
  const openingZ1 = frameZ1 - 0.05;
  const openingY0 = frameY0 + 0.03;
  const openingY1 = frameY1 - 0.05;
  const sashSpan = (openingZ1 - openingZ0) / 2 - 0.012;
  const sashH = openingY1 - openingY0;

  const fillSash = (parent: THREE.Object3D, w: number, height: number, withHandle: boolean) => {
    const bar = 0.046;
    const thick = 0.038;
    addBox(parent, thick, height, bar, 0, height / 2, bar / 2, trim);
    addBox(parent, thick, height, bar, 0, height / 2, w - bar / 2, trim);
    addBox(parent, thick, bar, w, 0, height - bar / 2, w / 2, trim);
    addBox(parent, thick, bar, w, 0, bar / 2, w / 2, trim);
    addBox(parent, 0.008, height - bar * 1.4, w - bar * 1.5, 0.004, height / 2, w / 2, gasket, false);
    const glass = addBox(parent, 0.006, height - bar * 1.7, w - bar * 1.8, 0.012, height / 2, w / 2, glassMat, false);
    glass.castShadow = false;
    glass.receiveShadow = false;
    if (!withHandle) return null;
    const handle = new THREE.Group();
    handle.position.set(0.034, height * 0.46, w - bar - 0.01);
    parent.add(handle);
    addBox(handle, 0.014, 0.1, 0.018, 0, 0, 0, metal, false);
    addBox(handle, 0.012, 0.016, 0.07, 0, 0, 0.03, metal, false);
    return handle;
  };

  const sashPivot = new THREE.Group();
  sashPivot.position.set(x0 + 0.05, openingY0, openingZ0);
  root.add(sashPivot);
  const winHandle = fillSash(sashPivot, sashSpan, sashH, true);

  const fixed = new THREE.Group();
  fixed.position.set(x0 + 0.05, openingY0, openingZ0 + sashSpan + 0.02);
  root.add(fixed);
  fillSash(fixed, sashSpan, sashH, false);
  addBox(root, 0.03, sashH, 0.028, x0 + 0.045, openingY0 + sashH / 2, openingZ0 + sashSpan + 0.008, trim);

  const hinge = new THREE.Group();
  hinge.position.set(STUDIO.doorX1, 0, z1);
  root.add(hinge);
  addBox(hinge, doorLeaf, STUDIO.doorH - 0.012, 0.04, -doorLeaf / 2, STUDIO.doorH / 2, -0.03, doorMat);
  for (const hy of [0.28, 1.08, 1.9]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 10), metal);
    barrel.position.set(0.008, hy, -0.01);
    barrel.castShadow = false;
    hinge.add(barrel);
  }
  const lever = new THREE.Group();
  lever.position.set(-doorLeaf + 0.11, 1.04, -0.058);
  hinge.add(lever);
  addBox(lever, 0.028, 0.09, 0.012, 0, 0, 0, metal, false);
  addBox(lever, 0.11, 0.016, 0.016, -0.04, 0, -0.008, metal, false);
  const key = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), gasket);
  key.rotation.x = Math.PI / 2;
  key.position.set(-doorLeaf + 0.11, 0.92, -0.056);
  hinge.add(key);

  const casingD = 0.07;
  const casingW = 0.08;
  const doorCx = (STUDIO.doorX0 + STUDIO.doorX1) / 2;
  addBox(root, casingW, STUDIO.doorH + casingW, casingD, STUDIO.doorX0 - casingW / 2, STUDIO.doorH / 2, z1 - casingD / 2, trim);
  addBox(root, casingW, STUDIO.doorH + casingW, casingD, STUDIO.doorX1 + casingW / 2, STUDIO.doorH / 2, z1 - casingD / 2, trim);
  addBox(root, doorW + casingW * 2, casingW, casingD, doorCx, STUDIO.doorH + casingW / 2, z1 - casingD / 2, trim);

  const hallDepth = hallZ1 - z1;
  addBox(root, hallX1 - hallX0, t, hallDepth, (hallX0 + hallX1) / 2, -t / 2, z1 + hallDepth / 2, floorMat);
  addBox(root, hallX1 - hallX0, t, hallDepth, (hallX0 + hallX1) / 2, h + t / 2, z1 + hallDepth / 2, ceilingMat, false);
  addBox(root, t, h, hallDepth, hallX0 - t / 2, h / 2, z1 + hallDepth / 2, plaster);
  addBox(root, t, h, hallDepth, hallX1 + t / 2, h / 2, z1 + hallDepth / 2, plaster);
  addBox(root, hallX1 - hallX0, h, t, (hallX0 + hallX1) / 2, h / 2, hallZ1 + t / 2, plaster);
  const hallLight = new THREE.PointLight(0xfff6ea, 18, 5, 2);
  hallLight.position.set(doorCx, h - 0.2, z1 + 1.2);
  root.add(hallLight);

  const sun = new THREE.DirectionalLight(0xfff1dc, 3.5);
  sun.position.set(-4.6, 6.6, 1.4);
  sun.target.position.set(1.1, 0.7, 6.1);
  try {
    sun.castShadow = true;
    const shadow = isCompactView() ? 512 : 1024;
    sun.shadow.mapSize.set(shadow, shadow);
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.028;
    sun.shadow.radius = 2;
  } catch (err) {
    console.warn("shadows skipped", err);
    sun.castShadow = false;
  }
  const cam = sun.shadow.camera;
  cam.left = -8;
  cam.right = 8;
  cam.top = 8;
  cam.bottom = -8;
  cam.near = 0.4;
  cam.far = 22;
  root.add(sun);
  root.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xfff6ec, 0xc8c2b8, 0.52);
  root.add(hemi);

  const spotMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f2,
    emissive: 0xfff6e8,
    emissiveIntensity: 0.7,
    roughness: 0.4,
    metalness: 0.35,
  });
  for (const sz of [1.7, 3.5, 5.3, 7.1]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 18), trim);
    bezel.position.set(0.05, h - 0.006, sz);
    decor.add(bezel);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.048, 16), spotMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(0.05, h - 0.014, sz);
    decor.add(bulb);
    const point = new THREE.PointLight(0xfff7ec, 28, 4.8, 2);
    point.position.set(0.05, h - 0.08, sz);
    root.add(point);
  }

  quiet(decor);

  let windowOpen = false;
  let doorOpen = false;
  let windowT = 0;
  let doorT = 0;
  let sashAngle = 0;
  let doorAngle = 0;

  const winCenterZ = (STUDIO.winZ0 + STUDIO.winZ1) / 2;

  return {
    root,
    get windowAmt() {
      return windowT;
    },
    get doorAmt() {
      return doorT;
    },
    get windowTarget() {
      return windowOpen;
    },
    get doorTarget() {
      return doorOpen;
    },
    toggleWindow() {
      windowOpen = !windowOpen;
      return windowOpen;
    },
    toggleDoor() {
      doorOpen = !doorOpen;
      return doorOpen;
    },
    update(dt: number) {
      windowT = THREE.MathUtils.damp(windowT, windowOpen ? 1 : 0, 3.5, dt);
      doorT = THREE.MathUtils.damp(doorT, doorOpen ? 1 : 0, 3.3, dt);
      const handleT = THREE.MathUtils.smoothstep(windowT, 0, 0.28);
      sashAngle = THREE.MathUtils.smoothstep(windowT, 0.12, 1) * 1.12;
      sashPivot.rotation.y = sashAngle;
      if (winHandle) winHandle.rotation.z = handleT * 1.25;
      const press = THREE.MathUtils.smoothstep(doorT, 0, 0.24);
      doorAngle = THREE.MathUtils.smoothstep(doorT, 0.08, 1) * 1.52;
      hinge.rotation.y = -doorAngle;
      lever.rotation.x = -press * 0.7;
    },
    probe(x: number, z: number) {
      const wd = Math.hypot(x - (x0 + 0.25), z - winCenterZ);
      const dd = Math.hypot(x - (STUDIO.doorX0 + STUDIO.doorX1) / 2, z - z1);
      const limit = 1.6;
      if (wd > limit && dd > limit) return null;
      if (dd <= wd) return { kind: "door" as const, dist: dd };
      return { kind: "window" as const, dist: wd };
    },
    segments(): Seg[] {
      const segs: Seg[] = [
        { ax: x0, az: z0, bx: x0, bz: z1 },
        { ax: x1, az: z0, bx: x1, bz: z1 },
        { ax: x0, az: z0, bx: x1, bz: z0 },
        { ax: x0, az: z1, bx: STUDIO.doorX0, bz: z1 },
        { ax: STUDIO.doorX1, az: z1, bx: x1, bz: z1 },
        { ax: hallX0, az: z1, bx: hallX0, bz: hallZ1 },
        { ax: hallX1, az: z1, bx: hallX1, bz: hallZ1 },
        { ax: hallX0, az: hallZ1, bx: hallX1, bz: hallZ1 },
        {
          ax: STUDIO.doorX1,
          az: z1,
          bx: STUDIO.doorX1 - doorLeaf * Math.cos(doorAngle),
          bz: z1 - doorLeaf * Math.sin(doorAngle),
        },
      ];
      if (sashAngle > 0.22) {
        segs.push({
          ax: sashPivot.position.x,
          az: sashPivot.position.z,
          bx: sashPivot.position.x + Math.sin(sashAngle) * sashSpan,
          bz: sashPivot.position.z + Math.cos(sashAngle) * sashSpan,
        });
      }
      return segs;
    },
  };
}

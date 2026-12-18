import * as THREE from "three";
import type { GameTextures } from "./textures";

export type Sex = "girl" | "guy";

export interface Metrics {
  sex: Sex;
  hipY: number;
  hipJointY: number;
  kneeY: number;
  ankleY: number;
  spineY: number;
  chestY: number;
  neckY: number;
  headY: number;
  shoulderY: number;
  elbowY: number;
  wristY: number;
  hipX: number;
  shoulderX: number;
  sway: { roll: number; yaw: number; shift: number };
  skin: number;
  hair: number;
  head: { x: number; y: number; z: number };
  faceUv: { sx: number; sy: number; ox: number; oy: number };
}

export interface RigBones {
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  thighL: THREE.Bone;
  shinL: THREE.Bone;
  ankleL: THREE.Bone;
  thighR: THREE.Bone;
  shinR: THREE.Bone;
  ankleR: THREE.Bone;
  armL: THREE.Bone;
  foreL: THREE.Bone;
  handL: THREE.Bone;
  armR: THREE.Bone;
  foreR: THREE.Bone;
  handR: THREE.Bone;
}

export interface Rig {
  sex: Sex;
  root: THREE.Group;
  pivot: THREE.Group;
  metrics: Metrics;
  bones: RigBones;
  hipRoll: number;
}

export interface Actor {
  group: THREE.Group;
  girl: Rig;
  guy: Rig;
  sex: Sex;
  setSex(sex: Sex): void;
}

function metricsOf(sex: Sex): Metrics {
  if (sex === "girl") {
    return {
      sex,
      hipY: 0.94,
      hipJointY: 0.9,
      kneeY: 0.48,
      ankleY: 0.08,
      spineY: 1.08,
      chestY: 1.28,
      neckY: 1.46,
      headY: 1.58,
      shoulderY: 1.38,
      elbowY: 1.08,
      wristY: 0.82,
      hipX: 0.105,
      shoulderX: 0.2,
      sway: { roll: 0.16, yaw: 0.1, shift: 0.045 },
      skin: 0xc48d70,
      hair: 0x2a1b15,
      head: { x: 0.074, y: 0.096, z: 0.088 },
      faceUv: { sx: 0.185, sy: 0.23, ox: 0, oy: 0.02 },
    };
  }
  return {
    sex,
    hipY: 1.04,
    hipJointY: 1,
    kneeY: 0.54,
    ankleY: 0.085,
    spineY: 1.2,
    chestY: 1.44,
    neckY: 1.64,
    headY: 1.78,
    shoulderY: 1.54,
    elbowY: 1.2,
    wristY: 0.92,
    hipX: 0.112,
    shoulderX: 0.235,
    sway: { roll: 0.045, yaw: 0.06, shift: 0.016 },
    skin: 0xb88868,
    hair: 0x1a120e,
    head: { x: 0.08, y: 0.104, z: 0.094 },
    faceUv: { sx: 0.2, sy: 0.25, ox: 0, oy: 0 },
  };
}

function sample(keys: readonly (readonly [number, number])[], y: number) {
  const first = keys[0];
  if (!first || y <= first[0]) return first ? first[1] : 0;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (!a || !b) continue;
    if (y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0]);
      const s = t * t * (3 - 2 * t);
      return a[1] + (b[1] - a[1]) * s;
    }
  }
  const last = keys[keys.length - 1];
  return last ? last[1] : 0;
}

function ensureOutward(geo: THREE.BufferGeometry, axisX: number) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  if (!pos || !nor) return;
  let best = 0;
  let bestD = -1;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - axisX;
    const dz = pos.getZ(i);
    const d = dx * dx + dz * dz;
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  }
  const dot = nor.getX(best) * (pos.getX(best) - axisX) + nor.getZ(best) * pos.getZ(best);
  if (dot < 0) {
    const idx = geo.getIndex();
    if (!idx) return;
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    geo.computeVertexNormals();
  }
}

function buildTube(opts: {
  y0: number;
  y1: number;
  stacks: number;
  radial: number;
  axisX: number;
  profile: (y: number, a: number) => { x: number; y: number; z: number };
  weight: (y: number) => { i0: number; i1: number; w0: number };
  materialOf?: (x: number, y: number, z: number) => number;
}) {
  const { stacks, radial } = opts;
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinI: number[] = [];
  const skinW: number[] = [];
  for (let i = 0; i <= stacks; i++) {
    const y = opts.y0 + ((opts.y1 - opts.y0) * i) / stacks;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const p = opts.profile(y, a);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / radial, p.y);
      const w = opts.weight(p.y);
      const w0 = THREE.MathUtils.clamp(w.w0, 0, 1);
      skinI.push(w.i0, w.i1, 0, 0);
      skinW.push(w0, 1 - w0, 0, 0);
    }
  }
  const row = radial + 1;
  const buckets: number[][] = [[], []];
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      const mx = (positions[a * 3]! + positions[b * 3]! + positions[c * 3]!) / 3;
      const my = (positions[a * 3 + 1]! + positions[b * 3 + 1]! + positions[c * 3 + 1]!) / 3;
      const mz = (positions[a * 3 + 2]! + positions[b * 3 + 2]! + positions[c * 3 + 2]!) / 3;
      const mat = opts.materialOf ? opts.materialOf(mx, my, mz) : 0;
      buckets[mat]!.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinI, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinW, 4));
  const indices: number[] = [];
  const groups: { start: number; count: number; mat: number }[] = [];
  buckets.forEach((list, mat) => {
    if (!list.length) return;
    groups.push({ start: indices.length, count: list.length, mat });
    indices.push(...list);
  });
  geo.setIndex(indices);
  if (opts.materialOf) {
    for (const g of groups) geo.addGroup(g.start, g.count, g.mat);
  }
  ensureOutward(geo, opts.axisX);
  return geo;
}

function bone(parent: THREE.Bone | null, x: number, y: number, z: number) {
  const b = new THREE.Bone();
  b.position.set(x, y, z);
  parent?.add(b);
  return b;
}

function ovalBand(rx: number, rz: number, tube: number, mat: THREE.Material) {
  const pts: THREE.Vector3[] = [];
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.15);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, tube, 5, true), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeEar(mat: THREE.Material) {
  const geo = new THREE.SphereGeometry(0.016, 8, 6);
  geo.scale(0.55, 1, 0.38);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function makeHand(mat: THREE.Material, side: number) {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.048, 0.014), mat);
  palm.position.set(0, -0.03, 0);
  palm.castShadow = true;
  g.add(palm);
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.026, 2, 5), mat);
    finger.position.set((i - 1.5) * 0.0085, -0.064, 0.002);
    finger.rotation.x = 0.18;
    g.add(finger);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.02, 2, 5), mat);
  thumb.position.set(-side * 0.02, -0.028, 0.01);
  thumb.rotation.z = -side * 0.85;
  thumb.rotation.x = 0.35;
  g.add(thumb);
  g.rotation.y = side * 0.4;
  return g;
}

function makeShoe(upper: THREE.Material, soleMat: THREE.Material) {
  const g = new THREE.Group();
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  add(0.09, 0.02, 0.22, 0, 0.012, 0.03, soleMat);
  add(0.082, 0.016, 0.19, 0, 0.028, 0.025, upper);
  add(0.074, 0.042, 0.14, 0, 0.052, 0.012, upper);
  add(0.078, 0.058, 0.055, 0, 0.058, -0.05, upper);
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), upper);
  toe.scale.set(1.02, 0.52, 1.2);
  toe.position.set(0, 0.04, 0.115);
  toe.castShadow = true;
  g.add(toe);
  for (let i = 0; i < 3; i++) {
    add(0.028, 0.004, 0.006, 0, 0.074, 0.01 + i * 0.016, soleMat);
  }
  return g;
}

function hairRibbon(w: number, len: number, mat: THREE.Material) {
  const geo = new THREE.PlaneGeometry(w, len, 1, 5);
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = (len * 0.5 - y) / len;
      pos.setZ(i, -k * k * 0.07);
      pos.setX(i, pos.getX(i) * (1 - k * 0.12));
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  return mesh;
}

function buildRig(sex: Sex, tex: GameTextures): Rig {
  const m = metricsOf(sex);
  const skin = new THREE.MeshPhysicalMaterial({ color: m.skin, roughness: 0.52, metalness: 0 });
  const pore = tex.pore.clone();
  pore.wrapS = pore.wrapT = THREE.RepeatWrapping;
  pore.repeat.set(4, 6);
  pore.needsUpdate = true;
  skin.normalMap = pore;
  skin.normalScale.set(0.22, 0.22);
  skin.sheen = 0.5;
  skin.sheenColor.set(0xffb194);
  skin.sheenRoughness = 0.42;
  skin.specularIntensity = 0.32;
  skin.envMapIntensity = 0.36;

  const cloth = new THREE.MeshPhysicalMaterial({ color: 0x141416, roughness: 0.74, metalness: 0.02 });
  const fabric = tex.fabric.clone();
  fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
  fabric.repeat.set(5, 7);
  fabric.needsUpdate = true;
  cloth.normalMap = fabric;
  cloth.normalScale.set(0.32, 0.32);
  cloth.sheen = 0.22;
  cloth.sheenColor.set(0x2c2c30);
  cloth.sheenRoughness = 0.62;
  cloth.envMapIntensity = 0.16;

  const headMat = new THREE.MeshPhysicalMaterial({
    map: sex === "girl" ? tex.girlFace : tex.guyFace,
    roughness: 0.55,
    metalness: 0,
  });
  headMat.sheen = 0.32;
  headMat.sheenColor.set(0xffc2a8);
  headMat.sheenRoughness = 0.48;
  headMat.envMapIntensity = 0.28;

  const hairSolid = new THREE.MeshPhysicalMaterial({ color: m.hair, roughness: 0.62, metalness: 0.04 });
  hairSolid.sheen = 0.4;
  hairSolid.sheenColor.set(0x5a4034);
  const hairCard = new THREE.MeshPhysicalMaterial({
    color: m.hair,
    alphaMap: tex.hair,
    alphaTest: 0.32,
    roughness: 0.58,
    side: THREE.DoubleSide,
  });
  hairCard.sheen = 0.35;
  hairCard.sheenColor.set(0x4a342c);

  const shoeUpper = new THREE.MeshPhysicalMaterial({ color: 0xf3f3f1, roughness: 0.48, metalness: 0.02 });
  shoeUpper.clearcoat = 0.08;
  shoeUpper.clearcoatRoughness = 0.4;
  const shoeSole = new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.72, metalness: 0 });

  const hips = bone(null, 0, m.hipY, 0);
  const spine = bone(hips, 0, m.spineY - m.hipY, 0);
  const chest = bone(spine, 0, m.chestY - m.spineY, 0);
  const neck = bone(chest, 0, m.neckY - m.chestY, 0);
  const head = bone(neck, 0, m.headY - m.neckY, 0);
  const thighL = bone(hips, -m.hipX, m.hipJointY - m.hipY, 0);
  const shinL = bone(thighL, 0, m.kneeY - m.hipJointY, 0);
  const ankleL = bone(shinL, 0, m.ankleY - m.kneeY, 0);
  const thighR = bone(hips, m.hipX, m.hipJointY - m.hipY, 0);
  const shinR = bone(thighR, 0, m.kneeY - m.hipJointY, 0);
  const ankleR = bone(shinR, 0, m.ankleY - m.kneeY, 0);
  const armL = bone(chest, -m.shoulderX, m.shoulderY - m.chestY, 0);
  const foreL = bone(armL, 0, m.elbowY - m.shoulderY, 0);
  const handL = bone(foreL, 0, m.wristY - m.elbowY, 0);
  const armR = bone(chest, m.shoulderX, m.shoulderY - m.chestY, 0);
  const foreR = bone(armR, 0, m.elbowY - m.shoulderY, 0);
  const handR = bone(foreR, 0, m.wristY - m.elbowY, 0);
  const list = [
    hips, spine, chest, neck, head,
    thighL, shinL, ankleL, thighR, shinR, ankleR,
    armL, foreL, handL, armR, foreR, handR,
  ];
  const id = {
    hips: 0, spine: 1, chest: 2, neck: 3, head: 4,
    thighL: 5, shinL: 6, ankleL: 7, thighR: 8, shinR: 9, ankleR: 10,
    armL: 11, foreL: 12, handL: 13, armR: 14, foreR: 15, handR: 16,
  };

  const girlRx = [
    [0.76, 0.128], [0.9, 0.158], [1.02, 0.142], [1.1, 0.112], [1.18, 0.128],
    [1.3, 0.148], [1.38, 0.15], [1.46, 0.092], [1.54, 0.055],
  ] as const;
  const girlRz = [
    [0.76, 0.108], [0.9, 0.128], [1.02, 0.112], [1.1, 0.09], [1.18, 0.102],
    [1.3, 0.112], [1.38, 0.108], [1.46, 0.08], [1.54, 0.05],
  ] as const;
  const guyRx = [
    [0.82, 0.145], [1, 0.155], [1.16, 0.148], [1.32, 0.178], [1.48, 0.2], [1.58, 0.15], [1.68, 0.07],
  ] as const;
  const guyRz = [
    [0.82, 0.112], [1, 0.12], [1.16, 0.118], [1.32, 0.13], [1.48, 0.125], [1.58, 0.09], [1.68, 0.055],
  ] as const;
  const rxK = sex === "girl" ? girlRx : guyRx;
  const rzK = sex === "girl" ? girlRz : guyRz;

  const torsoGeo = buildTube({
    y0: sex === "girl" ? 0.76 : 0.82,
    y1: m.neckY + 0.03,
    stacks: 26,
    radial: 28,
    axisX: 0,
    profile(y, a) {
      let x = Math.sin(a) * sample(rxK, y);
      let z = Math.cos(a) * sample(rzK, y);
      if (sex === "girl" && z > 0 && y > 1.18 && y < 1.4) {
        for (const cx of [-0.05, 0.05]) {
          const dx = x - cx;
          const dy = y - 1.28;
          z += Math.exp(-(dx * dx + dy * dy * 0.7) / 0.0032) * 0.026;
        }
      }
      if (sex === "girl" && z < 0 && y > 0.78 && y < 0.98) {
        for (const cx of [-0.045, 0.045]) {
          const dx = x - cx;
          const dy = y - 0.86;
          z -= Math.exp(-(dx * dx + dy * dy) / 0.004) * 0.028;
        }
      }
      if (sex === "guy" && z > 0 && y > 1.28 && y < 1.5) {
        for (const cx of [-0.06, 0.06]) {
          const dx = x - cx;
          const dy = y - 1.38;
          z += Math.exp(-(dx * dx + dy * dy) / 0.005) * 0.016;
        }
      }
      return { x, y, z };
    },
    weight(y) {
      if (y < m.spineY) {
        const t = THREE.MathUtils.smoothstep(y, m.hipY, m.spineY);
        return { i0: id.hips, i1: id.spine, w0: 1 - t };
      }
      if (y < m.chestY) {
        const t = THREE.MathUtils.smoothstep(y, m.spineY, m.chestY);
        return { i0: id.spine, i1: id.chest, w0: 1 - t };
      }
      const t = THREE.MathUtils.smoothstep(y, m.chestY, m.neckY);
      return { i0: id.chest, i1: id.neck, w0: 1 - t };
    },
    materialOf(x, y, z) {
      if (sex === "guy") return y > m.neckY - 0.04 && Math.abs(x) < 0.2 ? 0 : y > m.neckY - 0.04 ? 0 : 1;
      if (y < 1.03) return 1;
      if (y < 1.175) return 0;
      if (y > m.neckY - 0.02) return 0;
      if (z < -0.01) return 0;
      return 1;
    },
  });

  const legRadius = (y: number) => {
    const a = m.ankleY;
    const k = m.kneeY;
    const h = m.hipJointY;
    let r: number;
    if (y < k) {
      const t = THREE.MathUtils.clamp((y - a) / (k - a), 0, 1);
      r = 0.038 + Math.sin(t * Math.PI) * 0.02 + t * 0.004;
    } else {
      const t = THREE.MathUtils.clamp((y - k) / (h - k), 0, 1);
      r = 0.048 + t * 0.058;
    }
    const dk = Math.abs(y - k);
    if (dk < 0.04) r *= 1 - (1 - dk / 0.04) * 0.08;
    if (sex === "guy") r += 0.011 * THREE.MathUtils.smoothstep(y, a + 0.03, k);
    return r;
  };

  const legGeo = (side: number) =>
    buildTube({
      y0: m.ankleY - 0.01,
      y1: m.hipJointY + 0.1,
      stacks: 18,
      radial: 18,
      axisX: side * m.hipX,
      profile(y, a) {
        const base = legRadius(y);
        const front = Math.max(0, Math.cos(a));
        const back = Math.max(0, -Math.cos(a));
        let rx = base * 0.92;
        let rz = base;
        if (y > 0.18 && y < 0.42) rz += back * 0.012;
        if (y > 0.55 && y < 0.86) rz += front * 0.014;
        if (sex === "guy" && y < 0.16) {
          rx += 0.007;
          rz += 0.007;
        }
        return { x: side * m.hipX + Math.sin(a) * rx, y, z: Math.cos(a) * rz };
      },
      weight(y) {
        const thigh = side < 0 ? id.thighL : id.thighR;
        const shin = side < 0 ? id.shinL : id.shinR;
        const t = THREE.MathUtils.smoothstep(y, m.kneeY - 0.05, m.kneeY + 0.05);
        return { i0: thigh, i1: shin, w0: t };
      },
    });

  const armRadius = (y: number) => {
    const bulk = sex === "guy" ? 1.28 : 1;
    if (y < m.elbowY) {
      const t = THREE.MathUtils.clamp((y - m.wristY) / (m.elbowY - m.wristY), 0, 1);
      return (0.026 + t * 0.012) * bulk;
    }
    const t = THREE.MathUtils.clamp((y - m.elbowY) / (m.shoulderY - m.elbowY), 0, 1);
    return (0.034 + Math.sin(Math.min(1, t) * Math.PI) * 0.01 + t * 0.012) * bulk;
  };

  const armGeo = (side: number) =>
    buildTube({
      y0: m.wristY - 0.02,
      y1: m.shoulderY + 0.05,
      stacks: 14,
      radial: 14,
      axisX: side * m.shoulderX,
      profile(y, a) {
        const r = armRadius(y) + Math.max(0, Math.cos(a)) * (sex === "guy" ? 0.008 : 0.003);
        return { x: side * m.shoulderX + Math.sin(a) * r, y, z: Math.cos(a) * r * 0.94 };
      },
      weight(y) {
        const arm = side < 0 ? id.armL : id.armR;
        const fore = side < 0 ? id.foreL : id.foreR;
        if (y > m.shoulderY - 0.05) {
          const t = THREE.MathUtils.smoothstep(y, m.shoulderY - 0.05, m.shoulderY + 0.04);
          return { i0: id.chest, i1: arm, w0: t };
        }
        const t = THREE.MathUtils.smoothstep(y, m.elbowY - 0.05, m.elbowY + 0.05);
        return { i0: arm, i1: fore, w0: t };
      },
    });

  const torso = new THREE.SkinnedMesh(torsoGeo, [skin, cloth]);
  const legL = new THREE.SkinnedMesh(legGeo(-1), cloth);
  const legR = new THREE.SkinnedMesh(legGeo(1), cloth);
  const armMeshL = new THREE.SkinnedMesh(armGeo(-1), skin);
  const armMeshR = new THREE.SkinnedMesh(armGeo(1), skin);
  for (const mesh of [torso, legL, legR, armMeshL, armMeshR]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  }

  const root = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = m.hipY;
  const bindGroup = new THREE.Group();
  bindGroup.position.y = -m.hipY;
  root.add(pivot);
  pivot.add(bindGroup);
  bindGroup.add(torso, legL, legR, armMeshL, armMeshR);
  torso.add(hips);
  root.updateWorldMatrix(true, true);
  const skeleton = new THREE.Skeleton(list);
  torso.bind(skeleton);
  const bindMatrix = torso.bindMatrix.clone();
  for (const mesh of [legL, legR, armMeshL, armMeshR]) mesh.bind(skeleton, bindMatrix);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.058, 0.1, 14), skin);
  neckMesh.position.y = 0.02;
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const headGeo = new THREE.SphereGeometry(1, 40, 28);
  const hp = headGeo.attributes.position;
  const huv = headGeo.attributes.uv;
  if (hp && huv) {
    for (let i = 0; i < hp.count; i++) {
      const vx = hp.getX(i);
      const vy = hp.getY(i);
      const vz = hp.getZ(i);
      let x = vx * m.head.x;
      let y = vy * m.head.y;
      let z = vz * m.head.z;
      if (vy < 0.05) {
        const jaw = THREE.MathUtils.smoothstep(vy, 0.05, -0.65);
        x *= 1 - jaw * (sex === "girl" ? 0.2 : 0.1);
      }
      if (vz > 0) {
        const nose = Math.exp(-(vx * vx) / 0.02) * Math.exp(-((vy - 0.02) ** 2) / 0.035);
        z += nose * 0.012;
        for (const s of [-1, 1]) {
          const dx = vx - s * 0.28;
          const dy = vy - 0.12;
          const d = dx * dx * 1.3 + dy * dy;
          if (d < 0.06) z -= (1 - d / 0.06) * 0.006;
        }
      }
      if (sex === "guy" && vy > 0.12 && vy < 0.38 && vz > 0) z += 0.003;
      hp.setXYZ(i, x, y, z);
      if (z > 0.012 && y > -0.07) {
        const u = THREE.MathUtils.clamp(x / m.faceUv.sx + 0.5 + m.faceUv.ox, 0.02, 0.98);
        const v = THREE.MathUtils.clamp(y / m.faceUv.sy + 0.5 + m.faceUv.oy, 0.04, 0.96);
        huv.setXY(i, u, v);
      } else {
        huv.setXY(i, 0.03, 0.08);
      }
    }
  }
  headGeo.computeVertexNormals();
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headMesh.position.z = 0.006;
  head.add(headMesh);

  const earL = makeEar(skin);
  earL.position.set(-m.head.x * 0.98, 0, 0);
  const earR = makeEar(skin);
  earR.position.set(m.head.x * 0.98, 0, 0);
  head.add(earL, earR);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    hairSolid,
  );
  cap.scale.set(m.head.x * 0.98, m.head.y * 0.46, m.head.z * 0.72);
  cap.position.set(0, m.head.y * 0.62, -m.head.z * 0.32);
  cap.castShadow = true;
  head.add(cap);

  const hair = new THREE.Group();
  head.add(hair);
  if (sex === "girl") {
    const back = hairRibbon(0.15, 0.58, hairCard);
    back.position.set(0, -0.2, -0.1);
    const left = hairRibbon(0.09, 0.52, hairCard);
    left.position.set(-0.09, -0.16, -0.07);
    left.rotation.y = 0.85;
    left.rotation.z = 0.12;
    const right = hairRibbon(0.09, 0.52, hairCard);
    right.position.set(0.09, -0.16, -0.07);
    right.rotation.y = -0.85;
    right.rotation.z = -0.12;
    const sideL = hairRibbon(0.055, 0.36, hairCard);
    sideL.position.set(-0.082, -0.08, -0.025);
    sideL.rotation.y = 1.42;
    const sideR = hairRibbon(0.055, 0.36, hairCard);
    sideR.position.set(0.082, -0.08, -0.025);
    sideR.rotation.y = -1.42;
    hair.add(back, left, right, sideL, sideR);
  } else {
    const back = hairRibbon(0.14, 0.16, hairCard);
    back.position.set(0, 0.02, -0.06);
    const sideL = hairRibbon(0.06, 0.12, hairCard);
    sideL.position.set(-0.07, 0.02, -0.01);
    sideL.rotation.y = 1.1;
    const sideR = hairRibbon(0.06, 0.12, hairCard);
    sideR.position.set(0.07, 0.02, -0.01);
    sideR.rotation.y = -1.1;
    hair.add(back, sideL, sideR);
  }

  handL.add(makeHand(skin, -1));
  handR.add(makeHand(skin, 1));
  const shoeL = makeShoe(shoeUpper, shoeSole);
  const shoeR = makeShoe(shoeUpper, shoeSole);
  shoeL.position.set(0, -m.ankleY, 0.02);
  shoeR.position.set(0, -m.ankleY, 0.02);
  if (sex === "guy") {
    shoeL.scale.setScalar(1.08);
    shoeR.scale.setScalar(1.08);
  }
  ankleL.add(shoeL);
  ankleR.add(shoeR);

  const band = ovalBand(sex === "girl" ? 0.15 : 0.158, sex === "girl" ? 0.12 : 0.125, 0.011, cloth);
  band.position.y = (sex === "girl" ? 1.03 : 1.02) - m.hipY;
  hips.add(band);
  if (sex === "girl") {
    const bra = ovalBand(0.145, 0.108, 0.01, cloth);
    bra.position.set(0, 1.175 - m.chestY, 0);
    chest.add(bra);
    const strap = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)), 1, 0.008, 5, false),
        cloth,
      );
      mesh.castShadow = true;
      chest.add(mesh);
    };
    const y = (v: number) => v - m.chestY;
    strap(-0.06, y(1.32), 0.06, -0.035, y(1.42), -0.03);
    strap(0.06, y(1.32), 0.06, 0.035, y(1.42), -0.03);
    strap(-0.035, y(1.42), -0.03, 0.035, y(1.42), -0.04);
  } else {
    for (const ankle of [ankleL, ankleR]) {
      const cuff = ovalBand(0.055, 0.05, 0.01, cloth);
      cuff.position.y = 0.02;
      ankle.add(cuff);
    }
  }

  return {
    sex,
    root,
    pivot,
    metrics: m,
    hipRoll: 0,
    bones: {
      hips, spine, chest, neck, head,
      thighL, shinL, ankleL, thighR, shinR, ankleR,
      armL, foreL, handL, armR, foreR, handR,
    },
  };
}

export function createActor(tex: GameTextures): Actor {
  const group = new THREE.Group();
  const girl = buildRig("girl", tex);
  const guy = buildRig("guy", tex);
  group.add(girl.root, guy.root);
  guy.root.visible = false;
  const actor: Actor = {
    group,
    girl,
    guy,
    sex: "girl",
    setSex(sex) {
      this.sex = sex;
      girl.root.visible = sex === "girl";
      guy.root.visible = sex === "guy";
    },
  };
  return actor;
}

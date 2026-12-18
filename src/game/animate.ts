import * as THREE from "three";
import type { Rig } from "./character";

export interface Pose {
  time: number;
  phase: number;
  gait: number;
  run: number;
  crouch: number;
  lie: number;
  air: number;
  stepLen: number;
  stance: number;
}

const euler = new THREE.Euler(0, 0, 0, "XYZ");
const hip = new THREE.Vector3();
const dir = new THREE.Vector3();
const toPole = new THREE.Vector3();
const planeN = new THREE.Vector3();
const thighDir = new THREE.Vector3();
const knee = new THREE.Vector3();
const shinDir = new THREE.Vector3();
const reach = new THREE.Vector3();
const pole = new THREE.Vector3();
const yAxis = new THREE.Vector3();
const xAxis = new THREE.Vector3();
const zAxis = new THREE.Vector3();
const hint = new THREE.Vector3();
const parentQ = new THREE.Quaternion();
const worldQ = new THREE.Quaternion();
const basis = new THREE.Matrix4();
const leftTarget = new THREE.Vector3();
const rightTarget = new THREE.Vector3();
const footForward = new THREE.Vector3();
const footRight = new THREE.Vector3();
const footUp = new THREE.Vector3();

function setEuler(bone: THREE.Bone, x: number, y: number, z: number) {
  euler.set(x, y, z, "XYZ");
  bone.quaternion.setFromEuler(euler);
}

function alignBone(bone: THREE.Bone, worldDir: THREE.Vector3, worldHint: THREE.Vector3) {
  yAxis.copy(worldDir).negate();
  if (yAxis.lengthSq() < 1e-8) yAxis.set(0, 1, 0);
  yAxis.normalize();
  hint.copy(worldHint);
  xAxis.crossVectors(yAxis, hint);
  if (xAxis.lengthSq() < 1e-8) xAxis.set(1, 0, 0);
  xAxis.normalize();
  zAxis.crossVectors(xAxis, yAxis).normalize();
  basis.makeBasis(xAxis, yAxis, zAxis);
  worldQ.setFromRotationMatrix(basis);
  const parent = bone.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  parent.getWorldQuaternion(parentQ);
  bone.quaternion.copy(parentQ.invert()).multiply(worldQ);
}

function solveLeg(
  thigh: THREE.Bone,
  shin: THREE.Bone,
  ankle: THREE.Bone,
  target: THREE.Vector3,
  yaw: number,
  L1: number,
  L2: number,
  pitch: number,
  toe: number,
) {
  thigh.updateWorldMatrix(true, false);
  hip.setFromMatrixPosition(thigh.matrixWorld);
  pole.set(hip.x + Math.sin(yaw) * 0.85, hip.y - 0.2, hip.z + Math.cos(yaw) * 0.85);
  dir.copy(target).sub(hip);
  const raw = dir.length();
  if (raw < 1e-4) return;
  dir.multiplyScalar(1 / raw);
  const dist = THREE.MathUtils.clamp(raw, Math.abs(L1 - L2) + 0.001, L1 + L2 - 0.001);
  const cosA = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const angleA = Math.acos(cosA);
  toPole.copy(pole).sub(hip);
  planeN.crossVectors(dir, toPole);
  if (planeN.lengthSq() < 1e-8) planeN.set(1, 0, 0);
  else planeN.normalize();
  thighDir.copy(dir).applyAxisAngle(planeN, angleA);
  reach.copy(hip).addScaledVector(dir, dist);
  knee.copy(hip).addScaledVector(thighDir, L1);
  shinDir.copy(reach).sub(knee);
  if (shinDir.lengthSq() < 1e-8) shinDir.copy(thighDir);
  else shinDir.normalize();
  alignBone(thigh, thighDir, toPole);
  thigh.updateWorldMatrix(false, true);
  alignBone(shin, shinDir, toPole);
  shin.updateWorldMatrix(false, false);
  orientFoot(ankle, yaw + toe, pitch);
}

function orientFoot(ankle: THREE.Bone, yaw: number, pitch: number) {
  footForward.set(Math.sin(yaw), 0, Math.cos(yaw));
  footRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  footForward.applyAxisAngle(footRight, -pitch);
  footUp.crossVectors(footRight, footForward).normalize();
  basis.makeBasis(footRight, footUp, footForward);
  worldQ.setFromRotationMatrix(basis);
  const parent = ankle.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  parent.getWorldQuaternion(parentQ);
  ankle.quaternion.copy(parentQ.invert()).multiply(worldQ);
}

function footCycle(phase: number, isLeft: boolean, stepLen: number, lift: number, stance: number) {
  let p = (phase + (isLeft ? 0 : 0.5)) % 1;
  if (p < 0) p += 1;
  if (p < stance) {
    const t = p / stance;
    return {
      z: stepLen * (0.5 - t),
      y: 0,
      pitch: 0.25 * (1 - t) - 0.16 * t,
    };
  }
  const t = (p - stance) / Math.max(0.05, 1 - stance);
  const s = t * t * (3 - 2 * t);
  return {
    z: -stepLen * 0.5 + s * stepLen,
    y: Math.sin(Math.min(1, t) * Math.PI) * lift,
    pitch: -0.12 + 0.36 * t,
  };
}

export function applyPose(rig: Rig, actor: THREE.Object3D, pose: Pose) {
  const m = rig.metrics;
  const b = rig.bones;
  const lieT = pose.lie * pose.lie * (3 - 2 * pose.lie);
  rig.pivot.rotation.set(-Math.PI / 2 * lieT, 0, 0);
  rig.pivot.position.set(0, Math.max(0.16, m.hipY * Math.cos(lieT * Math.PI / 2)), 0);

  const gait = pose.lie > 0.04 ? 0 : pose.gait;
  const s = Math.sin(pose.phase * Math.PI * 2);
  const hipRoll = s * m.sway.roll * gait;
  const hipYaw = s * m.sway.yaw * gait;
  const hipShift = s * m.sway.shift * gait + Math.sin(pose.time * 0.75) * 0.01 * (1 - gait);
  rig.hipRoll = hipRoll;
  const drop = pose.lie > 0.04 ? 0 : 0.02 + 0.045 * gait + 0.03 * pose.run + 0.3 * pose.crouch;
  b.hips.position.set(hipShift, m.hipY - drop, 0.05 * pose.crouch);
  setEuler(b.hips, 0.08 * pose.crouch, hipYaw, hipRoll);

  const breath = Math.sin(pose.time * 1.7) * 0.012;
  setEuler(b.spine, 0.16 * pose.run + 0.38 * pose.crouch + breath, -hipYaw * 0.35, -hipRoll * 0.3);
  setEuler(b.chest, 0.08 * pose.run + breath * 0.5, -hipYaw * 0.5, -hipRoll * 0.18);
  setEuler(b.neck, -0.04 * pose.run, 0, 0);
  setEuler(b.head, breath * 0.4, 0, 0);

  const L1 = m.hipJointY - m.kneeY;
  const L2 = m.kneeY - m.ankleY;

  if (pose.lie > 0.04) {
    for (const bone of [b.thighL, b.shinL, b.ankleL, b.thighR, b.shinR, b.ankleR]) bone.quaternion.identity();
    setEuler(b.armL, 0.15, 0, -0.35);
    setEuler(b.foreL, 0.2, 0, 0);
    setEuler(b.armR, 0.15, 0, 0.35);
    setEuler(b.foreR, 0.2, 0, 0);
    return;
  }

  if (pose.air > 0.4) {
    setEuler(b.thighL, -0.85, 0, 0.06);
    setEuler(b.shinL, 1.15, 0, 0);
    setEuler(b.ankleL, -0.35, 0, 0);
    setEuler(b.thighR, -0.7, 0, -0.06);
    setEuler(b.shinR, 1.0, 0, 0);
    setEuler(b.ankleR, -0.3, 0, 0);
    setEuler(b.armL, -1.15, 0, -0.2);
    setEuler(b.foreL, 0.45, 0, 0);
    setEuler(b.armR, -1.05, 0, 0.2);
    setEuler(b.foreR, 0.4, 0, 0);
    return;
  }

  const swing = s * THREE.MathUtils.lerp(0.45, 0.85, pose.run) * Math.max(gait, 0.15);
  setEuler(b.armL, swing - 0.12 * pose.crouch, 0, -0.12 - 0.28 * pose.crouch);
  setEuler(b.foreL, 0.32 + Math.abs(swing) * 0.22 + pose.crouch * 0.35, 0, 0);
  setEuler(b.armR, -swing - 0.12 * pose.crouch, 0, 0.12 + 0.28 * pose.crouch);
  setEuler(b.foreR, 0.32 + Math.abs(swing) * 0.22 + pose.crouch * 0.35, 0, 0);

  const lift = THREE.MathUtils.lerp(0.07, 0.15, pose.run);
  const left = footCycle(pose.phase, true, pose.stepLen, lift, pose.stance);
  const right = footCycle(pose.phase, false, pose.stepLen, lift, pose.stance);
  const blend = gait;
  actor.updateWorldMatrix(true, true);
  const yaw = actor.rotation.y;
  leftTarget.set(-m.hipX, m.ankleY + left.y * blend, left.z * blend + 0.08 * pose.crouch);
  actor.localToWorld(leftTarget);
  rightTarget.set(m.hipX, m.ankleY + right.y * blend, right.z * blend + 0.08 * pose.crouch);
  actor.localToWorld(rightTarget);
  solveLeg(b.thighL, b.shinL, b.ankleL, leftTarget, yaw, L1, L2, left.pitch * blend, -0.1);
  solveLeg(b.thighR, b.shinR, b.ankleR, rightTarget, yaw, L1, L2, right.pitch * blend, 0.1);
}

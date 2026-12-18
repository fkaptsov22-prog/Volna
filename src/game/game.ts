import * as THREE from "three";
import { createAmbience } from "./audio";
import { applyPose, type Pose } from "./animate";
import { createActor } from "./character";
import { Input, type Action } from "./input";
import { viewPixels } from "./device";
import { createRoom, type Seg } from "./room";
import type { GameTextures } from "./textures";

type Ambience = ReturnType<typeof createAmbience>;

export interface StudioState {
  sex: "girl" | "guy";
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  gait: number;
  crouch: boolean;
  lie: boolean;
  run: boolean;
  grounded: boolean;
  window: number;
  door: number;
  hipRoll: number;
}

declare global {
  interface Window {
    __studio?: {
      ready: boolean;
      press: (action: Action) => void;
      setInput: (v: { x: number; y: number; run?: boolean } | null) => void;
      teleport: (x: number, z: number, yaw?: number) => void;
      setCamera: (yaw: number, pitch: number, dist: number) => void;
      state: () => StudioState;
    };
  }
}

function resolve(x: number, z: number, radius: number, segs: Seg[]) {
  for (let n = 0; n < 3; n++) {
    for (const s of segs) {
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const len2 = abx * abx + abz * abz || 1e-8;
      let t = ((x - s.ax) * abx + (z - s.az) * abz) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = s.ax + abx * t;
      const pz = s.az + abz * t;
      const dx = x - px;
      const dz = z - pz;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        if (d > 1e-5) {
          const push = (radius - d) / d;
          x += dx * push;
          z += dz * push;
        } else {
          x += radius;
        }
      }
    }
  }
  return { x, z };
}

export function startGame(
  renderer: THREE.WebGLRenderer,
  tex: GameTextures,
  input: Input,
  ambience: Ambience,
) {
  const sizeRenderer = () => {
    const box = viewPixels();
    const canvas = renderer.domElement;
    const w = Math.max(2, box.w || canvas.clientWidth || 0);
    const h = Math.max(2, box.h || canvas.clientHeight || 0);
    renderer.setPixelRatio(box.dpr);
    renderer.setSize(w, h, false);
    return { w, h };
  };
  sizeRenderer();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  try {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  } catch (err) {
    console.warn("shadows skipped", err);
    renderer.shadowMap.enabled = false;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe7e2da);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 40);
  const fit = () => {
    const { w, h } = sizeRenderer();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  fit();
  const room = createRoom(scene, renderer, tex);
  const actor = createActor(tex);
  actor.group.position.set(0.15, 0, 4);
  scene.add(actor.group);

  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  blob.raycast = () => {};
  scene.add(blob);

  const raycaster = new THREE.Raycaster();
  const focus = new THREE.Vector3(0.15, 1.3, 4);
  const desired = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  let camYaw = 0.42;
  let camPitch = 0.32;
  let camDist = 3.45;
  let snapCam = true;
  let vx = 0;
  let vz = 0;
  let vy = 0;
  let grounded = true;
  let crouchHeld = false;
  let lieHeld = false;
  let runOn = false;
  let crouchBlend = 0;
  let lieBlend = 0;
  let runBlend = 0;
  let gait = 0;
  let phase = 0;
  let air = 0;
  let land = 0;
  let antic = false;
  let anticT = 0;
  const pose: Pose = {
    time: 0,
    phase: 0,
    gait: 0,
    run: 0,
    crouch: 0,
    lie: 0,
    air: 0,
    stepLen: 0.4,
    stance: 0.62,
  };

  const ui = {
    hint: document.getElementById("hint"),
    stick: document.getElementById("stick"),
    knob: document.getElementById("knob"),
    context: document.getElementById("context") as HTMLButtonElement | null,
    girl: document.querySelector<HTMLButtonElement>('[data-act="girl"]'),
    guy: document.querySelector<HTMLButtonElement>('[data-act="guy"]'),
    run: document.querySelector<HTMLButtonElement>('[data-act="run"]'),
    crouch: document.querySelector<HTMLButtonElement>('[data-act="crouch"]'),
    lie: document.querySelector<HTMLButtonElement>('[data-act="lie"]'),
  };

  window.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("resize", fit);
  window.addEventListener("orientationchange", () => {
    window.setTimeout(fit, 80);
  });

  const state = (): StudioState => ({
    sex: actor.sex,
    x: actor.group.position.x,
    y: actor.group.position.y,
    z: actor.group.position.z,
    yaw: actor.group.rotation.y,
    speed: Math.hypot(vx, vz),
    gait,
    crouch: crouchHeld,
    lie: lieHeld,
    run: runOn,
    grounded,
    window: room.windowAmt,
    door: room.doorAmt,
    hipRoll: (actor.sex === "girl" ? actor.girl : actor.guy).hipRoll,
  });

  window.__studio = {
    ready: true,
    press: (action) => input.press(action),
    setInput: (v) => {
      input.forced = v;
    },
    teleport: (x, z, yaw) => {
      actor.group.position.x = x;
      actor.group.position.z = z;
      if (yaw !== undefined) actor.group.rotation.y = yaw;
      vx = 0;
      vz = 0;
    },
    setCamera: (yaw, pitch, dist) => {
      camYaw = yaw;
      camPitch = pitch;
      camDist = dist;
      snapCam = true;
    },
    state,
  };

  const placeCamera = (dt: number, snap: boolean) => {
    const cp = Math.cos(camPitch);
    const sp = Math.sin(camPitch);
    camDir.set(Math.sin(camYaw) * cp, sp, -Math.cos(camYaw) * cp);
    raycaster.set(focus, camDir);
    raycaster.far = camDist;
    const hits = raycaster.intersectObject(room.root, true);
    let used = camDist;
    const hit = hits.find((item) => item.distance > 0.25);
    if (hit && hit.distance < camDist) used = Math.max(0.55, hit.distance - 0.16);
    desired.copy(focus).addScaledVector(camDir, used);
    if (snap) camera.position.copy(desired);
    else camera.position.lerp(desired, 1 - Math.exp(-14 * dt));
    camera.lookAt(focus);
  };

  return {
    update(dt: number) {
      const step = Math.min(0.05, dt);
      const sample = input.consume();
      for (const edge of sample.edges) {
        if (edge === "jump") {
          if (lieHeld) lieHeld = false;
          else if (grounded && !antic) {
            antic = true;
            anticT = 0;
          }
        } else if (edge === "crouch") crouchHeld = !crouchHeld;
        else if (edge === "lie" && grounded) lieHeld = !lieHeld;
        else if (edge === "run") runOn = !runOn;
        else if (edge === "girl") actor.setSex("girl");
        else if (edge === "guy") actor.setSex("guy");
        else if (edge === "switch") actor.setSex(actor.sex === "girl" ? "guy" : "girl");
        else if (edge === "interact") {
          const near = room.probe(actor.group.position.x, actor.group.position.z);
          if (near?.kind === "door") {
            room.toggleDoor();
            ambience.click();
          } else if (near?.kind === "window") {
            room.toggleWindow();
            ambience.click();
          }
        }
      }
      if (sample.edges.length || input.mag > 0.15) ui.hint?.classList.add("hide");

      if (lieHeld && input.mag > 0.25) lieHeld = false;
      if (antic) {
        anticT += step;
        if (anticT >= 0.11) {
          antic = false;
          if (grounded) {
            vy = 4.65;
            grounded = false;
          }
        }
      }
      const anticVis = antic ? Math.sin((anticT / 0.11) * Math.PI) : 0;
      crouchBlend = THREE.MathUtils.damp(crouchBlend, crouchHeld && !lieHeld ? 1 : 0, 8, step);
      lieBlend = THREE.MathUtils.damp(lieBlend, lieHeld ? 1 : 0, 5.5, step);

      let runTarget = 0;
      if (!crouchHeld && !lieHeld && lieBlend < 0.25) {
        if ((runOn || input.runHeld || input.runLatch) && input.mag > 0.04) runTarget = 1;
        else runTarget = THREE.MathUtils.smoothstep(input.mag, 0.58, 0.96);
      }
      runBlend = THREE.MathUtils.damp(runBlend, runTarget, 6, step);

      const blocked = lieHeld || lieBlend > 0.35;
      const maxSp = crouchHeld ? 0.68 : THREE.MathUtils.lerp(1.42, 3.5, runBlend);
      const speed = blocked ? 0 : input.mag * maxSp * (grounded ? 1 : 0.65);
      const fX = -Math.sin(camYaw);
      const fZ = Math.cos(camYaw);
      const rX = Math.cos(camYaw);
      const rZ = Math.sin(camYaw);
      const wx = rX * input.moveX + fX * input.moveY;
      const wz = rZ * input.moveX + fZ * input.moveY;
      const wm = Math.hypot(wx, wz);
      const tx = wm > 1e-5 ? (wx / wm) * speed : 0;
      const tz = wm > 1e-5 ? (wz / wm) * speed : 0;
      const rate = input.mag > 0.05 && !blocked ? 7.2 : 9;
      vx = THREE.MathUtils.damp(vx, tx, rate, step);
      vz = THREE.MathUtils.damp(vz, tz, rate, step);
      if (!blocked && input.mag > 0.12 && wm > 1e-5) {
        const targetYaw = Math.atan2(wx, wz);
        let d = targetYaw - actor.group.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const turn = crouchHeld ? 7 : THREE.MathUtils.lerp(9, 5.5, runBlend);
        actor.group.rotation.y += d * (1 - Math.exp(-turn * step));
      }

      room.update(step);
      actor.group.position.x += vx * step;
      actor.group.position.z += vz * step;
      const hit = resolve(actor.group.position.x, actor.group.position.z, 0.27, room.segments());
      if (Math.abs(hit.x - actor.group.position.x) > 0.0001) vx *= 0.25;
      if (Math.abs(hit.z - actor.group.position.z) > 0.0001) vz *= 0.25;
      actor.group.position.x = hit.x;
      actor.group.position.z = hit.z;

      if (!grounded) {
        vy -= 16.5 * step;
        actor.group.position.y += vy * step;
        if (actor.group.position.y <= 0) {
          land = THREE.MathUtils.clamp(-vy / 5.5, 0.25, 1);
          actor.group.position.y = 0;
          vy = 0;
          grounded = true;
        }
      } else {
        actor.group.position.y = 0;
        land = Math.max(0, land - step * 3.2);
      }

      const horiz = Math.hypot(vx, vz);
      const stepLen = THREE.MathUtils.lerp(0.4, 0.6, runBlend) * (crouchBlend > 0.5 ? 0.7 : 1);
      const stance = THREE.MathUtils.lerp(0.62, 0.48, runBlend);
      if (horiz > 0.05 && lieBlend < 0.2) phase = (phase + ((horiz * stance) / stepLen) * step) % 1;
      const gaitTarget = blocked || horiz < 0.05 ? 0 : THREE.MathUtils.smoothstep(horiz, 0.08, 0.45);
      gait = THREE.MathUtils.damp(gait, gaitTarget, 8, step);
      air = THREE.MathUtils.damp(air, grounded ? 0 : 1, 9, step);
      const bend = Math.min(1, (lieBlend > 0.05 ? 0 : crouchBlend) + anticVis * 0.85 + land * 0.7);

      pose.time += step;
      pose.phase = phase;
      pose.gait = gait;
      pose.run = runBlend;
      pose.crouch = bend;
      pose.lie = lieBlend;
      pose.air = air;
      pose.stepLen = stepLen;
      pose.stance = stance;
      applyPose(actor.girl, actor.group, pose);
      applyPose(actor.guy, actor.group, pose);

      const active = actor.sex === "girl" ? actor.girl : actor.guy;
      const chest = active.bones.chest.getWorldPosition(desired);
      if (snapCam) focus.copy(chest);
      else focus.lerp(chest, 1 - Math.exp(-8 * step));
      focus.y += 0.06;
      placeCamera(step, snapCam);
      snapCam = false;

      blob.position.set(actor.group.position.x, 0.02, actor.group.position.z);
      blob.scale.setScalar(grounded ? 1 : 0.65);
      (blob.material as THREE.MeshBasicMaterial).opacity = grounded ? 0.2 : 0.06;
      ambience.setWind(room.windowAmt);

      camYaw -= sample.lookDX * 0.0052;
      camPitch = THREE.MathUtils.clamp(camPitch - sample.lookDY * 0.0042, -0.18, 1.02);
      camDist = THREE.MathUtils.clamp(camDist * sample.pinch, 1.7, 6.2);

      if (ui.stick && ui.knob) {
        if (input.stick.active) {
          ui.stick.style.left = `${input.stick.baseX - 59}px`;
          ui.stick.style.top = `${input.stick.baseY - 59}px`;
          ui.stick.style.bottom = "auto";
        } else {
          ui.stick.style.left = "";
          ui.stick.style.top = "";
          ui.stick.style.bottom = "";
        }
        ui.knob.style.transform = `translate(${input.stick.knobX}px, ${input.stick.knobY}px)`;
      }
      ui.girl?.setAttribute("aria-selected", actor.sex === "girl" ? "true" : "false");
      ui.guy?.setAttribute("aria-selected", actor.sex === "guy" ? "true" : "false");
      ui.run?.setAttribute("aria-pressed", runOn ? "true" : "false");
      ui.crouch?.setAttribute("aria-pressed", crouchHeld ? "true" : "false");
      ui.lie?.setAttribute("aria-pressed", lieHeld ? "true" : "false");
      if (ui.context) {
        const near = room.probe(actor.group.position.x, actor.group.position.z);
        if (!near) ui.context.hidden = true;
        else {
          ui.context.hidden = false;
          const open = near.kind === "door" ? room.doorTarget : room.windowTarget;
          ui.context.textContent = near.kind === "door"
            ? (open ? "Закрыть дверь" : "Открыть дверь")
            : (open ? "Закрыть окно" : "Открыть окно");
        }
      }

      renderer.render(scene, camera);
    },
  };
}

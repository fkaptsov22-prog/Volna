import "./style.css";
import * as THREE from "three";
import { createAmbience } from "./game/audio";
import { viewPixels } from "./game/device";
import { startGame } from "./game/game";
import { Input } from "./game/input";
import { loadTextures } from "./game/textures";

const boot = document.getElementById("boot");
const bootTitle = document.getElementById("boot-title");
const bootDetail = document.getElementById("boot-detail");
const bootRetry = document.getElementById("boot-retry");

let failed = false;
let stopLoop = false;

function fail(stage: string, err: unknown) {
  if (failed) return;
  failed = true;
  stopLoop = true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (bootTitle) bootTitle.textContent = "Не удалось запустить 3D";
  if (bootDetail) {
    bootDetail.hidden = false;
    bootDetail.textContent = message ? `${stage}: ${message}` : stage;
  }
  if (bootRetry instanceof HTMLButtonElement) bootRetry.hidden = false;
  boot?.classList.remove("gone");
  console.error(stage, err);
}

function primeCanvas(canvas: HTMLCanvasElement) {
  const box = viewPixels();
  canvas.width = Math.max(2, Math.floor(box.w || canvas.clientWidth || 2));
  canvas.height = Math.max(2, Math.floor(box.h || canvas.clientHeight || 2));
}

function replaceCanvas(canvas: HTMLCanvasElement) {
  const next = document.createElement("canvas");
  next.id = "view";
  canvas.replaceWith(next);
  return next;
}

function createRenderer(initial: HTMLCanvasElement) {
  const presets: WebGLContextAttributes[] = [
    {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
      premultipliedAlpha: true,
    },
    {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
      premultipliedAlpha: true,
    },
    {
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      failIfMajorPerformanceCaveat: false,
      premultipliedAlpha: true,
    },
  ];
  let canvas = initial;
  const reasons: string[] = [];
  for (const attrs of presets) {
    primeCanvas(canvas);
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", attrs);
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : "webgl2 throw");
      gl = null;
    }
    if (gl && !gl.isContextLost()) {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl,
        antialias: Boolean(attrs.antialias),
        alpha: Boolean(attrs.alpha),
        stencil: Boolean(attrs.stencil),
        powerPreference: "default",
      });
      return renderer;
    }
    reasons.push(attrs.antialias ? "antialias" : "plain");
    canvas = replaceCanvas(canvas);
  }
  throw new Error(`WebGL2 unavailable (${reasons.join(", ")})`);
}

async function waitForViewport(canvas: HTMLCanvasElement) {
  for (let i = 0; i < 40; i++) {
    const box = viewPixels();
    if (box.w >= 2 && box.h >= 2) return;
    if (canvas.clientWidth >= 2 && canvas.clientHeight >= 2) return;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
      window.setTimeout(resolve, 48);
    });
  }
}

async function main() {
  let canvas = document.getElementById("view");
  if (!(canvas instanceof HTMLCanvasElement) || !boot) {
    fail("markup", new Error("missing canvas"));
    return;
  }
  try {
    await waitForViewport(canvas);
  } catch (err) {
    fail("layout", err);
    return;
  }

  let renderer: THREE.WebGLRenderer;
  try {
    canvas = document.getElementById("view");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing canvas");
    renderer = createRenderer(canvas);
  } catch (err) {
    fail("webgl", err);
    return;
  }
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    fail("webgl", new Error("context lost"));
  });

  let tex;
  try {
    tex = await loadTextures();
  } catch (err) {
    fail("textures", err);
    return;
  }

  try {
    const input = new Input();
    const ambience = createAmbience();
    window.addEventListener("pointerdown", () => ambience.unlock(), true);
    window.addEventListener("keydown", () => ambience.unlock());
    window.addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });
    const game = startGame(renderer, tex, input, ambience);
    boot.classList.add("gone");
    let last = performance.now();
    const frame = (now: number) => {
      if (stopLoop) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      try {
        game.update(dt);
      } catch (err) {
        if (renderer.shadowMap.enabled) {
          console.warn("render retry without shadows", err);
          renderer.shadowMap.enabled = false;
          try {
            game.update(dt);
            requestAnimationFrame(frame);
            return;
          } catch (err2) {
            fail("render", err2);
            return;
          }
        }
        fail("render", err);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {});
    }
  } catch (err) {
    fail("scene", err);
  }
}

bootRetry?.addEventListener("click", () => {
  window.location.reload();
});

main().catch((err) => fail("start", err));

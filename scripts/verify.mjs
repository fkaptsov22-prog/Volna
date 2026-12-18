import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";

const OUT = "/opt/cursor/artifacts";
const PAGE = process.env.STUDIO_URL || "http://127.0.0.1:5173/";
await mkdir(OUT, { recursive: true });

const errors = [];
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
  ],
});

function noise(text) {
  return /favicon|Download the React DevTools|\.map(\b|$)|ERR_BLOCKED_BY_CLIENT/i.test(text);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function tap(page, selector) {
  const box = await page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, hidden: el.hidden };
  });
  if (box.hidden) throw new Error(`${selector} is hidden`);
  await page.mouse.click(box.x, box.y);
  await wait(90);
}

async function wait(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

const page = await browser.newPage();
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") {
    const text = msg.text();
    if (!noise(text)) errors.push(`console: ${text}`);
  }
});

try {
  await page.setUserAgent(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  );
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(PAGE, { waitUntil: "networkidle0", timeout: 30000 });
  await page.waitForFunction(() => window.__studio && window.__studio.ready, { timeout: 20000 });
  const boot = await page.$eval("#boot-title", (el) => el.textContent || "");
  if (boot.includes("Не удалось")) throw new Error(boot);
  const buffer = await page.evaluate(() => {
    const view = document.getElementById("view");
    return {
      dpr: window.devicePixelRatio,
      width: view.width,
      height: view.height,
      clientWidth: view.clientWidth,
      clientHeight: view.clientHeight,
    };
  });
  if (buffer.clientWidth < 300 || buffer.clientHeight < 700) throw new Error(`viewport ${buffer.clientWidth}x${buffer.clientHeight}`);
  if (buffer.dpr < 2.5) throw new Error(`expected emulated dpr 3, got ${buffer.dpr}`);
  if (buffer.width > buffer.clientWidth * 2.05) throw new Error(`dpr cap failed ${buffer.width}/${buffer.clientWidth}`);
  if (buffer.width < buffer.clientWidth * 1.5) throw new Error(`buffer too small ${buffer.width}`);
  await wait(400);
  await shot(page, "studio-portrait-idle");

  await page.evaluate(() => window.__studio.setCamera(Math.PI, 0.24, 2.55));
  await wait(350);
  await shot(page, "studio-portrait-face");
  await page.evaluate(() => window.__studio.setCamera(0.42, 0.32, 3.45));
  await wait(200);

  const z0 = await page.evaluate(() => window.__studio.state().z);
  await page.keyboard.down("KeyW");
  await page.waitForFunction((start) => window.__studio.state().z > start + 0.12, { timeout: 8000 }, z0);
  const rollA = await page.evaluate(() => window.__studio.state().hipRoll);
  await page.waitForFunction((roll) => Math.abs(window.__studio.state().hipRoll - roll) > 0.008, { timeout: 8000 }, rollA);
  const mid = await page.evaluate(() => window.__studio.state());
  await page.keyboard.up("KeyW");
  if (mid.z < z0 + 0.12) throw new Error(`walk failed z ${z0} -> ${mid.z}`);
  await shot(page, "studio-portrait-walk");

  const beforeStick = await page.evaluate(() => window.__studio.state().z);
  await page.mouse.move(90, 720);
  await page.mouse.down();
  await page.mouse.move(90, 640);
  await page.waitForFunction((start) => window.__studio.state().z > start + 0.06, { timeout: 8000 }, beforeStick);
  await page.mouse.up();

  await tap(page, '[data-act="run"]');
  await page.keyboard.down("KeyW");
  await page.waitForFunction(() => {
    const s = window.__studio.state();
    return s.run && s.speed > 1.55;
  }, { timeout: 8000 });
  await page.keyboard.up("KeyW");
  await tap(page, '[data-act="run"]');

  await tap(page, '[data-act="crouch"]');
  await wait(350);
  if (!(await page.evaluate(() => window.__studio.state().crouch))) throw new Error("crouch did not toggle");
  await shot(page, "studio-portrait-crouch");
  await tap(page, '[data-act="crouch"]');
  await wait(250);

  await tap(page, '[data-act="lie"]');
  await wait(700);
  if (!(await page.evaluate(() => window.__studio.state().lie))) throw new Error("lie did not toggle");
  await shot(page, "studio-portrait-lie");
  await tap(page, '[data-act="lie"]');
  await wait(650);
  if (await page.evaluate(() => window.__studio.state().lie)) throw new Error("lie did not release");

  await tap(page, '[data-act="jump"]');
  await page.waitForFunction(() => {
    const s = window.__studio.state();
    return !s.grounded || s.y > 0.12;
  }, { timeout: 8000 });
  await shot(page, "studio-portrait-jump");
  await wait(1100);

  await tap(page, '[data-act="guy"]');
  await wait(250);
  if ((await page.evaluate(() => window.__studio.state().sex)) !== "guy") throw new Error("guy switch");
  await page.evaluate(() => window.__studio.setCamera(Math.PI, 0.24, 2.7));
  await wait(300);
  await shot(page, "studio-portrait-guy");
  await tap(page, '[data-act="girl"]');
  await wait(200);
  if ((await page.evaluate(() => window.__studio.state().sex)) !== "girl") throw new Error("girl switch");

  await page.evaluate(() => {
    window.__studio.teleport(-1.7, 2.0, 0);
    window.__studio.setCamera(0.15, 0.28, 3.2);
  });
  await page.waitForFunction(() => !document.getElementById("context").hidden, { timeout: 5000 });
  await tap(page, "#context");
  await page.waitForFunction(() => window.__studio.state().window > 0.35, { timeout: 8000 });
  await shot(page, "studio-portrait-window");

  await page.evaluate(() => {
    window.__studio.teleport(1.5, 7.15, 0);
    window.__studio.setCamera(0.2, 0.35, 3.3);
  });
  await page.waitForFunction(
    () => document.getElementById("context").textContent.includes("дверь"),
    { timeout: 5000 },
  );
  await tap(page, "#context");
  await page.waitForFunction(() => window.__studio.state().door > 0.35, { timeout: 8000 });
  await shot(page, "studio-portrait-door");

  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    window.__studio.teleport(0.2, 3.8, 0);
    window.__studio.setCamera(0.45, 0.3, 4.2);
  });
  await wait(400);
  await shot(page, "studio-desktop");
  await tap(page, '[data-act="guy"]');
  await wait(200);
  if ((await page.evaluate(() => window.__studio.state().sex)) !== "guy") throw new Error("desktop switch");
  const width = await page.evaluate(() => document.getElementById("view").width);
  if (width < 1000) throw new Error(`desktop canvas ${width}`);
} finally {
  console.log(JSON.stringify({ errors }, null, 2));
  await browser.close();
}

if (errors.length) {
  console.error(`verification failed with ${errors.length} error(s)`);
  process.exit(1);
}
console.log("verification ok");

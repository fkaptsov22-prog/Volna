export type Action = "jump" | "crouch" | "lie" | "run" | "interact" | "girl" | "guy" | "switch";

export interface StickVis {
  active: boolean;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
}

interface PointerRec {
  x: number;
  y: number;
  zone: "stick" | "look";
  sx: number;
  sy: number;
}

export class Input {
  moveX = 0;
  moveY = 0;
  mag = 0;
  runHeld = false;
  runLatch = false;
  lookDX = 0;
  lookDY = 0;
  pinch = 1;
  stick: StickVis = { active: false, baseX: 0, baseY: 0, knobX: 0, knobY: 0 };
  forced: { x: number; y: number; run?: boolean } | null = null;

  private keys = new Set<string>();
  private pointers = new Map<number, PointerRec>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private edges: Action[] = [];
  private lastPinch = 0;

  constructor() {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === "Space") this.edges.push("jump");
      if (e.code === "KeyC") this.edges.push("crouch");
      if (e.code === "KeyX") this.edges.push("lie");
      if (e.code === "KeyE") this.edges.push("interact");
      if (e.code === "Tab") this.edges.push("switch");
      if (e.code === "KeyR") this.edges.push("run");
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
    window.addEventListener("pointerdown", (e) => this.onDown(e));
    window.addEventListener("pointermove", (e) => this.onMove(e));
    window.addEventListener("pointerup", (e) => this.onUp(e));
    window.addEventListener("pointercancel", (e) => this.onUp(e));
    window.addEventListener("wheel", (e) => {
      this.pinch *= e.deltaY > 0 ? 1.06 : 0.94;
    }, { passive: true });
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    document.querySelectorAll<HTMLButtonElement>("#hud button").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        e.preventDefault();
        const act = btn.dataset.act as Action | undefined;
        if (act) this.edges.push(act);
      });
    });
  }

  press(action: Action) {
    this.edges.push(action);
  }

  consume() {
    const edges = this.edges;
    this.edges = [];
    const lookDX = this.lookDX;
    const lookDY = this.lookDY;
    const pinch = this.pinch;
    this.lookDX = 0;
    this.lookDY = 0;
    this.pinch = 1;
    this.sampleMove();
    return { edges, lookDX, lookDY, pinch };
  }

  private sampleMove() {
    let x = 0;
    let y = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y -= 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.stickId !== null) {
      const p = this.pointers.get(this.stickId);
      if (p) {
        const dx = p.x - this.stickOrigin.x;
        const dy = p.y - this.stickOrigin.y;
        const maxR = 56;
        const len = Math.hypot(dx, dy) || 1;
        const c = Math.min(len, maxR);
        x += (dx / len) * (c / maxR);
        y += -(dy / len) * (c / maxR);
        this.stick.knobX = (dx / len) * c;
        this.stick.knobY = (dy / len) * c;
      }
    }
    if (this.forced) {
      x = this.forced.x;
      y = this.forced.y;
      this.runLatch = !!this.forced.run;
    } else {
      this.runLatch = false;
    }
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    this.moveX = x;
    this.moveY = y;
    this.mag = Math.min(1, m);
    this.runHeld = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
  }

  private onDown(e: PointerEvent) {
    const target = e.target;
    if (target instanceof Element && target.closest("button")) return;
    const zone = this.zoneFor(e.clientX, e.clientY);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, zone, sx: e.clientX, sy: e.clientY });
    if (zone === "stick" && this.stickId === null) {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.stick.active = true;
      this.stick.baseX = e.clientX;
      this.stick.baseY = e.clientY;
      this.stick.knobX = 0;
      this.stick.knobY = 0;
    }
  }

  private onMove(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    const looks = [...this.pointers.values()].filter((q) => q.zone === "look");
    if (looks.length >= 2) {
      const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y);
      if (this.lastPinch > 0) this.pinch *= this.lastPinch / d;
      this.lastPinch = d;
      return;
    }
    this.lastPinch = 0;
    if (p.zone === "look") {
      this.lookDX += dx;
      this.lookDY += dy;
    }
  }

  private onUp(e: PointerEvent) {
    this.pointers.delete(e.pointerId);
    if (this.stickId === e.pointerId) {
      this.stickId = null;
      this.stick.active = false;
      this.stick.knobX = 0;
      this.stick.knobY = 0;
    }
    if ([...this.pointers.values()].filter((q) => q.zone === "look").length < 2) this.lastPinch = 0;
  }

  private zoneFor(x: number, y: number) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (x < w * 0.46 && y > h * 0.36) return "stick" as const;
    return "look" as const;
  }
}

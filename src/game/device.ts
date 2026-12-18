export function isCompactView() {
  const box = viewPixels();
  const shortSide = Math.min(box.w || 1200, box.h || 1200);
  return shortSide < 820;
}

export function isIOS() {
  const ua = navigator.userAgent || "";
  if (/iP(hone|ad|od)/.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function viewPixels() {
  const vv = window.visualViewport;
  const w = Math.max(0, Math.round(vv?.width || window.innerWidth || 0));
  const h = Math.max(0, Math.round(vv?.height || window.innerHeight || 0));
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const longest = Math.max(w, h, 1) * dpr;
  if (longest > 1600) dpr = Math.max(1, 1600 / Math.max(w, h, 1));
  return { w, h, dpr };
}

export function assetUrl(file: string) {
  const base = import.meta.env.BASE_URL || "/";
  return `${base}${file.replace(/^\//, "")}`;
}

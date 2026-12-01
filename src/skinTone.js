import { sampleLUT } from "./engine.js";

// Display-referred Rec.709 Y'CbCr, full range; no studio-range offsets.
export function toChroma([r, g, b]) {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [(b - y) / 1.8556, (r - y) / 1.5748];
}
// Approximate warm-skin hue reference: 123° counterclockwise from +Cb.
// A guide only, not a target for every complexion or lighting situation.
export const SKIN_ANGLE = (123 * Math.PI) / 180;
export function vectorPoint(chroma, size = 400) {
  return [
    size / 2 + chroma[0] * size * 0.88,
    size / 2 - chroma[1] * size * 0.88,
  ];
}
export function skinReading(rgb) {
  const [cb, cr] = toChroma(rgb),
    chroma = Math.hypot(cb, cr);
  const angle = Math.atan2(cr, cb);
  const delta = ((((angle - SKIN_ANGLE) * 180) / Math.PI + 540) % 360) - 180;
  return { chroma, delta, reliable: chroma >= 0.015 };
}
// The canvas element uses object-fit:contain. Selection must exclude its bars.
export function imageBounds(rect, width, height) {
  const scale = Math.min(rect.width / width, rect.height / height);
  const w = width * scale,
    h = height * scale;
  return {
    left: rect.left + (rect.width - w) / 2,
    top: rect.top + (rect.height - h) / 2,
    width: w,
    height: h,
  };
}
export function selectionBox(a, b) {
  const clamp = (v) => Math.max(0, Math.min(1, v));
  return {
    x: clamp(Math.min(a.x, b.x)),
    y: clamp(Math.min(a.y, b.y)),
    width: clamp(Math.max(a.x, b.x)) - clamp(Math.min(a.x, b.x)),
    height: clamp(Math.max(a.y, b.y)) - clamp(Math.min(a.y, b.y)),
  };
}
// Grade each sampled pixel BEFORE averaging: a LUT is generally nonlinear.
export function averagePatch(pixels, lut) {
  if (!pixels.length || !lut) return null;
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const c = sampleLUT(lut.data, lut.size, [
      pixels[i] / 255,
      pixels[i + 1] / 255,
      pixels[i + 2] / 255,
    ]);
    c.forEach((v, k) => (sum[k] += v));
  }
  return sum.map((v) => v / (pixels.length / 4));
}

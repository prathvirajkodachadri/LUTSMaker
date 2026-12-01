import test from "node:test";
import assert from "node:assert/strict";
import {
  toChroma,
  vectorPoint,
  SKIN_ANGLE,
  skinReading,
  imageBounds,
  selectionBox,
  averagePatch,
} from "../src/skinTone.js";
import { defaultGrade, generateLUT, sampleLUT } from "../src/engine.js";
const near = (a, b) =>
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} ≠ ${b}`));
test("Rec.709 neutral axis, primary targets and screen orientation use one mapping", () => {
  for (const c of [0, 0.2, 0.5, 1]) near(toChroma([c, c, c]), [0, 0]);
  near(toChroma([1, 0, 0]), [-0.2126 / 1.8556, 0.5]);
  near(toChroma([0, 0, 1]), [0.5, -0.0722 / 1.5748]);
  near(vectorPoint([0, 0]), [200, 200]);
  const warm = vectorPoint(toChroma([0.7, 0.45, 0.32]));
  assert.ok(warm[0] < 200 && warm[1] < 200);
  const line = vectorPoint([
    Math.cos(SKIN_ANGLE) * 0.5,
    Math.sin(SKIN_ANGLE) * 0.5,
  ]);
  assert.ok(line[0] < 200 && line[1] < 200);
});
test("skin reference is hue-only, weak chroma flagged, angle wraps safely", () => {
  assert.equal(skinReading([0.5, 0.5, 0.5]).reliable, false);
  const c = [0.7, 0.45, 0.32],
    d = c.map((v) => v * 0.5);
  assert.ok(Math.abs(skinReading(c).delta - skinReading(d).delta) < 1e-6);
  for (const rgb of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ])
    assert.ok(Math.abs(skinReading(rgb).delta) <= 180);
});
test("selection accounts for portrait/landscape letterboxing and reverse drags", () => {
  assert.deepEqual(
    imageBounds({ left: 10, top: 20, width: 400, height: 400 }, 1600, 800),
    { left: 10, top: 120, width: 400, height: 200 },
  );
  assert.deepEqual(
    imageBounds({ left: 0, top: 0, width: 400, height: 200 }, 100, 200),
    { left: 150, top: 0, width: 100, height: 200 },
  );
  assert.deepEqual(selectionBox({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.3 }), {
    x: 0.2,
    y: 0.3,
    width: 0.6000000000000001,
    height: 0.6000000000000001,
  });
  assert.deepEqual(selectionBox({ x: -1, y: -1 }, { x: 2, y: 2 }), {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  });
});
test("sample averages graded pixels, not grade of average; no mutation or export effect", () => {
  const g = defaultGrade();
  g.contrast = 40;
  g.hsl.orange.hue = 35;
  const lut = { data: generateLUT(g, 17), size: 17 },
    before = lut.data.slice();
  const pixels = new Uint8ClampedArray([230, 130, 60, 255, 40, 60, 90, 255]);
  const a = sampleLUT(lut.data, 17, [230 / 255, 130 / 255, 60 / 255]),
    b = sampleLUT(lut.data, 17, [40 / 255, 60 / 255, 90 / 255]);
  near(
    averagePatch(pixels, lut),
    a.map((v, i) => (v + b[i]) / 2),
  );
  assert.deepEqual(lut.data, before);
  assert.equal(averagePatch([], lut), null);
  assert.equal(averagePatch(pixels, null), null);
});

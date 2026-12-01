import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HSL_RANGES,
  defaultHSL,
  normalizeHSL,
  createHSLTransform,
  rgbToHsl,
  hslToRgb,
} from "../src/hsl.js";
import {
  defaultGrade,
  compileGrade,
  generateLUT,
  sampleLUT,
  cubeText,
} from "../src/engine.js";
const near = (a, b, t = 1e-6) =>
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < t, `${v} != ${b[i]}`));

test("HSL conversions round-trip neutrals, primaries and arbitrary RGB", () => {
  for (const rgb of [
    [0, 0, 0],
    [1, 1, 1],
    [0.4, 0.4, 0.4],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.1, 0.43, 0.87],
    [0.8, 0.34, 0.12],
  ])
    near(hslToRgb(rgbToHsl(rgb)), rgb);
});
test("neutral or missing HSL is a true no-op and old projects retain their grade", () => {
  assert.equal(createHSLTransform(defaultHSL()), null);
  assert.equal(createHSLTransform(undefined), null);
  const old = defaultGrade();
  delete old.hsl;
  near(
    compileGrade(old)(0.12, 0.45, 0.73),
    compileGrade(defaultGrade())(0.12, 0.45, 0.73),
  );
  const a = defaultHSL(),
    b = defaultHSL();
  a.red.hue = 20;
  assert.equal(b.red.hue, 0);
  assert.equal(a.orange.hue, 0);
});
test("partial and malformed saved HSL values restore safely", () => {
  const restored = normalizeHSL({
    red: { hue: 300, saturation: NaN, lightness: -1000 },
    orange: { saturation: 30 },
  });
  assert.deepEqual(restored.red, { hue: 100, saturation: 0, lightness: -100 });
  assert.deepEqual(restored.orange, { hue: 0, saturation: 30, lightness: 0 });
  assert.deepEqual(restored.blue, { hue: 0, saturation: 0, lightness: 0 });
});
test("all eight bands have independent working hue, saturation and lightness controls", () => {
  for (const band of HSL_RANGES)
    for (const key of ["hue", "saturation", "lightness"]) {
      const hsl = defaultHSL();
      hsl[band.id][key] = 40;
      const grade = { ...defaultGrade(), hsl },
        rgb = hslToRgb([band.hue, 0.65, 0.43]);
      const result = compileGrade(grade)(...rgb);
      assert.ok(
        result.some((v, i) => Math.abs(v - rgb[i]) > 0.01),
        `${band.id} ${key} should change its range`,
      );
      const unrelated = hslToRgb([(band.hue + 180) % 360, 0.65, 0.43]);
      near(compileGrade(grade)(...unrelated), unrelated);
    }
});
test("red saturation -100 removes red chroma without desaturating blue", () => {
  const g = defaultGrade();
  g.hsl.red.saturation = -100;
  near(compileGrade(g)(1, 0, 0), [0.5, 0.5, 0.5]);
  near(compileGrade(g)(0, 0, 1), [0, 0, 1]);
});
test("selective HSL preserves exact gray, white and black pixels", () => {
  const hsl = defaultHSL();
  hsl.red = { hue: 100, saturation: 100, lightness: 100 };
  hsl.blue = { hue: -100, saturation: -100, lightness: -100 };
  const f = compileGrade({ ...defaultGrade(), hsl });
  for (const gray of [0, 0.05, 0.25, 0.5, 0.83, 1])
    near(f(gray, gray, gray), [gray, gray, gray]);
});
test("colour selection blends smoothly across every seam including red wraparound", () => {
  const hsl = defaultHSL();
  HSL_RANGES.forEach(
    (b, i) =>
      (hsl[b.id] = {
        hue: i % 2 ? 80 : -60,
        saturation: i % 2 ? -50 : 40,
        lightness: i % 2 ? 25 : -20,
      }),
  );
  const f = createHSLTransform(hsl);
  for (const { hue } of HSL_RANGES)
    near(
      f(hslToRgb([hue - 1e-5, 0.7, 0.45])),
      f(hslToRgb([hue + 1e-5, 0.7, 0.45])),
      1e-5,
    );
});
for (const size of [17, 33, 65])
  test(`${size}³ selective HSL exports the same sampled transform as the preview`, () => {
    const g = defaultGrade();
    g.hsl.orange = { hue: 28, saturation: -30, lightness: 12 };
    g.hsl.blue = { hue: -18, saturation: 25, lightness: -20 };
    const data = generateLUT(g, size),
      f = compileGrade(g);
    const rows = cubeText(data, size, "Selective HSL")
      .split("\n")
      .filter((l) => /^\d/.test(l));
    const parsed = new Float32Array(data.length);
    rows.forEach((line, i) =>
      parsed.set([...line.split(" ").map(Number), 1], i * 4),
    );
    for (const rgb of [
      [0.83, 0.34, 0.12],
      [0.1, 0.4, 0.8],
      [0.74, 0.6, 0.4],
      [0, 0, 0],
      [1, 1, 1],
    ])
      near(sampleLUT(data, size, rgb), sampleLUT(parsed, size, rgb), 1e-7);
    for (const idx of [0, Math.floor(size / 3), size - 1]) {
      const rgb = [idx / (size - 1), Math.floor(size / 2) / (size - 1), 1];
      near(sampleLUT(data, size, rgb), f(...rgb));
    }
    assert.ok(data.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
  });

test("interpolated LUTs do not tint off-grid grays under extreme selective HSL", () => {
  const g = defaultGrade();
  g.hsl.red = { hue: 100, saturation: 100, lightness: 100 };
  for (const size of [17, 33, 65]) {
    const data = generateLUT(g, size);
    for (const gray of [0.03, 0.14, 0.37, 0.51, 0.73, 0.99])
      near(sampleLUT(data, size, [gray, gray, gray]), [gray, gray, gray]);
  }
});

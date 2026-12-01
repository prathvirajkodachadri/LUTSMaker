import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultGrade,
  compileGrade,
  generateLUT,
  sampleLUT,
  cubeText,
  curveAt,
  PRESETS,
} from "../src/engine.js";
const near = (a, b, tolerance = 1e-6) =>
  a.forEach((v, i) =>
    assert.ok(Math.abs(v - b[i]) < tolerance, `${v} ≠ ${b[i]}`),
  );
const probes = [
  [0.12, 0.3, 0.64],
  [0.7, 0.2, 0.45],
  [0.9, 0.7, 0.6],
  [0.08, 0.05, 0.1],
];
test("neutral transform is identity, including endpoints", () => {
  const transform = compileGrade(defaultGrade());
  [...probes, [0, 0, 0], [1, 1, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(
    (c) => near(transform(...c), c),
  );
});
for (const size of [17, 33, 65])
  test(`${size}³ lattice has correct dimensions, identity values and red-fastest ordering`, () => {
    const data = generateLUT(defaultGrade(), size);
    assert.equal(data.length, size ** 3 * 4);
    near(Array.from(data.slice(0, 3)), [0, 0, 0]);
    near(Array.from(data.slice(4, 7)), [1 / (size - 1), 0, 0]);
    near(Array.from(data.slice(size * 4, size * 4 + 3)), [
      0,
      1 / (size - 1),
      0,
    ]);
    near(Array.from(data.slice(size * size * 4, size * size * 4 + 3)), [
      0,
      0,
      1 / (size - 1),
    ]);
    probes.forEach((c) => near(sampleLUT(data, size, c), c));
    const text = cubeText(data, size, 'Test "look"\nTITLE "invalid"');
    assert.match(text, new RegExp(`LUT_3D_SIZE ${size}`));
    assert.equal(text.match(/^TITLE /gm).length, 1);
    const rows = text.split("\n").filter((l) => /^\d/.test(l));
    assert.equal(rows.length, size ** 3);
    assert.equal(rows[0], "0.0000000 0.0000000 0.0000000");
    assert.equal(rows.at(-1), "1.0000000 1.0000000 1.0000000");
  });
test("every scalar adjustment affects colour", () => {
  const base = defaultGrade();
  for (const [key, value] of Object.entries(base)) {
    if (typeof value !== "number") continue;
    const offset = [
      "gamma",
      "gain",
      "red",
      "green",
      "blue",
      "contrast",
      "saturation",
    ].includes(key)
      ? 0.25
      : ["lift", "offset"].includes(key)
        ? 0.1
        : 15;
    const transform = compileGrade({ ...base, [key]: value + offset });
    assert.ok(
      probes.some((c) =>
        transform(...c).some((v, i) => Math.abs(v - c[i]) > 1e-4),
      ),
      `${key} did not change the image`,
    );
  }
});
test("all four wheels affect colour", () => {
  for (const key of ["lift", "gamma", "gain", "offset"]) {
    const g = defaultGrade();
    g.wheels[key] = [0.25, -0.25];
    assert.ok(
      probes.some((c) =>
        compileGrade(g)(...c).some((v, i) => Math.abs(v - c[i]) > 0.001),
      ),
      key,
    );
  }
});
test("master and individual curves affect their intended channels", () => {
  assert.equal(
    curveAt(
      [
        [0, 0],
        [0.5, 0.7],
        [1, 1],
      ],
      0.25,
    ),
    0.35,
  );
  for (const key of ["rgb", "red", "green", "blue"]) {
    const g = defaultGrade();
    g.curves[key][2] = [0.5, 0.7];
    const result = compileGrade(g)(0.5, 0.5, 0.5);
    near(
      result,
      key === "rgb"
        ? [0.7, 0.7, 0.7]
        : ["red", "green", "blue"].map((c) => (c === key ? 0.7 : 0.5)),
    );
  }
});
test("preview lattice and serialized export sample identically", () => {
  for (const preset of PRESETS) {
    const grade = { ...defaultGrade(), ...preset.values },
      data = generateLUT(grade, 33);
    const rows = cubeText(data, 33, preset.name)
      .split("\n")
      .filter((l) => /^\d/.test(l))
      .map((l) => [...l.split(" ").map(Number), 1]);
    const parsed = Float32Array.from(rows.flat());
    probes.forEach((c) =>
      near(sampleLUT(data, 33, c), sampleLUT(parsed, 33, c), 1e-7),
    );
    for (let b = 0; b < 33; b += 8)
      for (let g = 0; g < 33; g += 8)
        for (let r = 0; r < 33; r += 8) {
          const c = [r / 32, g / 32, b / 32];
          near(sampleLUT(data, 33, c), compileGrade(grade)(...c));
        }
  }
});
test("extreme grades always produce finite, in-range LUT entries", () => {
  const g = {
    ...defaultGrade(),
    exposure: 3,
    temperature: -100,
    tint: 100,
    contrast: 1.5,
    saturation: 2,
    gamma: 0.5,
    shadows: -100,
    highlights: 100,
    hue: 180,
    vibrance: 100,
    lift: -0.2,
  };
  const data = generateLUT(g, 17);
  assert.ok(data.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
});
test("invalid resolution is rejected", () =>
  assert.throws(() => generateLUT(defaultGrade(), 32), /LUT size/));

import { defaultHSL, createHSLTransform } from "./hsl.js";
// Display-referred, full-range RGB grading. The preview and export use this exact transform.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const identityCurve = () => [
  [0, 0],
  [0.25, 0.25],
  [0.5, 0.5],
  [0.75, 0.75],
  [1, 1],
];
export function defaultGrade() {
  return {
    exposure: 0,
    brightness: 0,
    contrast: 1,
    saturation: 1,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    gamma: 1,
    lift: 0,
    gain: 1,
    offset: 0,
    red: 1,
    green: 1,
    blue: 1,
    hue: 0,
    vibrance: 0,
    luminance: 0,
    hsl: defaultHSL(),
    wheels: { lift: [0, 0], gamma: [0, 0], gain: [0, 0], offset: [0, 0] },
    curves: {
      rgb: identityCurve(),
      red: identityCurve(),
      green: identityCurve(),
      blue: identityCurve(),
    },
  };
}
export const PRESETS = [
  {
    id: "original",
    name: "Clean slate",
    subtitle: "Your starting point",
    values: {},
  },
  {
    id: "alpine",
    name: "Alpine teal",
    subtitle: "Cool shadows · warm light",
    values: {
      temperature: 8,
      contrast: 1.12,
      saturation: 0.88,
      highlights: -12,
      shadows: 5,
      wheels: {
        lift: [-0.12, 0.06],
        gamma: [0, 0],
        gain: [0.07, -0.02],
        offset: [0, 0],
      },
    },
  },
  {
    id: "golden",
    name: "Golden hour",
    subtitle: "Soft, sun-kissed warmth",
    values: {
      temperature: 25,
      tint: 4,
      contrast: 0.94,
      saturation: 1.08,
      shadows: 9,
      highlights: -10,
    },
  },
  {
    id: "noir",
    name: "Silver screen",
    subtitle: "Timeless monochrome",
    values: { saturation: 0, contrast: 1.25, blacks: -6, highlights: -8 },
  },
  {
    id: "muted",
    name: "Faded film",
    subtitle: "Quiet tones · lifted blacks",
    values: {
      contrast: 0.9,
      saturation: 0.72,
      lift: 0.045,
      temperature: 5,
      gain: 0.95,
    },
  },
];
export function curveAt(points, value) {
  const x = clamp(value);
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) {
      const a = points[i - 1],
        b = points[i];
      return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1));
    }
  }
  return points.at(-1)[1];
}
function balance([x, y]) {
  return [x * 0.22 - y * 0.11, y * 0.16, -x * 0.22 - y * 0.11];
}
export function compileGrade(g) {
  const selectiveHSL = createHSLTransform(g.hsl);
  const wheels = Object.fromEntries(
    Object.entries(g.wheels).map(([k, v]) => [k, balance(v)]),
  );
  const exp = 2 ** g.exposure;
  const wb = [
    1 + g.temperature * 0.0025 + g.tint * 0.001,
    1 - g.tint * 0.002,
    1 - g.temperature * 0.0025 + g.tint * 0.001,
  ];
  const channels = [g.red, g.green, g.blue];
  const angle = (g.hue * Math.PI) / 180,
    co = Math.cos(angle),
    si = Math.sin(angle);
  return (r, green, b) => {
    let c = [r, green, b].map((v, i) => {
      let x = v * exp * wb[i];
      x += g.lift * (1 - x) + wheels.lift[i] * (1 - x);
      x = Math.max(0, x) ** (1 / Math.max(0.1, g.gamma + wheels.gamma[i]));
      x = x * (g.gain + wheels.gain[i]) + g.offset + wheels.offset[i];
      x = (x - 0.5) * g.contrast + 0.5 + g.brightness / 100;
      const low = (1 - clamp(x)) ** 2,
        high = clamp(x) ** 2;
      x += (g.shadows / 100) * low * 0.45 + (g.highlights / 100) * high * 0.45;
      x +=
        (g.blacks / 100) * low ** 2 * 0.3 + (g.whites / 100) * high ** 2 * 0.3;
      return x * channels[i];
    });
    let l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    const chroma = Math.max(...c) - Math.min(...c);
    const sat = g.saturation * (1 + (g.vibrance / 100) * (1 - clamp(chroma)));
    c = c.map((v) => l + (v - l) * sat);
    // Rotate chroma in the YIQ plane, preserving Y.
    if (g.hue !== 0) {
      const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      const i = 0.596 * c[0] - 0.274 * c[1] - 0.322 * c[2];
      const q = 0.211 * c[0] - 0.523 * c[1] + 0.312 * c[2];
      const ii = i * co - q * si,
        qq = i * si + q * co;
      c = [
        y + 0.956 * ii + 0.621 * qq,
        y - 0.272 * ii - 0.647 * qq,
        y - 1.106 * ii + 1.703 * qq,
      ];
    }
    if (selectiveHSL) c = selectiveHSL(c);
    return c.map((v, i) =>
      clamp(
        curveAt(
          g.curves[["red", "green", "blue"][i]],
          curveAt(g.curves.rgb, v + g.luminance / 100),
        ),
      ),
    );
  };
}
export function generateLUT(grade, size = 33) {
  if (![17, 33, 65].includes(size))
    throw new Error("LUT size must be 17, 33, or 65");
  const transform = compileGrade(grade),
    data = new Float32Array(size ** 3 * 4);
  let p = 0;
  // .cube specification: red changes fastest, then green, then blue.
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const c = transform(r / (size - 1), g / (size - 1), b / (size - 1));
        data[p++] = c[0];
        data[p++] = c[1];
        data[p++] = c[2];
        data[p++] = 1;
      }
  return data;
}
export function sampleLUT(data, size, rgb) {
  const v = rgb.map((c) => clamp(c) * (size - 1)),
    lo = v.map(Math.floor),
    hi = lo.map((c) => Math.min(size - 1, c + 1)),
    f = v.map((c, i) => c - lo[i]);
  const out = [0, 0, 0];
  for (let z = 0; z < 2; z++)
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        const p =
          (((z ? hi[2] : lo[2]) * size + (y ? hi[1] : lo[1])) * size +
            (x ? hi[0] : lo[0])) *
          4;
        const w =
          (x ? f[0] : 1 - f[0]) * (y ? f[1] : 1 - f[1]) * (z ? f[2] : 1 - f[2]);
        for (let k = 0; k < 3; k++) out[k] += data[p + k] * w;
      }
  return out;
}
export function cubeText(data, size, name) {
  const title =
    name.replace(/[\r\n"\\]/g, "").slice(0, 100) || "Untitled grade";
  const lines = [
    "# Created with Chromatic Studio",
    "# Full-range display-referred RGB. Red index changes fastest.",
    `TITLE "${title}"`,
    `LUT_3D_SIZE ${size}`,
    "DOMAIN_MIN 0.0 0.0 0.0",
    "DOMAIN_MAX 1.0 1.0 1.0",
    "",
  ];
  for (let p = 0; p < data.length; p += 4)
    lines.push(
      `${data[p].toFixed(7)} ${data[p + 1].toFixed(7)} ${data[p + 2].toFixed(7)}`,
    );
  return lines.join("\n") + "\n";
}

// Selective, display-referred HSL. Controls are normalized -100..100 (hue
// maps to +/-45 degrees). The same function is baked into preview/export LUTs.
export const HSL_RANGES = [
  {
    id: "red",
    name: "Red",
    hue: 0,
    color: "#ed6b70",
    description: "Reds, warm accents and lips",
  },
  {
    id: "orange",
    name: "Orange",
    hue: 30,
    color: "#efa36b",
    description: "Warm skin tones and golden details",
  },
  {
    id: "yellow",
    name: "Yellow",
    hue: 60,
    color: "#ddcc70",
    description: "Sunlight, yellows and warm foliage",
  },
  {
    id: "green",
    name: "Green",
    hue: 120,
    color: "#80c993",
    description: "Grass, trees and natural greens",
  },
  {
    id: "aqua",
    name: "Aqua",
    hue: 180,
    color: "#71cccb",
    description: "Turquoise water and cool greens",
  },
  {
    id: "blue",
    name: "Blue",
    hue: 240,
    color: "#7a9ee5",
    description: "Skies, water and cool blues",
  },
  {
    id: "purple",
    name: "Purple",
    hue: 270,
    color: "#af8bdf",
    description: "Violet and purple details",
  },
  {
    id: "magenta",
    name: "Magenta",
    hue: 300,
    color: "#df87b6",
    description: "Pinks, flowers and magenta",
  },
];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const defaultHSL = () =>
  Object.fromEntries(
    HSL_RANGES.map(({ id }) => [id, { hue: 0, saturation: 0, lightness: 0 }]),
  );

// Old saved projects have no mixer; partial/invalid values restore safely.
export function normalizeHSL(value) {
  return Object.fromEntries(
    HSL_RANGES.map(({ id }) => [
      id,
      Object.fromEntries(
        ["hue", "saturation", "lightness"].map((key) => [
          key,
          Number.isFinite(value?.[id]?.[key])
            ? clamp(value[id][key], -100, 100)
            : 0,
        ]),
      ),
    ]),
  );
}

export function rgbToHsl(rgb) {
  const [r, g, b] = rgb.map((v) => clamp(v));
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2;
  if (d < 1e-10) return [0, 0, l];
  let h =
    max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(((h * 60) % 360) + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
export function hslToRgb([h, s, l]) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s);
  l = clamp(l);
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  const rgb =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return rgb.map((v) => v + m);
}

export function createHSLTransform(value) {
  const settings = normalizeHSL(value),
    controls = HSL_RANGES.map(({ id }) => settings[id]);
  if (!controls.some((c) => c.hue || c.saturation || c.lightness)) return null;
  return (rgb) => {
    const [h, s, l] = rgbToHsl(rgb);
    const chroma =
      Math.max(...rgb.map((v) => clamp(v))) -
      Math.min(...rgb.map((v) => clamp(v)));
    if (chroma < 1e-10) return rgb; // Never give neutral pixels an arbitrary hue.
    let left = HSL_RANGES.length - 1;
    for (let i = 0; i < HSL_RANGES.length - 1; i++) {
      if (h >= HSL_RANGES[i].hue && h < HSL_RANGES[i + 1].hue) {
        left = i;
        break;
      }
    }
    const right = (left + 1) % controls.length;
    const end = right === 0 ? 360 : HSL_RANGES[right].hue;
    const t = (h - HSL_RANGES[left].hue) / (end - HSL_RANGES[left].hue);
    const blend = t * t * (3 - 2 * t); // Smooth, circular, overlapping colour ranges.
    const dh = controls[left].hue * (1 - blend) + controls[right].hue * blend;
    const ds =
      controls[left].saturation * (1 - blend) +
      controls[right].saturation * blend;
    const dl =
      controls[left].lightness * (1 - blend) +
      controls[right].lightness * blend;
    if (!dh && !ds && !dl) return rgb;
    // Protect a full 17³ lattice cell around the gray axis. Merely skipping
    // exact gray pixels allows neighbouring coloured vertices to tint grays
    // during trilinear LUT interpolation. Smoothly reach full strength at .25.
    const p = clamp((chroma - 1 / 16) / (0.25 - 1 / 16)),
      strength = p * p * (3 - 2 * p);
    const light = (dl / 100) * strength;
    return hslToRgb([
      h + dh * 0.45 * strength,
      s * (1 + (ds / 100) * strength),
      light < 0 ? l * (1 + light) : l + (1 - l) * light,
    ]);
  };
}

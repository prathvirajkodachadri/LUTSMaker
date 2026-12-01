// Independent .cube conformance check using FFmpeg's production lut3d filter.
// Usage: FFMPEG_PATH=/path/to/ffmpeg npm run test:external
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  defaultGrade,
  generateLUT,
  cubeText,
  sampleLUT,
} from "../src/engine.js";
const dir = mkdtempSync(join(tmpdir(), "chromatic-conformance-"));
try {
  const input = Buffer.alloc(32 * 32 * 3);
  for (let i = 0; i < input.length; i++)
    input[i] = (i * 73 + (i % 7) * 19) % 256;
  writeFileSync(join(dir, "input.rgb"), input);
  for (const size of [17, 33, 65]) {
    const grade = {
      ...defaultGrade(),
      exposure: 0.35,
      contrast: 1.14,
      saturation: 0.8,
      temperature: 12,
      shadows: 10,
      highlights: -17,
      hue: 8,
    };
    grade.hsl.orange = { hue: 28, saturation: -30, lightness: 12 };
    grade.hsl.blue = { hue: -18, saturation: 25, lightness: -20 };
    grade.wheels.lift = [-0.09, 0.07];
    grade.curves.rgb[2] = [0.5, 0.54];
    const data = generateLUT(grade, size);
    writeFileSync(join(dir, "grade.cube"), cubeText(data, size, "Conformance"));
    execFileSync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pixel_format",
        "rgb24",
        "-video_size",
        "32x32",
        "-i",
        "input.rgb",
        "-vf",
        "lut3d=file=grade.cube:interp=trilinear",
        "-frames:v",
        "1",
        "-pixel_format",
        "rgb24",
        "-f",
        "rawvideo",
        "output.rgb",
      ],
      { cwd: dir },
    );
    const output = readFileSync(join(dir, "output.rgb"));
    assert.equal(output.length, input.length);
    let max = 0;
    for (let p = 0; p < input.length; p += 3) {
      const expected = sampleLUT(data, size, [
        input[p] / 255,
        input[p + 1] / 255,
        input[p + 2] / 255,
      ]);
      for (let k = 0; k < 3; k++)
        max = Math.max(max, Math.abs(expected[k] * 255 - output[p + k]));
    }
    assert.ok(max <= 1.01, `${size}³ FFmpeg mismatch: ${max}`);
    console.log(
      `PASS ${size}³ exported .cube vs FFmpeg lut3d: max error ${max.toFixed(4)} / 255`,
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

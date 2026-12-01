import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { launchBrowser } from "./browser-helper.mjs";
import { expect as baseExpect } from "@playwright/test";
const expect = baseExpect.configure({ timeout: 20000 });
await mkdir(".playwright", { recursive: true });
const browser = await launchBrowser();
const base = process.env.TEST_URL || "http://localhost:5173";
const errors = [];
const forceCPU = process.env.QA_CPU === "1";
const engineName = forceCPU ? "Compatibility engine" : "Real-time engine";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  await page.addInitScript((forceCPU) => {
    window.originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (forceCPU && type === "webgl2") return null;
      return window.originalGetContext.call(this, type, ...args);
    };
  }, forceCPU);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await expect(page.locator(".workspace-center")).toContainText(engineName);
  await page.waitForFunction(
    () => document.querySelector("canvas").width > 300,
  );
  await page.screenshot({ path: ".playwright/desktop.png", fullPage: true });
  console.log("CHECK initial preview");
  const original = await page
    .locator(".preview-canvas-wrap canvas")
    .evaluate((c) => c.toDataURL());
  await page
    .getByRole("spinbutton", { name: "Exposure value", exact: true })
    .fill("0.75");
  await expect(
    page.getByRole("slider", { name: "Exposure", exact: true }),
  ).toHaveValue("0.75");
  await expect(page.locator(".workspace-center")).toContainText(engineName);
  await page.waitForTimeout(150);
  assert.notEqual(
    original,
    await page
      .locator(".preview-canvas-wrap canvas")
      .evaluate((c) => c.toDataURL()),
  );
  await page
    .getByRole("button", { name: "Undo (⌘/Ctrl Z)", exact: true })
    .click();
  await expect(
    page.getByRole("slider", { name: "Exposure", exact: true }),
  ).toHaveValue("0");
  await page
    .getByRole("button", { name: "Redo (⌘/Ctrl Shift Z)", exact: true })
    .click();
  await expect(
    page.getByRole("slider", { name: "Exposure", exact: true }),
  ).toHaveValue("0.75");
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await expect(page.locator(".original-badge")).toBeVisible();
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator(".compare-line")).toBeVisible();
  await page.getByRole("button", { name: "Graded", exact: true }).click();
  console.log("CHECK history and comparison");
  await page.getByRole("button", { name: "Tonal", exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "Gamma value", exact: true })
    .fill("1.1");
  await page.getByRole("button", { name: "RGB / HSL", exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "Hue rotation value", exact: true })
    .fill("12");
  await page
    .getByRole("slider", { name: "Lift colour balance", exact: true })
    .focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Curves", exact: true }).click();
  await page.getByLabel("Curve point 3", { exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await page
    .getByRole("button", { name: "Add curve point", exact: true })
    .click();
  assert.equal(await page.locator(".curve-node").count(), 6);
  await page
    .getByRole("button", { name: "Remove selected curve point", exact: true })
    .click();
  assert.equal(await page.locator(".curve-node").count(), 5);
  for (const type of ["Histogram", "Waveform", "Vectorscope", "RGB parade"])
    await page.getByRole("combobox", { name: "Scope type" }).selectOption(type);
  console.log("CHECK wheels curves and scopes");
  await page.getByRole("button", { name: "Export LUT", exact: true }).click();
  await page.getByLabel("LUT NAME", { exact: true }).fill("QA Grade");
  await page.getByRole("button", { name: /17.*Compact/ }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download LUT", exact: true }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "QA_Grade.cube");
  await download.saveAs(".playwright/qa.cube");
  const cube = await readFile(".playwright/qa.cube", "utf8");
  assert.match(cube, /LUT_3D_SIZE 17/);
  assert.equal(cube.split("\n").filter((l) => /^\d/.test(l)).length, 17 ** 3);
  console.log("CHECK downloaded LUT");
  await page.getByRole("button", { name: /65.*High precision/ }).click();
  await page
    .getByRole("button", { name: "Test on footage", exact: true })
    .click();
  await expect(page.getByText("65³ LUT TEST", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page
    .getByRole("button", { name: "Exit LUT test", exact: true })
    .click();
  await expect(page.getByText("GRADED", { exact: true })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({
    name: "wrong.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a video"),
  });
  await expect(page.getByRole("alert")).toContainText(
    "Please choose a video file",
  );
  await page.getByRole("button", { name: "Dismiss error" }).click();
  // A generated test pattern exercises the actual MP4 decoder, without network media.
  console.log("CHECK importing MP4");
  await page
    .locator("input[type=file]")
    .setInputFiles("tests/fixtures/test-pattern.mp4");
  await expect(
    page.getByRole("slider", { name: "Video timeline", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("video")).toHaveJSProperty("videoWidth", 320);
  console.log("CHECK MP4 decoded");
  await page.locator("video").evaluate((v) => (v.loop = true));
  await page.getByRole("button", { name: "Play video", exact: true }).click();
  await page.waitForTimeout(350);
  assert.ok(
    await page.locator("video").evaluate((v) => v.currentTime > 0 && !v.paused),
  );
  await page.getByRole("button", { name: "Pause video", exact: true }).click();
  await expect(page.locator("video")).toHaveJSProperty("paused", true);
  await page
    .getByRole("slider", { name: "Video timeline", exact: true })
    .fill("0.5");
  await page.waitForTimeout(150);
  assert.ok(
    Math.abs(
      (await page.locator("video").evaluate((v) => v.currentTime)) - 0.5,
    ) < 0.05,
  );
  await page
    .getByRole("button", {
      name: "Next frame (→, approximate 24 fps)",
      exact: true,
    })
    .click();
  assert.ok((await page.locator("video").evaluate((v) => v.currentTime)) > 0.5);
  await page
    .getByRole("button", { name: "Use demo still instead", exact: true })
    .click();
  await page.getByRole("button", { name: "Reset all", exact: true }).click();
  console.log(
    "PASS desktop: adjustments, history, wheels, curves, scopes, comparison, 17³ download, 65³ LUT test, upload, playback, seek, frame step, errors",
  );
  // Verify shader interpolation against the CPU reference on a known RGB patch image.
  const delta = await page.evaluate(async () => {
    HTMLCanvasElement.prototype.getContext = window.originalGetContext;
    const { createRenderer } = await import("/src/renderer.js");
    const { generateLUT, defaultGrade, sampleLUT } =
      await import("/src/engine.js");
    const input = document.createElement("canvas");
    input.width = 32;
    input.height = 32;
    const ctx = input.getContext("2d");
    const frame = ctx.createImageData(32, 32);
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        let p = (y * 32 + x) * 4;
        frame.data[p] = x * 8;
        frame.data[p + 1] = y * 8;
        frame.data[p + 2] = (x + y) * 4;
        frame.data[p + 3] = 255;
      }
    ctx.putImageData(frame, 0, 0);
    const image = new Image();
    image.src = input.toDataURL();
    await image.decode();
    const canvas = document.createElement("canvas"),
      renderer = createRenderer(canvas);
    const grade = {
      ...defaultGrade(),
      exposure: 0.4,
      contrast: 1.12,
      temperature: 17,
      saturation: 0.82,
    };
    const data = generateLUT(grade, 33);
    renderer.setLUT(data, 33);
    renderer.draw(image, 0);
    const output = document.createElement("canvas");
    output.width = 32;
    output.height = 32;
    const out = output.getContext("2d");
    out.drawImage(canvas, 0, 0);
    const pixels = out.getImageData(0, 0, 32, 32).data;
    let max = 0;
    for (let p = 0; p < pixels.length; p += 4) {
      const expected = sampleLUT(data, 33, [
        frame.data[p] / 255,
        frame.data[p + 1] / 255,
        frame.data[p + 2] / 255,
      ]);
      for (let k = 0; k < 3; k++)
        max = Math.max(max, Math.abs(expected[k] * 255 - pixels[p + k]));
    }
    renderer.dispose();
    return max;
  });
  assert.ok(delta <= 1.1, `GPU/CPU delta ${delta}`);
  console.log(`PASS GPU/CPU parity: maximum ${delta.toFixed(3)} of 255`);
  const mobile = await browser.newPage({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await mobile.addInitScript((forceCPU) => {
    window.originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (forceCPU && type === "webgl2") return null;
      return window.originalGetContext.call(this, type, ...args);
    };
  }, forceCPU);
  mobile.on("pageerror", (e) => errors.push(e.message));
  await mobile.goto(base);
  await expect(mobile.locator(".workspace-center")).toContainText(engineName);
  assert.equal(
    await mobile.evaluate(() => document.documentElement.scrollWidth),
    402,
  );
  await mobile.screenshot({ path: ".playwright/mobile.png", fullPage: true });
  for (const [tab, selector] of [
    ["Media", ".media-panel"],
    ["Adjust", ".adjustments-panel"],
    ["Colour", ".colour-panel"],
    ["Scopes", ".scopes-panel"],
  ]) {
    await mobile.getByRole("button", { name: tab, exact: true }).click();
    await expect(mobile.locator(selector)).toBeVisible();
  }
  await mobile.getByRole("button", { name: "Colour", exact: true }).click();
  await mobile.screenshot({
    path: ".playwright/mobile-wheels.png",
    fullPage: true,
  });
  await mobile.getByRole("button", { name: "Export LUT", exact: true }).click();
  await mobile.screenshot({ path: ".playwright/mobile-export.png" });
  await mobile
    .getByRole("button", { name: "Close export", exact: true })
    .click();
  await mobile.setViewportSize({ width: 874, height: 402 });
  assert.equal(
    await mobile.evaluate(() => document.documentElement.scrollWidth),
    874,
  );
  await mobile.screenshot({
    path: ".playwright/landscape.png",
    fullPage: true,
  });
  console.log(
    "PASS mobile: 402px portrait and 874px landscape, all panels, export dialog, no horizontal overflow",
  );
  // Force the WebGL-disabled fallback and verify its output, not just its existence.
  const cpu = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  await cpu.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === "webgl2") return null;
      return get.call(this, type, ...args);
    };
  });
  await cpu.goto(base);
  await expect(cpu.locator(".workspace-center")).toContainText(
    "Compatibility engine",
  );
  await cpu.waitForFunction(
    () => document.querySelector("canvas").width === 640,
  );
  const initialCPU = await cpu
    .locator(".preview-canvas-wrap canvas")
    .evaluate((c) => c.toDataURL());
  await cpu
    .getByRole("spinbutton", { name: "Exposure value", exact: true })
    .fill("1");
  await expect(cpu.locator(".workspace-center")).toContainText(
    "Compatibility engine",
  );
  await cpu.waitForTimeout(300);
  assert.notEqual(
    initialCPU,
    await cpu
      .locator(".preview-canvas-wrap canvas")
      .evaluate((c) => c.toDataURL()),
  );
  console.log("PASS graceful CPU fallback: decoded image, active grading");
  assert.deepEqual(errors, []);
  console.log("PASS no uncaught browser errors");
} finally {
  await browser.close();
}

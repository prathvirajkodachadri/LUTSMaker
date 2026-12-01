// Serve the compiled bundle at the real GitHub Pages project prefix, not /.
// Verifies that JavaScript, CSS, public images, home navigation and worker URLs
// all work without Vite's source-file transforms or a domain-root deployment.
import assert from "node:assert/strict";
import { generateLUT } from "../src/engine.js";
import { readFile } from "node:fs/promises";
import { servePages } from "./static-pages-server.mjs";
import { join } from "node:path";
import { expect as baseExpect } from "@playwright/test";
import { launchBrowser } from "./browser-helper.mjs";

const expect = baseExpect.configure({ timeout: 30000 });
const prefix = "/LUTSMaker/";
const publishedRoot = process.argv.includes("--repository") ? "." : "dist";
const server = await servePages(publishedRoot, prefix);
let browser;
try {
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const html = await readFile(join(publishedRoot, "index.html"), "utf8");
  assert.match(html, /src="\/LUTSMaker\/assets\/[^"\s]+\.js"/);
  assert.match(html, /href="\/LUTSMaker\/assets\/[^"\s]+\.css"/);
  assert.ok(!html.includes("/src/main.jsx"), "Pages must not serve source JSX");

  assert.equal(
    (await fetch(`${origin}${prefix}assets/missing.js`)).status,
    404,
  );
  assert.equal((await fetch(`${origin}${prefix}.nojekyll`)).status, 200);
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  const assetResponses = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (/\/(assets|media)\//.test(new URL(response.url()).pathname)) {
      assetResponses.push({ url: response.url(), status: response.status() });
    }
  });

  await page.goto(`${origin}${prefix}`);
  await expect(
    page.getByRole("button", { name: "Export LUT", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".workspace-center")).toContainText(
    /Real-time engine|Compatibility engine/,
  );
  await page.waitForFunction(
    () => document.querySelector(".preview-canvas-wrap canvas").width > 300,
  );
  await expect(page.locator(".media-thumbnail img")).toHaveJSProperty(
    "complete",
    true,
  );
  assert.ok(
    await page
      .locator(".media-thumbnail img")
      .evaluate((image) => image.naturalWidth > 0),
  );
  await expect(
    page.getByRole("link", { name: "Chromatic studio home" }),
  ).toHaveAttribute("href", prefix);

  await page
    .getByRole("spinbutton", { name: "Exposure value", exact: true })
    .fill("0.5");
  await expect(page.locator(".workspace-center")).toContainText(
    /Real-time engine|Compatibility engine/,
  );
  await page.getByRole("button", { name: "HSL", exact: true }).click();
  await page
    .getByRole("button", { name: "Select Orange colour range", exact: true })
    .click();
  await page
    .getByRole("spinbutton", { name: "Orange hue value", exact: true })
    .fill("25");
  await page
    .getByRole("spinbutton", { name: "Orange saturation value", exact: true })
    .fill("-30");
  await page
    .getByRole("spinbutton", { name: "Orange lightness value", exact: true })
    .fill("12");
  await expect(page.locator(".wheel-label").nth(0)).toContainText(
    "Lift / Shadows",
  );
  await expect(page.locator(".wheel-label").nth(1)).toContainText(
    "Faces and objects",
  );
  await expect(page.locator(".wheel-label").nth(2)).toContainText(
    "Gain / Highlights",
  );
  await expect(page.locator(".wheel-label").nth(3)).toContainText(
    "Overall exposure",
  );
  await page
    .locator("input[type=file]")
    .setInputFiles("tests/fixtures/test-pattern.mp4");
  await expect(
    page.getByRole("slider", { name: "Video timeline", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("video")).toHaveJSProperty("videoWidth", 320);

  await page
    .getByLabel("Scope type", { exact: true })
    .selectOption("Vectorscope");
  await expect(
    page.getByLabel("Skin tone reference line", { exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Sample skin area", exact: true })
    .click();
  await page
    .getByRole("region", { name: "Select skin patch on preview" })
    .press("Enter");
  await expect(
    page.getByLabel("Skin sample reading", { exact: true }),
  ).toContainText("Graded patch");
  await page.getByRole("button", { name: "Export LUT", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download LUT", exact: true }).click();
  const download = await downloadPromise;
  const cube = await readFile(await download.path(), "utf8");
  assert.match(cube, /LUT_3D_SIZE 33/);
  const savedGrade = await page.evaluate(
    () => JSON.parse(localStorage.getItem("chromatic-project")).grade,
  );
  const expectedData = generateLUT(savedGrade, 33),
    rows = cube.split("\n").filter((l) => /^\d/.test(l));
  for (const index of [0, 1, 1000, 12345, 35936])
    rows[index]
      .split(" ")
      .map(Number)
      .forEach((v, k) =>
        assert.ok(
          Math.abs(v - expectedData[index * 4 + k]) < 1e-7,
          "Published HSL export must match the transform",
        ),
      );
  assert.equal(
    cube.split("\n").filter((line) => /^\d/.test(line)).length,
    33 ** 3,
  );
  await page.getByRole("button", { name: "Close export", exact: true }).click();
  await page.getByRole("link", { name: "Chromatic studio home" }).click();
  await expect(page).toHaveURL(`${origin}${prefix}`);
  await expect(page.locator(".workspace-center")).toContainText(
    /Real-time engine|Compatibility engine/,
  );

  assert.ok(
    assetResponses.some(({ url }) => url.includes("/assets/lut.worker-")),
    "Compiled worker must load",
  );
  assert.ok(
    assetResponses.some(({ url }) => url.endsWith("/media/alpine.jpg")),
    "Public sample must load",
  );
  for (const { url, status } of assetResponses) {
    assert.ok(
      new URL(url).pathname.startsWith(prefix),
      `Asset escaped Pages prefix: ${url}`,
    );
    assert.equal(status, 200, `Asset failed: ${url}`);
  }
  const mobile = await browser.newPage({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
  });
  mobile.on("pageerror", (error) => errors.push(error.message));
  await mobile.goto(`${origin}${prefix}`);
  await expect(
    mobile.getByRole("button", { name: "Export LUT", exact: true }),
  ).toBeVisible();
  assert.equal(
    await mobile.evaluate(() => document.documentElement.scrollWidth),
    402,
  );
  await mobile.getByRole("button", { name: "HSL", exact: true }).click();
  await mobile
    .getByRole("button", { name: "Select Blue colour range", exact: true })
    .click();
  await mobile
    .getByRole("spinbutton", { name: "Blue saturation value", exact: true })
    .fill("-15");
  await expect(
    mobile.getByRole("slider", { name: "Blue saturation", exact: true }),
  ).toHaveValue("-15");
  await mobile.getByRole("button", { name: "Colour", exact: true }).click();
  await expect(mobile.locator(".colour-panel")).toBeVisible();
  await mobile.getByRole("button", { name: "Export LUT", exact: true }).click();
  await expect(mobile.getByRole("dialog")).toBeVisible();
  await mobile
    .getByRole("button", { name: "Close export", exact: true })
    .click();
  await mobile.setViewportSize({ width: 874, height: 402 });
  assert.equal(
    await mobile.evaluate(() => document.documentElement.scrollWidth),
    874,
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${publishedRoot} on plain static hosting at /LUTSMaker/: app, CSS, images, GPU/CPU engine, HSL controls/export, skin reference/patch sampler, wheel labels, MP4 decoding, worker LUT download, home navigation, mobile portrait/landscape; no browser errors.`,
  );
} finally {
  if (browser) await browser.close();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

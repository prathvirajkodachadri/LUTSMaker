import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { expect as baseExpect } from "@playwright/test";
import { launchBrowser } from "./browser-helper.mjs";
const expect = baseExpect.configure({ timeout: 20000 });
const browser = await launchBrowser(),
  errors = [];
const url = process.env.TEST_URL || "http://localhost:5173";
await mkdir(".playwright", { recursive: true });
try {
  for (const cpu of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.on("pageerror", (e) => errors.push(e.message));
    if (cpu)
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === "webgl2" ? null : original.call(this, type, ...args);
        };
      });
    await page.goto(url);
    await expect(page.locator(".workspace-center")).toContainText(
      /Real-time engine|Compatibility engine/,
    );
    await page
      .getByLabel("Scope type", { exact: true })
      .selectOption("Vectorscope");
    await expect(
      page.getByLabel("Skin tone reference line", { exact: true }),
    ).toBeChecked();
    await expect(
      page.getByLabel("Skin sample reading", { exact: true }),
    ).toHaveText("No patch selected");
    const saved = await page.evaluate(() =>
      localStorage.getItem("chromatic-project"),
    );
    await page
      .getByRole("button", { name: "Sample skin area", exact: true })
      .click();
    const area = page.getByRole("region", {
      name: "Select skin patch on preview",
    });
    await expect(area).toBeFocused();
    await area.press("ArrowRight");
    await area.press("Shift+ArrowDown");
    const box = await area.boundingBox();
    // Reverse drag across the displayed image.
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45, {
      steps: 5,
    });
    await page.mouse.up();
    const readout = page.getByLabel("Skin sample reading", { exact: true });
    await expect(readout).toContainText("Graded patch");
    const originalReadout = await readout.innerText();
    await page.getByRole("button", { name: "Original", exact: true }).click();
    await page.waitForTimeout(800);
    assert.equal(await readout.innerText(), originalReadout);
    await page.getByRole("button", { name: "Split", exact: true }).click();
    await page.waitForTimeout(800);
    assert.equal(await readout.innerText(), originalReadout);
    await page
      .getByLabel("Skin tone reference line", { exact: true })
      .uncheck();
    await expect(
      page.getByLabel("Skin tone reference line", { exact: true }),
    ).not.toBeChecked();
    assert.equal(
      await page.evaluate(() => localStorage.getItem("chromatic-project")),
      saved,
      "measurement must not change saved grade",
    );
    await page
      .getByRole("spinbutton", { name: "Exposure value", exact: true })
      .fill("1");
    await expect(readout).not.toHaveText(originalReadout);
    await page
      .getByRole("button", { name: "Reselect skin area", exact: true })
      .click();
    await page
      .getByRole("region", { name: "Select skin patch on preview" })
      .press("Escape");
    await expect(
      page.getByRole("button", { name: "Cancel sample", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Graded", exact: true }).click();
    await page.getByLabel("Skin tone reference line", { exact: true }).check();
    await page.screenshot({
      path: `.playwright/skin-${cpu ? "cpu" : "gpu"}.png`,
      fullPage: true,
    });
    await page
      .locator("input[type=file]")
      .setInputFiles("tests/fixtures/test-pattern.mp4");
    await expect(page.locator("video")).toHaveJSProperty("videoWidth", 320);
    await expect(readout).toHaveText("No patch selected");
    await page.locator("video").evaluate((v) => v.play());
    await page
      .getByRole("button", { name: "Sample skin area", exact: true })
      .click();
    await expect(page.locator("video")).toHaveJSProperty("paused", true);
    await page
      .getByRole("region", { name: "Select skin patch on preview" })
      .press("Enter");
    await expect(readout).toContainText("Graded patch");
    await page
      .getByRole("button", { name: "Clear sample", exact: true })
      .click();
    await expect(readout).toHaveText("No patch selected");
    console.log(
      `PASS skin measurement ${cpu ? "CPU" : "GPU"}: selection, keyboard, graded comparison independence, live grade, cancel, no grade mutation, import reset, pause, clear`,
    );
    await page.close();
  }
  const page = await browser.newPage({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.getByRole("button", { name: "Scopes", exact: true }).click();
  await page
    .getByLabel("Scope type", { exact: true })
    .selectOption("Vectorscope");
  await page
    .getByRole("button", { name: "Sample skin area", exact: true })
    .click();
  const area = page.getByRole("region", {
    name: "Select skin patch on preview",
  });
  await expect(area).toBeFocused();
  const box = await area.boundingBox(),
    session = await page.context().newCDPSession(page);
  const touch = async (type, x, y) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  await touch("touchStart", box.x + box.width * 0.4, box.y + box.height * 0.4);
  await touch("touchMove", box.x + box.width * 0.6, box.y + box.height * 0.6);
  await touch("touchEnd");
  await expect(
    page.getByLabel("Skin sample reading", { exact: true }),
  ).toContainText("Graded patch");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    402,
  );
  await page.screenshot({
    path: ".playwright/skin-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 874, height: 402 });
  await expect(page.locator(".skin-selection-box")).toBeVisible();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    874,
  );
  await page.getByRole("button", { name: "Clear sample", exact: true }).click();
  console.log(
    "PASS skin touch selection, responsive portrait/landscape and no horizontal overflow",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

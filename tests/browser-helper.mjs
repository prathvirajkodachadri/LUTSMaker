import { chromium } from "@playwright/test";
import bundled from "@sparticuz/chromium";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export async function launchBrowser() {
  // Packaged Chromium allows offline browser QA in restricted Linux environments.
  if (process.platform !== "linux") return chromium.launch();
  const libs = mkdtempSync(join(tmpdir(), "chromatic-browser-"));
  const dir = dirname(dirname(require.resolve("@sparticuz/chromium")));
  writeFileSync(
    join(libs, "libs.tar"),
    brotliDecompressSync(readFileSync(join(dir, "bin/al2023.tar.br"))),
  );
  execFileSync("tar", ["-xf", join(libs, "libs.tar"), "-C", libs]);
  return chromium.launch({
    executablePath: await bundled.executablePath(),
    args: bundled.args,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: `${join(libs, "lib")}:${process.env.LD_LIBRARY_PATH || ""}`,
    },
    headless: true,
  });
}

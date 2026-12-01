// GitHub Pages is configured to publish main:/ in this repository. Only these
// four generated paths are managed; all source, Git metadata and docs are kept.
import { cp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

export const RELEASE_PATHS = ["index.html", "assets", "media", ".nojekyll"];

async function filesIn(directory, prefix = "") {
  const files = new Map();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      for (const [key, value] of await filesIn(path, name))
        files.set(key, value);
    } else if (entry.isFile()) {
      files.set(name, await readFile(path));
    } else {
      throw new Error(
        `Release may not contain symlinks or special files: ${name}`,
      );
    }
  }
  return files;
}

export async function publishPages({ sourceDir, targetDir, check = false }) {
  if (resolve(sourceDir) === resolve(targetDir)) {
    throw new Error("Build and publication directories must be different.");
  }
  const expected = await filesIn(sourceDir);
  const html = expected.get("index.html")?.toString();
  if (
    !html ||
    html.includes("/src/main.jsx") ||
    !/\/LUTSMaker\/assets\/[^"\s]+\.js/.test(html)
  ) {
    throw new Error(
      "Run npm run build:pages first: the release must contain compiled /LUTSMaker/ assets.",
    );
  }
  if (
    !expected.has(".nojekyll") ||
    !expected.has("media/alpine.jpg") ||
    ![...expected.keys()].some((name) =>
      /^assets\/lut\.worker-.*\.js$/.test(name),
    )
  ) {
    throw new Error(
      "The release is missing its Pages marker, sample image, or compiled LUT worker.",
    );
  }
  for (const name of expected.keys()) {
    if (!RELEASE_PATHS.includes(name.split("/")[0])) {
      throw new Error(`Refusing to publish an unexpected build path: ${name}`);
    }
  }

  if (check) {
    const actual = new Map();
    for (const name of RELEASE_PATHS) {
      try {
        if (name === "assets" || name === "media") {
          for (const [key, value] of await filesIn(join(targetDir, name), name))
            actual.set(key, value);
        } else actual.set(name, await readFile(join(targetDir, name)));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    const changed = [...new Set([...expected.keys(), ...actual.keys()])].filter(
      (name) =>
        !expected.has(name) ||
        !actual.has(name) ||
        !expected.get(name).equals(actual.get(name)),
    );
    if (changed.length) {
      throw new Error(
        `Published files are stale or missing. Run npm run release:pages and commit the result:\n${changed.join("\n")}`,
      );
    }
    console.log(
      `PASS checked-in Pages release matches the current build (${expected.size} files).`,
    );
    return;
  }

  await mkdir(targetDir, { recursive: true });
  // Validate the complete build before touching the old release. Never remove
  // the repository root or anything outside the four managed publication paths.
  for (const name of RELEASE_PATHS) {
    await rm(join(targetDir, name), { recursive: true, force: true });
    await cp(join(sourceDir, name), join(targetDir, name), { recursive: true });
  }
  console.log(
    `Published ${expected.size} compiled files for main:/ GitHub Pages.`,
  );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  await publishPages({
    sourceDir: join(root, "dist"),
    targetDir: root,
    check: process.argv.includes("--check"),
  });
}

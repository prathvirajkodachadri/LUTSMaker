import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  access,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { publishPages } from "../scripts/publish-pages.mjs";

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "chromatic-release-"));
  const sourceDir = join(directory, "dist"),
    targetDir = join(directory, "site");
  await mkdir(join(sourceDir, "assets"), { recursive: true });
  await mkdir(join(sourceDir, "media"));
  await mkdir(targetDir);
  await writeFile(
    join(sourceDir, "index.html"),
    '<script type="module" src="/LUTSMaker/assets/index-test.js"></script>',
  );
  await writeFile(
    join(sourceDir, "assets/index-test.js"),
    "// compiled application",
  );
  await writeFile(
    join(sourceDir, "assets/lut.worker-test.js"),
    "// compiled worker",
  );
  await writeFile(join(sourceDir, "media/alpine.jpg"), "test image");
  await writeFile(join(sourceDir, ".nojekyll"), "");
  return { directory, sourceDir, targetDir };
}

test("release sync preserves source/docs and removes only obsolete managed assets", async () => {
  const f = await fixture();
  try {
    await mkdir(join(f.targetDir, "assets"));
    await writeFile(join(f.targetDir, "assets/old.js"), "obsolete");
    await writeFile(join(f.targetDir, "studio.html"), "editable source");
    await writeFile(join(f.targetDir, "README.md"), "documentation");
    await publishPages(f);
    await assert.rejects(access(join(f.targetDir, "assets/old.js")), {
      code: "ENOENT",
    });
    assert.equal(
      await readFile(join(f.targetDir, "studio.html"), "utf8"),
      "editable source",
    );
    assert.equal(
      await readFile(join(f.targetDir, "README.md"), "utf8"),
      "documentation",
    );
    await publishPages({ ...f, check: true });
    await writeFile(join(f.targetDir, "assets/index-test.js"), "stale");
    await assert.rejects(
      publishPages({ ...f, check: true }),
      /stale or missing/,
    );
    await rm(join(f.targetDir, "media"), { recursive: true });
    await assert.rejects(
      publishPages({ ...f, check: true }),
      /stale or missing/,
    );
  } finally {
    await rm(f.directory, { recursive: true, force: true });
  }
});

test("invalid publication input is rejected before touching the release", async () => {
  const f = await fixture();
  try {
    await writeFile(join(f.targetDir, "index.html"), "previous release");
    await writeFile(join(f.sourceDir, "unexpected.txt"), "not a public asset");
    await assert.rejects(publishPages(f), /unexpected build path/);
    assert.equal(
      await readFile(join(f.targetDir, "index.html"), "utf8"),
      "previous release",
    );
    await rm(join(f.sourceDir, "unexpected.txt"));
    await writeFile(
      join(f.sourceDir, "index.html"),
      '<script src="/src/main.jsx"></script>',
    );
    await assert.rejects(publishPages(f), /compiled/);
    assert.equal(
      await readFile(join(f.targetDir, "index.html"), "utf8"),
      "previous release",
    );
    await assert.rejects(
      publishPages({ sourceDir: f.sourceDir, targetDir: f.sourceDir }),
      /must be different/,
    );
  } finally {
    await rm(f.directory, { recursive: true, force: true });
  }
});

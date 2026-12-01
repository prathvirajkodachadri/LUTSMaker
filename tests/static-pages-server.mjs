// A plain file server: no JSX transformation, Vite middleware or SPA fallback.
// It models the published project prefix and exposes only release files.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

export async function servePages(directory, prefix = "/LUTSMaker/") {
  const root = resolve(directory);
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".jpg": "image/jpeg",
  };
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(
        new URL(req.url, "http://pages.test").pathname,
      );
      if (path === prefix.slice(0, -1)) {
        res.writeHead(301, { Location: prefix });
        res.end();
        return;
      }
      if (!path.startsWith(prefix)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const relative = path.slice(prefix.length) || "index.html";
      const file = resolve(root, relative);
      if (
        !file.startsWith(root + sep) ||
        !/^(index\.html|\.nojekyll|assets\/[^/]+|media\/[^/]+)$/.test(relative)
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      const content = await readFile(file);
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
      });
      res.end(content);
    } catch (error) {
      res.writeHead(error.code === "ENOENT" ? 404 : 500);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

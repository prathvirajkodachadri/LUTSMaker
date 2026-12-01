import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // index.html is the checked-in GitHub Pages release. Development/builds must
  // always use the editable source entry instead, never rebundle the release.
  appType: "mpa",
  plugins: [
    react(),
    {
      name: "studio-source-entry",
      enforce: "post",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url) {
            req.url = req.url.replace(
              /^\/(?:index\.html)?(?=\?|$)/,
              "/studio.html",
            );
          }
          next();
        });
      },
      generateBundle(_options, bundle) {
        const html = bundle["studio.html"];
        if (!html || html.type !== "asset") {
          throw new Error("The studio source HTML was not built.");
        }
        html.fileName = "index.html";
        bundle["index.html"] = html;
        delete bundle["studio.html"];
      },
    },
  ],
  build: {
    rollupOptions: {
      input: fileURLToPath(new URL("./studio.html", import.meta.url)),
    },
  },
  server: { host: "0.0.0.0", allowedHosts: [".e2b.app", ".e2b.dev"] },
  preview: { host: "0.0.0.0", allowedHosts: [".e2b.app", ".e2b.dev"] },
});

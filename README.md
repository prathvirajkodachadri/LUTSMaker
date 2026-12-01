# Chromatic · Colour Studio

A local-first, browser-based colour grading workspace and real 3D `.cube` LUT creator. Built from the original LUTSMaker repository, which contained only a README and no application or LUT-generation code.

## Run

Requires Node.js 22+.

```sh
npm ci
npm run dev
```

Open the Vite URL (port 5173). For deployment:

```sh
npm run build
npm run preview
```

Deploy `dist/` to any HTTPS static host. No API, database, credentials, external fonts, analytics, or media-upload service is required. The development server accepts Arena preview hosts and binds to `0.0.0.0`.

## GitHub Pages deployment

The project site is **https://prathvirajkodachadri.github.io/LUTSMaker/**.

Vite source files cannot be published directly from `main` with the legacy branch/Jekyll Pages builder: browsers cannot execute source JSX, and domain-root asset URLs do not work at the project prefix.

The deployment workflow is preserved as the inactive template [`docs/deploy-pages.yml.example`](docs/deploy-pages.yml.example). It is not installed automatically because the repository integration does not have permission to write GitHub Actions workflow files. **Merging this fix alone will not deploy the website.** A repository owner must complete these one-time steps:

1. Merge the deployment fix into `main`.
2. In **Repository Settings → Pages → Build and deployment → Source**, choose **GitHub Actions** (not “Deploy from a branch”).
3. Open [`docs/deploy-pages.yml.example`](docs/deploy-pages.yml.example) on `main` and copy its complete contents.
4. On the repository's **Code** tab, select **Add file → Create new file**. Name the file **`.github/workflows/deploy-pages.yml`**, paste the copied YAML, and commit it to `main` through GitHub (or open and merge a PR if branch protection requires it). Do not retain the `.example` suffix in the installed filename. Creating an active workflow requires the appropriate repository permissions.
5. Check the **Build, test and deploy GitHub Pages** workflow under **Actions**. Once the workflow exists on `main`, you can also select **Run workflow** on `main` to retry deployment. After a successful deployment, refresh **https://prathvirajkodachadri.github.io/LUTSMaker/**.

Once installed, the workflow runs numerical tests, builds with `/LUTSMaker/` as Vite's base, browser-tests that exact production subpath, and uploads and deploys **only `dist/`**. Pull requests run the build and browser test without deploying; subsequent pushes to `main` deploy automatically. The `.example` template itself never runs. Do not commit `dist/` or point Pages at the source repository root.

To reproduce the deployed build locally:

```sh
npm run test:pages                  # Build + real browser test at /LUTSMaker/
npm run preview -- --base=/LUTSMaker/
# Open http://localhost:4173/LUTSMaker/
```

The sample image and home link use `import.meta.env.BASE_URL`, so normal root-hosted builds (`npm run build`) still work. For another hosting prefix, use `npm run build -- --base=/your-prefix/`.

## Workflow

1. Import MP4, MOV, or another browser-decodable video, using the media pool or drag and drop. The initial alpine image is an **AI-generated sample still**, not a simulated video player.
2. Use Primary, Tonal, and RGB / HSL controls. Sliders support numeric entry and double-click reset. Lift, Gamma, Gain, and Offset wheels support pointer, touch, arrow keys, and individual reset.
3. Shape master RGB and separate R/G/B piecewise-linear curves. Drag or keyboard-adjust points; double-click or use `+` to add points. Endpoints retain their input positions. Remove internal points with `−`.
4. Monitor sampled RGB parade, histogram, waveform, or vectorscope. Compare original, graded, or a 50/50 split. Undo/redo stores up to 100 changes and groups continuous adjustments.
5. Export a named 17³, 33³, or 65³ `.cube`. **Test on footage** displays the exact selected export lattice, including its interpolation, before downloading.

Videos remain temporary blob URLs. They are never uploaded or placed in localStorage / IndexedDB. Blob URLs are revoked on replacement and unmount. Only the project name and grading settings are saved in browser localStorage. There is one active media slot; importing replaces the previous clip. Video navigation uses the original browser decoder; frame stepping is an approximate 1/24 second, not guaranteed frame-accurate for every codec or variable-frame-rate file.

On mobile, a bottom workspace switcher exposes touch-sized adjustment panels, two-column wheels, and a sticky preview in portrait. Landscape uses a side-by-side viewer and active panel. Safe-area insets, inline video, muted playback, and dynamic viewport units are supported.

## Colour pipeline

This is a **display-referred SDR creative grading tool**, not a clone of Resolve's proprietary maths, a RAW processor, or an HDR mastering system.

`src/engine.js` is the authoritative transform:

1. RGB exposure multiplier and relative temperature/tint balance.
2. Lift, gamma, gain, and offset, each with independent wheel balance.
3. Contrast about 0.5 and brightness.
4. Smooth shadow/highlight and black/white weighting.
5. Per-channel RGB multipliers.
6. Luma-weighted saturation, adaptive vibrance, YIQ chroma hue rotation.
7. Luminance offset, master curve, then per-channel curves.
8. Clamp to `[0, 1]`.

All lattice values come from this function. The `.cube` writer emits `LUT_3D_SIZE`, `DOMAIN_MIN/MAX`, sanitized `TITLE`, and seven-decimal RGB entries in **red-fastest, green-next, blue-slowest order**. Identity grades export identity LUTs. There are no CSS filter approximations in the graded viewer.

`src/lut.worker.js` generates lattices off the main thread. `src/renderer.js` uploads RGBA32F 3D textures to WebGL 2 and performs explicit eight-sample trilinear interpolation with `texelFetch`. No optional floating-point linear-filtering extension is needed. The normal preview uses 33³; export testing uses the actual chosen size. The CPU fallback uses the same interpolation at reduced preview resolution. Unchanged paused frames are not reprocessed, video preview is capped at 30 fps (10 fps fallback), and preview pixels are bounded to the fitted display size and device pixel ratio. Export always evaluates the full requested lattice, regardless of preview resolution.

Scopes use a 160×90 sampled preview and pixel-buffer density accumulation. They are responsive decision aids, **not calibrated broadcast measurement instruments**. Parade and waveform labels map normalized RGB to 0–1023; the underlying sampled image is 8-bit browser output. Scopes update with the displayed comparison mode.

### Interoperability

Import the LUT as a full-range creative 3D LUT into Resolve, Premiere, After Effects, Final Cut Pro, FFmpeg, or another `.cube` consumer. Match the RGB input colour space and data range. For log or HDR sources, first normalize to SDR Rec.709 in a colour-managed editor, then apply the creative LUT. Chromatic does not infer camera log curves or apply an input gamut transform. Browser decoding, OS display profiles, editor colour management, and interpolation choice can otherwise cause differences. Textures and LUT calculations are full-range RGB; no video encoding, spatial adjustments, audio effects, or project metadata is included in the LUT.

## Validation

```sh
npm test                         # Numerical transform / LUT conformance tests
npm run dev                      # Leave running in another terminal
npm run test:browser              # Actual Chromium workflow, GPU, fallback, responsive tests
FFMPEG_PATH=/path/to/ffmpeg npm run test:external
```

The Linux browser suite uses packaged Chromium and extracts its runtime libraries into the OS temporary directory; browser downloads from an external CDN are not necessary. On macOS/Windows, install the Playwright Chromium browser with `npx playwright install chromium`. `QA_CPU=1 npm run test:browser` forces compatibility mode for the main workflow. Screenshots and downloaded QA outputs are ignored under `.playwright/`.

Automated checks cover:

- Identity, lattice dimensions, red-fastest order, all scalar controls, all wheels, curve channels, finite/clamped output, title safety, and preview vs serialized export sampling.
- Real local H.264 MP4 import, decoding, playback, pause, seeking, approximate frame step, unsupported-file handling, resets, history, comparisons, wheel and curve edits, scope selection, `.cube` download, and 65³ exact-LUT testing.
- Desktop 1440×1000, touch portrait 402×874, landscape 874×402, panel switching, export dialogs, and absence of horizontal overflow.
- GPU shader vs CPU reference: maximum measured error **0.500 / 255** on a known RGB patch chart.
- Actual exported 17³, 33³ and 65³ files processed by FFmpeg's independent `lut3d` filter: maximum measured error **below 1 / 255** (8-bit output quantization).
- WebGL-disabled fallback rendering and interactive grading; no uncaught browser exceptions in the tested workflow.

The 3-second 320×180 test-pattern MP4 in `tests/fixtures/` is generated specifically for decoding tests (FFmpeg `testsrc2`, H.264 / yuv420p); it contains no third-party footage.

### Remaining release checks

Desktop Chromium and emulated touch layouts were exercised here. **Physical iPhone 18 Pro Safari, other browsers, and DaVinci Resolve / Adobe / Final Cut GUI imports have not been tested in this environment.** Before a production release, test them with actual MP4/MOV footage and a calibrated SDR display. Verify input transforms, data levels, and scope values against the same colour chart. FFmpeg establishes independent `.cube` compatibility, not a guarantee of matching every editor's default colour management.

MOV describes a container, not a codec: ProRes, HEVC, and HDR support depend on the browser and operating system. H.264 MP4 is the recommended portable source. Corrupt, unsupported, or non-seekable media produces a recoverable error. WebGL context loss is reported with a reload suggestion; saved grade settings survive reload but temporary footage must be reimported.

## Source map

- `src/App.jsx` — workspace, media lifecycle, project state, undo/redo, export flow.
- `src/components.jsx` — accessible controls, wheels, curves, sampled monitors.
- `src/engine.js` — deterministic CPU grading, LUT sampling, `.cube` serialization.
- `src/renderer.js` — WebGL 2 preview and Canvas 2D fallback.
- `src/lut.worker.js` — background lattice generation and serialization.
- `src/style.css` — desktop and mobile workspace layouts.
- `tests/` — numerical, browser, and independent FFmpeg tests.

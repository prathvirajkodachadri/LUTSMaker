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

## GitHub Pages deployment — no custom Actions permission required

The project site is **https://prathvirajkodachadri.github.io/LUTSMaker/**.

This repository's existing Pages configuration publishes **`main` → `/ (root)`**. Keep that setting. A compiled website is now checked into that root, so GitHub can serve the actual application rather than raw React/JSX. **No WordPress, custom Actions workflow, workflow-write permission, paid hosting, or Pages administration change is required for this publishing method.**

### What is source and what is published?

- **Edit `studio.html`, `src/`, `public/`, and `vite.config.js`** to develop the application.
- **`index.html`, `assets/`, `media/`, and `.nojekyll` at the repository root are generated publication files.** These small, deployable assets are intentionally tracked because Pages is serving the repository root. Do not edit them by hand.
- `npm run dev` loads `studio.html` at `/` with normal Vite/React hot reload. It does not run the checked-in compiled application.
- `npm run build` still creates an ordinary root-hosted production build in ignored `dist/`.
- `npm run release:pages` builds for `/LUTSMaker/`, then replaces only the four generated publication paths with that build. Source files, Git metadata, and documentation are not removed.
- `.nojekyll` tells GitHub Pages to serve the compiled files directly without Jekyll processing. No browser needs to compile JSX or run Node.js.

### Publish a change

```sh
npm ci
npm test
npm run release:pages             # Compile and refresh the checked-in Pages files
npm run test:release              # Rebuild, check for stale output, test the published root
```

Commit the source changes **and** generated publication files to the working branch, then merge its PR into `main`. The existing GitHub Pages build/deployment runs on that merge. Check **Actions → pages build and deployment** and wait for success before refreshing the project URL. Until the PR is merged and deployment completes, the public site still serves the previous version.

**Run the release command whenever application source or build dependencies change.** There is no custom server-side rebuild in this mode; `test:release` detects missing, changed, or obsolete generated assets so an old bundle is not silently published with new source.

The release browser test uses a **plain static file server**, not Vite: it verifies the actual checked-in `index.html`, compiled JavaScript/CSS, sample image, background LUT worker, local MP4 decoding, LUT download, home navigation, and mobile portrait/landscape at `/LUTSMaker/`. Missing assets return real 404s rather than falling back to an HTML page.

For an optional preview of a fresh build:

```sh
npm run test:pages                # Browser-test dist/ at the project prefix
npm run preview -- --base=/LUTSMaker/
# Open http://localhost:4173/LUTSMaker/
```

The sample image and home link use `import.meta.env.BASE_URL`, so other hosting prefixes also work with `npm run build -- --base=/your-prefix/`.

### Optional future Actions-based deployment

[`docs/deploy-pages.yml.example`](docs/deploy-pages.yml.example) remains an **inactive, optional template** for a repository owner who later wants CI to rebuild and deploy on every push. It is not needed for the current root-publication setup. Installing it would require creating `.github/workflows/deploy-pages.yml` and switching the Pages source to GitHub Actions. Do not make that switch unless the active workflow has actually been installed.

## Workflow

1. Import MP4, MOV, or another browser-decodable video, using the media pool or drag and drop. The initial alpine image is an **AI-generated sample still**, not a simulated video player.
2. Use Primary, Tonal, RGB, and the colour-by-colour HSL mixer. Sliders support numeric entry and double-click reset. Lift, Gamma, Gain, and Offset wheels support pointer, touch, arrow keys, and individual reset.
3. Shape master RGB and separate R/G/B piecewise-linear curves. Drag or keyboard-adjust points; double-click or use `+` to add points. Endpoints retain their input positions. Remove internal points with `−`.
4. Monitor sampled RGB parade, histogram, waveform, or vectorscope. Compare original, graded, or a 50/50 split. Undo/redo stores up to 100 changes and groups continuous adjustments.
5. Export a named 17³, 33³, or 65³ `.cube`. **Test on footage** displays the exact selected export lattice, including its interpolation, before downloading.

Videos remain temporary blob URLs. They are never uploaded or placed in localStorage / IndexedDB. Blob URLs are revoked on replacement and unmount. Only the project name and grading settings are saved in browser localStorage. There is one active media slot; importing replaces the previous clip. Video navigation uses the original browser decoder; frame stepping is an approximate 1/24 second, not guaranteed frame-accurate for every codec or variable-frame-rate file.

On mobile, a bottom workspace switcher exposes touch-sized adjustment panels, two-column wheels, and a sticky preview in portrait. Landscape uses a side-by-side viewer and active panel. Safe-area insets, inline video, muted playback, and dynamic viewport units are supported.

## Beginner-friendly colour controls

### Colour-by-colour HSL

Open **Adjustments → HSL** (on a phone, **Adjust → HSL**). Choose **Red, Orange, Yellow, Green, Aqua, Blue, Purple, or Magenta**, then use:

- **Hue:** shift the selected colour toward its neighbouring hues.
- **Saturation:** make that colour softer or more vivid.
- **Lightness:** darken or brighten that colour range.

All three sliders run from **−100 to +100**, with **0 unchanged**. Each colour keeps its own settings when you switch swatches. The swatches support pointer/touch and Left/Right/Home/End keyboard navigation. A small dot marks edited colours. **Reset** beside the selected colour resets only that range; the reset icon beside **COLOUR MIXER** clears all eight. Undo/redo, before/after, project saving, and `.cube` export include these settings. Older saved projects restore with a neutral mixer.

This is a familiar mobile-editor-style interface, not a claim to reproduce another application's proprietary processing. Colour ranges overlap smoothly instead of forming harsh hue boundaries. It selects colours, **not faces or objects**: adjusting Orange can also affect orange clothing or scenery. The existing whole-image RGB, hue rotation, vibrance and luminance controls remain under **RGB**.

### Readable colour wheels

| Professional tool | Plain-language area | On-screen explanation |
| ----------------- | ------------------- | --------------------- |
| Lift              | Shadows             | Black levels          |
| Gamma             | Midtones            | Faces and objects     |
| Gain              | Highlights          | Brightness            |
| Offset            | Entire image        | Overall exposure      |

These labels are starting-point descriptions, not separate AI masks or new transforms. For example, midtone adjustments often influence faces but affect other pixels in the same tonal range too. Offset still applies the existing whole-image RGB offset; the separate **Exposure** slider remains the EV multiplier. Wheel keyboard controls and existing saved grades retain their behaviour.

### Skin tone reference and manual patch sampler

Open **Video scopes → Vectorscope** (on a phone, **Scopes → Vectorscope**).

1. Enable **Skin tone reference line** to show the dashed warm-colour guide.
2. Choose **Sample skin area**. Playback pauses and the preview switches to Graded.
3. Drag a small box over a cheek or forehead, avoiding eyes, lips, hair, deep shadows and specular highlights. Dragging works in either direction with mouse or touch; image letterboxing is excluded.
4. A white **PATCH** crosshair shows the average graded colour on the vectorscope. The readout shows RGB and the angular hue offset from the reference, or a low-chroma warning when hue is unreliable.
5. Grade normally to see the marker update. Use **Reselect skin area** to move it, or **Clear sample** to remove it. Keyboard selection supports arrows to move, Shift+arrows to resize, Enter to accept, and Escape/Cancel to restore the previous patch. A starting box supports keyboard-only selection.

The reference is a guide, **not a universal skin-colour target**, exposure test, face detector, tracking feature or skin-only adjustment mask. Complexion, lighting, white balance, camera processing and creative intent matter. Similar-coloured scenery also plots near the line. A mixed patch can average toward neutral; low chroma makes hue ambiguous. The box remains fixed in normalized image coordinates when footage plays or seeks; reselect for a moving face. New footage clears it. The patch and reference toggle are temporary UI state, never stored with footage or baked into a LUT.

**Scope mapping:** full-range display-referred Rec.709 Y′CbCr: `Y′ = .2126R′ + .7152G′ + .0722B′`, `Cb = (B′−Y′)/1.8556`, `Cr = (R′−Y′)/1.5748`. Positive Cb points right; positive Cr points up. Targets, trace, sample marker and the approximate **123° counterclockwise-from-+Cb** reference use this same mapping. The vectorscope now preserves a square plot aspect ratio rather than stretching its hue angles. This replaces the previous unnormalized colour-difference scope; grades and exported LUTs are unchanged.

The full-frame cloud samples the **displayed comparison mode**. The separate patch marker **always samples graded colour**, including the selected exact-LUT test lattice if active, regardless of Original/Split comparison. A local 48×48 crop of the browser-decoded source is sampled through the active preview LUT per pixel, then averaged. It is an approximate monitoring sample, not a full-resolution calibrated measurement. Normal previews use 33³; export tests use the selected 17³/33³/65³ lattice. Neither UI overlays nor this sampler enter the image transform or export path.

## Colour pipeline

This is a **display-referred SDR creative grading tool**, not a clone of Resolve's proprietary maths, a RAW processor, or an HDR mastering system.

`src/engine.js` is the authoritative transform:

1. RGB exposure multiplier and relative temperature/tint balance.
2. Lift, gamma, gain, and offset, each with independent wheel balance.
3. Contrast about 0.5 and brightness.
4. Smooth shadow/highlight and black/white weighting.
5. Per-channel RGB multipliers.
6. Luma-weighted saturation, adaptive vibrance, YIQ chroma hue rotation.
7. Selective HSL colour mixer with smoothly overlapping, circular hue ranges.
8. Luminance offset, master curve, then per-channel curves.
9. Clamp to `[0, 1]`.

`src/hsl.js` implements the selective stage once for CPU, GPU-LUT preview, and export. Hue values map to ±45 degrees; saturation is multiplicative; lightness blends toward black or white. Neighbouring colour controls are blended using a smoothstep on circular hue intervals. A neutral chroma guard is inactive through `1/16` RGB chroma and ramps smoothly to full effect at `0.25`: this protects not just exact gray pixels, but also surrounding lattice vertices, preventing trilinear interpolation from introducing colour into off-grid grays even in a 17³ LUT. Zero or missing HSL values skip the stage completely, preserving existing grades. HSL lightness is not the same as the existing Rec.709-weighted global luminance control.

All lattice values come from this function. The `.cube` writer emits `LUT_3D_SIZE`, `DOMAIN_MIN/MAX`, sanitized `TITLE`, and seven-decimal RGB entries in **red-fastest, green-next, blue-slowest order**. Identity grades export identity LUTs. There are no CSS filter approximations in the graded viewer.

`src/lut.worker.js` generates lattices off the main thread. `src/renderer.js` uploads RGBA32F 3D textures to WebGL 2 and performs explicit eight-sample trilinear interpolation with `texelFetch`. No optional floating-point linear-filtering extension is needed. The normal preview uses 33³; export testing uses the actual chosen size. The CPU fallback uses the same interpolation at reduced preview resolution. Unchanged paused frames are not reprocessed, video preview is capped at 30 fps (10 fps fallback), and preview pixels are bounded to the fitted display size and device pixel ratio. Export always evaluates the full requested lattice, regardless of preview resolution.

Scopes use a 160×90 sampled preview and pixel-buffer density accumulation. They are responsive decision aids, **not calibrated broadcast measurement instruments**. Parade and waveform labels map normalized RGB to 0–1023; the underlying sampled image is 8-bit browser output. Scopes update with the displayed comparison mode.

### Interoperability

Import the LUT as a full-range creative 3D LUT into Resolve, Premiere, After Effects, Final Cut Pro, FFmpeg, or another `.cube` consumer. Match the RGB input colour space and data range. For log or HDR sources, first normalize to SDR Rec.709 in a colour-managed editor, then apply the creative LUT. Chromatic does not infer camera log curves or apply an input gamut transform. Browser decoding, OS display profiles, editor colour management, and interpolation choice can otherwise cause differences. Textures and LUT calculations are full-range RGB; no video encoding, spatial adjustments, audio effects, or project metadata is included in the LUT.

## Validation

```sh
npm test                         # Numerical LUT tests + safe publication tests
npm run dev                      # Leave running in another terminal
npm run test:browser              # Actual Chromium workflow, GPU, fallback, responsive tests
npm run test:skin                 # Skin scope, graded ROI, mouse/touch/keyboard, GPU/CPU
npm run test:release              # Actual checked-in Pages release on plain static hosting
FFMPEG_PATH=/path/to/ffmpeg npm run test:external
```

The Linux browser suite uses packaged Chromium and extracts its runtime libraries into the OS temporary directory; browser downloads from an external CDN are not necessary. On macOS/Windows, install the Playwright Chromium browser with `npx playwright install chromium`. `QA_CPU=1 npm run test:browser` forces compatibility mode for the main workflow. Screenshots and downloaded QA outputs are ignored under `.playwright/`.

Automated checks cover:

- Identity, lattice dimensions, red-fastest order, all scalar controls, all wheels, curve channels, finite/clamped output, title safety, and preview vs serialized export sampling.
- All 24 selective HSL controls, unrelated-colour isolation, RGB/HSL round-trip, gray protection (including off-grid LUT interpolation), red-wrap continuity, migration of old/partial settings, and 17³/33³/65³ HSL serialization parity.
- Browser HSL swatches, independent per-colour settings, per-colour/all-colour reset, undo, reload persistence, touch layouts, exported values matching the saved transform, and readable wheel labels.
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

- `studio.html` — editable HTML entry; Vite serves it at `/` during development.
- `index.html`, `assets/`, `media/`, `.nojekyll` — compiled GitHub Pages publication.
- `scripts/publish-pages.mjs` — restricted, reproducible publication sync and freshness check.
- `src/App.jsx` — workspace, media lifecycle, project state, undo/redo, export flow.
- `src/components.jsx` — accessible controls, wheels, curves, sampled monitors.
- `src/engine.js` — deterministic CPU grading, LUT sampling, `.cube` serialization.
- `src/hsl.js` — selective hue/saturation/lightness transform, colour ranges, and saved-setting normalization.
- `src/renderer.js` — WebGL 2 preview and Canvas 2D fallback.
- `src/lut.worker.js` — background lattice generation and serialization.
- `src/style.css` — desktop and mobile workspace layouts.
- `tests/` — numerical, browser, and independent FFmpeg tests.

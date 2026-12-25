# ImageSplit

A responsive local image splitter built with React, TypeScript, Vite and browser workers. Static hosting is sufficient. No accounts, application server, third-party runtime scripts or file uploads are required.

## Run and build

Use Node.js 24 and npm. Run `npm ci` and `npm run dev` to develop locally. Run `npm run build` to generate a production site in `dist/`, then `npm run preview` to serve the build locally. Serve over HTTP or HTTPS because module workers need an origin.

### GitHub Pages

GitHub Pages publishes the root of `main` at `/ImageSplit/`. Keep the publishing source set to **Deploy from a branch**, branch **main**, folder **/ (root)**. No additional deployment credentials are required.

Edit the files in `src/` and `public/`, run `npm run build`, then commit the generated root `index.html` and `dist/` alongside the source. The root entry resolves assets relative to `./dist/`. The verification workflow checks that tracked build files match the source and runs layout and browser tests on pull requests.

For another static host, publish just the contents of `dist/`. Asset URLs are relative so the site works under `/ImageSplit/` or at the domain root.

### Tests

- `npm test` runs the layout tests, including fractional grids, physical units, overlap, borders and export safety limits.
- Run `npm run build` before `npm run test:browser`. Playwright requires a Chromium installation. Run `npx playwright install chromium` once or point `CHROMIUM_PATH` at a local Chromium executable.
- The browser tests check decoded PNG pixels, transparency, PDF dimensions, custom cuts, single-tile WebP export, cancellation, local history, direct streaming and narrow viewports.

## Using the workspace

Upload, drag or paste one image. The initial Positano sample is an AI-generated illustration of the workflow. Grid supports fractional counts. Size uses pixels, centimeters, meters or inches at the chosen resolution. Custom cuts can be dragged or adjusted with arrow keys. Numbers run from left to right, then top to bottom.

Choose **No border** for the original tile dimensions or **With border** to add 1–500 pixels on each side. The default border is white and 8 pixels wide. Choose a color or enter a six-digit hex code. An overlap extends the right and bottom crop edges before the border is applied. Borders expand PDF page dimensions as well. Cut guides and numbers are preview only.

Click an individual tile to save its image. Download ZIP saves all tiles as PNG, JPG or WebP. PDF exports one page per tile with JPEG compression at the selected quality. All PDF pages share the width of the widest tile and height of the tallest tile, including borders. Choose **Left**, **Center** (default) or **Right** under **PDF alignment** to position narrower tiles without scaling them. Shorter tiles align to the top with blank space below. Select **Fix an existing PDF** to correct a previously exported document locally without resampling its images. JPG and PDF flatten transparency onto white. Print DPI controls physical size conversion and PDF page size, not embedded raster metadata.

## Capacity and privacy

A worker decodes the source and renders a preview capped at 2,048 pixels on its longest side. A fresh worker decodes the original once per export and reuses one tile canvas. ZIP and PDF output is written sequentially. Standard downloads still need space for the final Blob. In supported secure contexts, Advanced options offers direct disk streaming through a file picker. Cancel stops the active worker and aborts the file stream.

The worker checks common image headers. For baseline grayscale or RGB JPEGs and non-interlaced PNGs over 64 MP, it reads source bytes in 1 MiB blocks and processes RGBA strips up to 2 MiB. The preview samples from the source. Exports use original pixels with an in-memory strip cache of at most 32 million pixels. The suggested grid lets neighboring tiles share decoded rows. Layouts with taller tiles can require additional passes.

The streaming path accepts up to 1,200 megapixels and 200,000 pixels per side. Progressive JPEG, interlaced PNG, rotated EXIF and other formats use the browser decoder, which may require a full bitmap and is limited to 400 MP when header dimensions are available. The worker uses 8-bit RGBA without ICC profile conversion for streamed images. Export limits are 64 MP per tile, 10,000 tiles and 1,500 MP total including borders and overlap. Available memory, browser limits and supported codecs still matter. Above 500 tiles, the preview shows guides only.

Image bytes never leave the browser. History stores names, dimensions, timestamps and settings for the 20 latest exports in local storage, if available. Clear history removes them. The theme preference is stored separately.

### Rebuilding the large image decoder

The versioned `src/scanlines.wasm` runs only in the image worker. Regular builds need no native toolchain. To update the module, use Zig 0.14.1, curl, tar, sha256sum and Bash on Linux. Run `bash native/build.sh`, then `npm run build` and the tests. The script checks the pinned source archives and compiles the reader with IJG libjpeg 9f, libpng 1.6.59 and zlib 1.4. This software is based in part on the work of the Independent JPEG Group. See `public/THIRD-PARTY-NOTICES.txt`.

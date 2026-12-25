# ImageSplit

A responsive local image splitter built with React, TypeScript, Vite and browser workers. Static hosting is sufficient. No accounts, application server, third-party runtime scripts or file uploads are required.

## Run and build

Use Node.js 24 and npm. Run `npm ci` and `npm run dev` to develop locally. Run `npm run build` to generate a production site in `dist/`, then `npm run preview` to serve the build locally. Serve over HTTP or HTTPS because module workers need an origin.

### GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** before merging the upgrade. The root HTML loads development source, so publish only the compiled files from `dist/`.

The **Build and deploy ImageSplit** workflow runs unit tests, builds the application and runs browser tests on pull requests to `main`. A push to `main` or a manual run on `main` also publishes the tested build to GitHub Pages. Pull requests cannot deploy.

For another static host, publish the contents of `dist/`. Asset URLs are relative so the site works under `/ImageSplit/` or at the domain root.

### Tests

- `npm test` runs the layout tests, including fractional grids, physical units, overlap, borders and export safety limits.
- Run `npm run build` before `npm run test:browser`. Playwright requires a Chromium installation. Run `npx playwright install chromium` once or point `CHROMIUM_PATH` at a local Chromium executable.
- The browser tests check decoded PNG pixels, transparency, PDF dimensions, custom cuts, single-tile WebP export, cancellation, local history, direct streaming and narrow viewports.

## Using the workspace

Upload, drag or paste one image. The initial Positano sample is an AI-generated illustration of the workflow. Grid supports fractional counts. Size uses pixels, centimeters, meters or inches at the chosen resolution. Custom cuts can be dragged or adjusted with arrow keys. Numbers run from left to right, then top to bottom.

Choose **No border** for the original tile dimensions or **With border** to add 1–500 pixels on each side. The default border is white and 8 pixels wide. Choose a color or enter a six-digit hex code. An overlap extends the right and bottom crop edges before the border is applied. Borders expand PDF page dimensions as well. Cut guides and numbers are preview only.

Click an individual tile to save its image. Download ZIP saves all tiles as PNG, JPG or WebP. PDF exports one page per tile with JPEG compression at the selected quality. Edge tiles and PDF pages keep their actual cropped dimensions. JPG and PDF flatten transparency onto white. Print DPI controls physical size conversion and PDF page size, not embedded raster metadata.

## Capacity and privacy

A worker decodes the source and renders a preview capped at 2,048 pixels on its longest side. A fresh worker decodes the original once per export and reuses one tile canvas. ZIP and PDF output is written sequentially. Standard downloads still need space for the final Blob. In supported secure contexts, Advanced options offers direct disk streaming through a file picker. Cancel stops the active worker and aborts the file stream.

The app checks common image headers before decoding. It allows up to 180 megapixels per source, 64 megapixels per tile, 10,000 tiles and 600 megapixels of combined output. These are ceilings. A full decoded bitmap is still required, so available device memory, supported codecs and browser canvas limits can impose lower limits. 120 megapixels typically need at least 480 MB for the decoded source alone. Large jobs work best on desktop. Above 500 tiles, the preview shows guides only.

Image bytes never leave the browser. History stores names, dimensions, timestamps and settings for the 20 latest exports in local storage, if available. Clear history removes them. The theme preference is stored separately.

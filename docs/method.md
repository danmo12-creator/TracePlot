# Measurement notes

[TracePlot](../README.md) · [中文说明](../README.zh-CN.md) · [Numerical implementation](../src/core.mjs)

## Calibration

The top-left pixel center is (0, 0). Pixel Y increases downward. Let A and B be the X tick locations, C and D the Y tick locations, u = B − A and v = D − C. Using the scalar 2D cross product, a point P has fractions

```text
s = cross(P − A, v) / cross(u, v)
t = cross(u, P − C) / cross(u, v)
```

Each fraction is interpolated between the corresponding readings, in log₁₀ space for a log axis. Readings can decrease from the first to the second anchor. The X and Y tick pairs can live on different edges of the plot. Long dark rows and columns supply an initial frame guess. Tick values always come from the user.

Use widely separated ticks. Keep the two pairs on straight, nonparallel axes. The model handles rotation and affine shear. Perspective, discontinuous axes and polar plots need different transforms.

## Extracting a curve

The calibrated X span in pixels is divided into `ceil(length / spacing)` intervals. Both endpoints are sampled. Spacing refers to the original raster. A log axis therefore produces geometrically spaced X values. Each scan runs along calibrated Y from the first to the second tick.

1. Exclude masked rectangles. Compare each sampled pixel with the chosen RGB color using Euclidean distance. A tolerance of 56 is measured in RGB units.
2. Group adjacent matching pixels into bands. Within each band use the weighted center of the sampled pixels along the Y axis. The pixel weight is `1 − distance² / (tolerance² + 1)`. The X coordinate stays on the requested scan line. Keep at most 24 bands per column.
3. Use dynamic programming to find a path through columns with observations. Local cost penalizes poor color match and excessive width. Transition cost increases with absolute slope and its square. This encourages continuity through a same-colored legend, though a mask is more reliable.
4. A scan without a match contributes a gap. The path can resume after the gap. No Y value is imputed. Multiple bands, unusually thick traces or weak matches trigger review. A contiguous run of single-band scans is also flagged when both ends adjoin two nearby bands. The proximity threshold is one sample spacing plus half the two widths and one pixel. A gap terminates the run. This heuristic cannot assign curve identity at a crossing.

The tracer expects a single Y at each X. Crossings of identical colors, dotted lines, hysteresis loops, black axes and error bars require care. Separate branches manually. Narrow peaks can be missed at large spacings. Review points near extrema, endpoints and overlaps even when there is no flag.

## Output semantics

| Field | Definition |
| --- | --- |
| `series` | User-visible series name. Give series distinct names before combining tables. |
| `x`, `y` | Calibrated readings in the original units, ordered by ascending X within each series |
| `status` | `auto` for an automatic estimate, `check` for review, `manual` for an added or moved point, `gap` for an empty scan |
| `pixel_x`, `pixel_y` | Image-space sample position, empty for gaps |
| `y_per_pixel` | Largest magnitude of a local Y change after a one-pixel shift normal to u, evaluating both signs |
| `reference_y` | Reference interpolated at the row's X, empty outside the reference domain |
| `y_minus_reference` | Signed difference, empty when either value is missing |
| `x_label`, `y_label` | Axis names and units supplied by the user |

The sensitivity describes one geometric perturbation. It excludes uncertainty in the tick marks, line width, color selection, compression, interpolation and the underlying experiment. Many decimal places preserve calculations across exports. Do not interpret them as measurement precision.

Use two numeric columns with a decimal point, unique X values and at most 100,000 reference rows. Each curve has its own reference. Sort order is normalized. Interpolation is linear in the supplied data units, including on logarithmic displays. Sparse reference lines on a log display can look different from the numerical interpolation between their vertices. For signed residuals e over matching, non-missing rows, the reported statistics are

```text
MAE  = mean(abs(e))
RMSE = sqrt(mean(e²))
bias = mean(e)
```

Each row contributes once, including `check` and `manual`. These are unweighted point summaries. Changing spacing or using logarithmic axes changes how densely different parts of the domain contribute. Compare the same range, units and sampling design across studies.

The project records the last automatic settings per curve under `tracedWith`. Recalibration remaps the existing pixel positions. Run the tracer again to resample on new scan lines. Undo history and view state are session-only.

## Tests with known answers

### Clean synthetic spectra

Run `node --test`. The [test source](../test/core.test.mjs) rasterizes three isolated spectra into solid three-pixel lines, with exact calibration and a three-pixel stride. There is no compression, legend or occlusion in this specific test. Each height uses a Y span of 1.2, so a nearest-pixel center has a half-pixel error bound of 0.6 / height.

| Axis span in px | Samples across 3 spectra | MAE | Maximum absolute error |
| --- | ---: | ---: | ---: |
| 360 × 180 | 363 | 0.001652 | 0.003331 |
| 720 × 360 | 723 | 0.000831 | 0.001660 |
| 1440 × 720 | 1443 | 0.000417 | 0.000833 |

The tests also cover fractional tick positions, distractors, masks, missing spans, oblique and reversed axes, log transforms, reference parsing and export integrity. This table isolates pixel quantization. It cannot predict performance on arbitrary published figures.

### Independent figure

[make_figure.py](../examples/make_figure.py) creates a synthetic curve sampled at 1 K increments from 300 to 800 K. The arbitrary function is `0.32 + 0.0012(t − 300) + 0.15 sin((t − 300) / 110)`. It makes no experimental or physical claim.

Use the committed PNG for a like-for-like check. Regenerating with different fonts or Matplotlib versions can change the frame geometry. The supplied PNG was rendered with Matplotlib 3.11.2. Follow the [example procedure](../README.md#a-test-you-can-repeat). The Python checker works on either a CSV or ZIP and compares against the piecewise linear reference table. It checks coverage and flags gross calibration errors. Its thresholds are specific to this fixture.

## Browser checks

The default build and tests use Node.js alone. For an optional end-to-end check, install `puppeteer-core` locally and point `CHROME_PATH` to a Chrome or Chromium executable. Run from the repository root.

```sh
npm install --no-save --package-lock=false puppeteer-core
node tools/browser-smoke.mjs
node tools/pdf-smoke.mjs
```

The test opens the committed HTML via a local file URL and writes downloads to a fresh subdirectory of `artifacts/`. It checks the demo, largest residual, undo, notes, the test figure and its reference, export, project reopening, viewport width at 390 px and absence of HTTP requests. To check the Chinese-first build instead, run `node build.mjs --zh TracePlot.local.html` followed by `node tools/browser-smoke.mjs TracePlot.local.html`.

The PDF check builds synthetic files locally. It exercises page selection, reverse dragging, DPI changes, output size and color, cancellation, malformed input, a narrow viewport and a trace against the reference CSV. It also checks that no HTTP requests occur. Run `node tools/pdf-smoke.mjs TracePlot.local.html` for the Chinese build.

## PDF rendering

The preview is capped at 1,500 pixels on its longer side. The preview transform fills both integer canvas dimensions, so pointer fractions map to the rotated page without a rounding strip. At import, TracePlot rounds the bounds outward and renders at the selected dpi directly into a crop-sized canvas. Sampling still uses image pixels, so changing dpi can change the number of samples. Check ticks and lines against the original before measuring.

The [bundled renderer](../vendor/pdfjs/README.md) runs locally and can fall back to the main thread on file URLs. Complex pages may take time. External font packs, character maps and optional WebAssembly decoders are not included. Images above 40 megapixels may be omitted. The importer blocks a page on recognized PDF.js image omission or decode warnings. Some missing content, fonts and substitutions may go unreported. Use a screenshot when the preview differs from the original.

New PDF crops include optional `pdfSource` metadata in the version 1 project. The page is one-based. The crop's x and y are offsets from the top left of the rotated page at the selected dpi, in pixels. Width and height are stored as w and h. The record also stores the local filename, rotation in degrees and PDF.js version. Review this metadata before sharing.

## Practical limits

One input image per project. For the browser import, use 24–10,000 pixels per side, at most 20 megapixels, and files up to 96 MiB. Transparency is composited onto white. Very large projects consume more memory because the project embeds a PNG. Crop before import and check that a large project reopens before discarding work. The app makes no remote service calls. A user-initiated copy or export puts the chosen data on the clipboard or filesystem.

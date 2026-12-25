# TracePlot

**TracePlot digitizes curves from scientific figures, compares them with simulation results, and exports reproducible research bundles.** It runs offline as a single HTML file, in English and Simplified Chinese.

[中文说明](README.zh-CN.md) · [Try the validation figure](examples/power-factor.png) · [Reference data](examples/reference.csv) · [How the measurements work](docs/method.md)

![TracePlot tracing three synthetic photoluminescence spectra from an image](docs/traceplot.png)

You have a screenshot from a paper and a table from a simulation. Where do the two disagree most? TracePlot puts the simulated values over the figure, computes the residual at each sampled X, and takes you from the largest discrepancy back to its source pixel.

## Try it in 30 seconds

1. Download [index.html](index.html) with GitHub’s **Download raw file** button, or open it from the unzipped repository. Double-click the file in a recent desktop browser. No server, account, package install or network connection is needed.
2. Choose **Compare → Try example**. The dashed reference is deliberately shifted from the synthetic blue spectrum. Click **max |ΔY|** to locate the largest discrepancy on the plot.
3. Choose **Export → Research bundle**. Open `data.csv` in a spreadsheet. Reopen `project.trace.json` in TracePlot to inspect the original pixels, axis anchors and manual edits.

## Bring your own plot

- **Import** a PDF or drop a PNG, JPEG or WebP. You can also paste a screenshot. Work with one Cartesian plot at a time.
- **Calibrate** two known ticks on each axis. Check the proposed frame and type the actual readings. Choose linear or base-10 logarithmic independently. Reversed and tilted axes work.
- **Trace** one color at a time. Use the eyedropper and mask the legend with **M**. Decrease spacing for narrow peaks. A new trace replaces that curve’s points, including manual edits.
- **Review** orange marks and missing values. Select a row to find a point, drag to adjust it, or use **P** to add one. **Copy X,Y** puts two tab-separated columns on the clipboard.
- **Compare** with a CSV, TSV, TXT or DAT file, or paste two columns. Use the same units. The first two columns must be numeric X and Y, with distinct X. Leading text headers and `%` or `#` comment lines are accepted. See [reference.csv](examples/reference.csv).
- **Keep a record** in **Export → Source & notes**. Record the DOI, panel, units, reference source and any judgment calls. Save before closing the tab. The app holds the current project in memory.

## From paper to plot

Drop a local PDF, pick a page and drag around one panel, including both axes and their tick labels. Start at 300 dpi. Choose 150 dpi for large plots or 450 dpi for fine vector lines. Redraw the box if necessary, then select **Import selection** and check the calibration. **Cancel** keeps the current project.

The browser renders the selection locally. The project stores the crop, source filename, page number, rotation, dpi, crop bounds and PDF.js version. The paper stays on your device. The file limit is 96 MiB and the crop must fit within 20 megapixels and 24–10,000 pixels per side. Increasing dpi cannot recover missing scan detail. For password-protected files, missing glyphs or incorrectly rendered images, close the dialog and paste a screenshot from your PDF viewer.

If PDF.js reports an omitted or undecodable image, TracePlot blocks that page. Choose another page or paste a screenshot. Always check the preview against the paper, especially fonts and fine lines. If your browser lacks the required PDF features, image import still works.

When two nearby bands of the same color merge and separate again, the joined interval can be flagged for review. Check which branch the trace follows on both sides. Fully hidden values cannot be recovered from a raster.

## What travels with the data?

| Bundle file | What a collaborator can check |
| --- | --- |
| `data.csv` | Every series, X, Y, status, source pixels, one-pixel sensitivity, reference Y, residual and axis labels |
| `project.trace.json` | Reopenable image, ticks, masks, current settings, last extraction settings, points, notes and reference rows |
| `source.png` | The decoded figure on a white background |
| `replot.py` | Embedded numeric snapshot, plots and residuals. Runs independently of the CSV |
| `README.txt` and optional `citation.txt` | Interpretation notes and the source information you supplied |

Run these commands inside the extracted bundle. Statistics use the Python standard library. Rendering also requires Matplotlib 3.6+.

```sh
python replot.py --stats-only
python -m pip install "matplotlib>=3.6"
python replot.py
```

The last command writes `replot.png` at 300 dpi and an editable `replot.svg`. The research bundle and project include the figure and reference data. Check redistribution rights before sharing them. The standalone CSV omits the image.

## A test you can repeat

The [synthetic power-factor plot](examples/power-factor.png) has a known 501-row [reference](examples/reference.csv). It is a software test, with arbitrary units. In a local Chrome run on the supplied 1190 × 765 image, the default frame and 10 px spacing produced these results for Y on a 0–1 scale.

| Valid / sampled | MAE | RMSE | Signed bias | Maximum absolute error |
| ---: | ---: | ---: | ---: | ---: |
| 106 / 108 | 0.000291 | 0.000363 | +0.000118 | 0.000854 |

The two endpoints were obscured by the frame and are blank. This is one clean raster. Dense crossings, compression, thick traces and calibration errors can dominate on real papers. **Digitized readings are estimates.** Cite the source figure, report how you extracted the data and prefer the authors’ raw data when available.

To reproduce, import the PNG. Keep the proposed ticks, enter X from 300 to 800 and Y from 0 to 1, then trace the purple line. Import the reference under **Compare** and export a ZIP. Check the result independently with Python 3.

```sh
python examples/check_export.py path/to/power-factor_trace.zip
```

The checker reads `data.csv`, interpolates the supplied reference independently and verifies the exported residuals. See [measurement details and limitations](docs/method.md) for coverage, sampling and additional benchmarks.

## Contribute

The app bundles [PDF.js](vendor/pdfjs/README.md) and loads it on the first PDF import. Edit `src/` and regenerate the single-file distribution with Node.js 22+. No package install is required for this build.

```sh
node build.mjs
node --test
node build.mjs --check
```

- [core.mjs](src/core.mjs) handles calibration, color tracing and numerical comparison.
- [outputs.mjs](src/outputs.mjs) writes CSV, Python and ZIP files. The demo [renders its own source image](src/demo.mjs) before calling the same tracer.
- [Browser checks](docs/method.md#browser-checks) exercise both languages, local imports, downloads, undo, project reopening and a mobile viewport.
- For a tracing bug, please include a shareable minimal crop or synthetic example, axis readings, color, spacing and the expected result. Keep confidential figures and unpublished data out of public issues.

[MIT license](LICENSE) for TracePlot and its synthetic examples. The bundled PDF.js modules use the [Apache 2.0 license](vendor/pdfjs/LICENSE).

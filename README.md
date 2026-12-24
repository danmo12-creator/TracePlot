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

- **Paste or drop** a PNG, JPEG or WebP. Crop to a single Cartesian plot. For a PDF, capture a high-resolution screenshot.
- **Calibrate** two known ticks on each axis. Check the proposed frame and type the actual readings. Choose linear or base-10 logarithmic independently. Reversed and tilted axes work.
- **Trace** one color at a time. Use the eyedropper and mask the legend with **M**. Decrease spacing for narrow peaks. A new trace replaces that curve’s points, including manual edits.
- **Review** orange marks and missing values. Select a row to find a point, drag to adjust it, or use **P** to add one. **Copy X,Y** puts two tab-separated columns on the clipboard.
- **Compare** with a CSV, TSV, TXT or DAT file, or paste two columns. Use the same units. The first two columns must be numeric X and Y, with distinct X. Leading text headers and `%` or `#` comment lines are accepted. See [reference.csv](examples/reference.csv).
- **Keep a record** in **Export → Source & notes**. Record the DOI, panel, units, reference source and any judgment calls. Save before closing the tab. The app holds the current project in memory.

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

The app uses browser APIs and has no runtime dependencies. Edit `src/` and regenerate the single-file distribution with Node.js 22+.

```sh
node build.mjs
node --test
node build.mjs --check
```

- [core.mjs](src/core.mjs) handles calibration, color tracing and numerical comparison.
- [outputs.mjs](src/outputs.mjs) writes CSV, Python and ZIP files. The demo [renders its own source image](src/demo.mjs) before calling the same tracer.
- [Browser checks](docs/method.md#browser-checks) exercise both languages, local imports, downloads, undo, project reopening and a mobile viewport.
- For a tracing bug, please include a shareable minimal crop or synthetic example, axis readings, color, spacing and the expected result. Keep confidential figures and unpublished data out of public issues.

[MIT license](LICENSE) · The license applies to the software and included synthetic examples.

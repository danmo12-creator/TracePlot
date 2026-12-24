"""Check a TracePlot CSV or bundle against the shipped test data, using stdlib."""
import argparse
import bisect
import csv
import io
import math
import statistics
import zipfile
from pathlib import Path


def read_export(path):
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as bundle:
            raw = bundle.read("data.csv")
    else:
        raw = path.read_bytes()
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def verify(path):
    with Path(__file__).with_name("reference.csv").open(encoding="utf-8") as f:
        pairs = [tuple(map(float, row)) for row in csv.reader(f) if row and not row[0].startswith("%")]
    xs, ys = zip(*pairs)
    rows = read_export(path)
    if len({row["series"] for row in rows}) != 1 or len(rows) < 10:
        raise ValueError("Export one curve from power-factor.png with at least ten samples.")
    errors = []
    observed = []
    checked = 0
    for row in rows:
        x = float(row["x"])
        if not xs[0] <= x <= xs[-1]:
            raise ValueError("Expected X within 300–800 K.")
        if row["status"] == "gap":
            if row["y"] or row["y_minus_reference"]:
                raise ValueError("A missing point carries a Y or residual.")
            continue
        i = max(bisect.bisect_left(xs, x) - 1, 0)
        a = (x - xs[i]) / (xs[i + 1] - xs[i])
        expected = ys[i] * (1 - a) + ys[i + 1] * a
        delta = float(row["y"]) - expected
        if row["reference_y"] or row["y_minus_reference"]:
            if (abs(float(row["reference_y"]) - expected) > 1e-9 or
                    abs(float(row["y_minus_reference"]) - delta) > 1e-9):
                raise ValueError(f"Reference or residual disagrees with calibration test at {x}.")
            checked += 1
        observed.append(x)
        errors.append(delta)
    if not errors:
        raise ValueError("No valid samples.")
    mae = statistics.mean(map(abs, errors))
    rmse = math.sqrt(statistics.mean(e * e for e in errors))
    bias = statistics.mean(errors)
    print(f"valid {len(errors)}/{len(rows)}   residuals cross-checked {checked}")
    print(f"MAE {mae:.9f}   RMSE {rmse:.9f}   bias {bias:+.9f}   max {max(map(abs, errors)):.9f}")
    if len(errors) < 0.9 * len(rows) or max(observed) - min(observed) < 450 or not mae <= 0.002:
        raise SystemExit("Check the tick positions, color and range against the shipped figure.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    verify(parser.parse_args().export)

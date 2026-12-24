"""Regenerate a synthetic test case. Only this step requires Matplotlib."""
from pathlib import Path
from math import sin

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt

HERE = Path(__file__).resolve().parent


def signal(t):
    return 0.32 + 0.0012 * (t - 300) + 0.15 * sin((t - 300) / 110)


if __name__ == "__main__":
    x = range(300, 801)
    y = [signal(t) for t in x]
    fig, ax = plt.subplots(figsize=(7, 4.5), dpi=170, layout="constrained")
    ax.plot(x, y, lw=2.4, color="#a733bf")
    ax.set(xlim=(300, 800), ylim=(0, 1), xlabel="Temperature (K)",
           ylabel="Power factor (a.u.)")
    fig.savefig(HERE / "power-factor.png", dpi=170)
    with (HERE / "reference.csv").open("w", encoding="utf-8", newline="\n") as out:
        out.write("% Synthetic test function, arbitrary units\n")
        out.write("% Temperature (K),Power factor (a.u.)\n")
        for t, value in zip(x, y):
            out.write(f"{t}, {value}\n")

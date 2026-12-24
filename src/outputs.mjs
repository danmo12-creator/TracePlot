import { calibration, readings } from './core.mjs'

const cleanNumber = n => n==null || !Number.isFinite(n) ? '' : Number(n.toPrecision(12)).toString()
function field(s,sep) {
  const text=String(s).replace(/[\r\n\t]/g,' ').replace(/^\s*[=+@-]/,m=>"'"+m)
  return sep==='\t'?text:'"'+text.replaceAll('"','""')+'"'
}
export function xyTable(curve,cal) {
  const rows=readings(curve,cal).map(r=>cleanNumber(r.x)+'\t'+cleanNumber(r.y))
  return ['X\tY',...rows].join('\r\n')+'\r\n'
}

export function table(project,sep=',') {
  const cal=calibration(project.axes)
  const rows=[['series','x','y','status','pixel_x','pixel_y','y_per_pixel','reference_y','y_minus_reference','x_label','y_label']]
  for(const curve of project.curves) {
    for(const r of readings(curve,cal)) {
      rows.push([field(curve.name,sep),cleanNumber(r.x),cleanNumber(r.y),r.kind,
        ...[r.px,r.py,r.sensitivity,r.ref,r.delta].map(cleanNumber),
        field(project.axes.x.label,sep),field(project.axes.y.label,sep)])
    }
  }
  return rows.map(row=>row.join(sep)).join('\r\n')+'\r\n'
}

export function pythonScript(project) {
  const cal=calibration(project.axes)
  const payload={
    axes:project.axes,
    curves:project.curves.map(c=>({name:c.name,color:c.color,ref:c.ref,
      data:readings(c,cal).map(r=>[r.x,r.y,r.delta,r.kind])}))
  }
  // Double JSON encoding keeps all user text out of Python syntax.
  const safe=JSON.stringify(JSON.stringify(payload)).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))
  return `"""TracePlot | python replot.py [--stats-only]
Digitized values. Gaps remain NaN, flagged points are included.
Use Python 3.9+ and matplotlib >= 3.6 for SVG and PNG output.
"""
import json
import math
import sys
from pathlib import Path

data = json.loads(`+safe+`)
for curve in data["curves"]:
    residuals = [r[2] for r in curve["data"] if r[2] is not None]
    n = len(residuals)
    print(curve["name"], "valid", sum(r[1] is not None for r in curve["data"]))
    if n:
        print("n", n, "MAE", sum(map(abs, residuals))/n,
              "RMSE", math.sqrt(sum(d*d for d in residuals)/n),
              "bias", sum(residuals)/n)

if "--stats-only" in sys.argv:
    raise SystemExit(0)
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from matplotlib.font_manager import fontManager

available = {font.name for font in fontManager.ttflist}
candidates = ["DejaVu Sans", "Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC", "SimHei"]
plt.rcParams.update({"svg.fonttype": "none", "text.parse_math": False,
                     "font.family": [font for font in candidates if font in available]})
compare = any(r[2] is not None for c in data["curves"] for r in c["data"])
if compare:
    fig, (ax, errors) = plt.subplots(2, 1, sharex=True, height_ratios=[3, 1],
                                   figsize=(7.2, 6), layout="constrained")
    errors.axhline(0, color="0.55", lw=0.8, ls="--")
    errors.set_ylabel("Y − reference")
else:
    fig, ax = plt.subplots(figsize=(7.2, 4.5), layout="constrained")
for curve in data["curves"]:
    points = curve["data"]
    xs = [p[0] for p in points]
    ys = [math.nan if p[1] is None else p[1] for p in points]
    ax.plot(xs, ys, color=curve["color"], label=curve["name"], lw=1.7, marker=".", ms=3)
    if curve.get("ref"):
        ax.plot([p["x"] for p in curve["ref"]], [p["y"] for p in curve["ref"]],
                "--", color=curve["color"], lw=1, label=curve["name"]+" (reference)")
        if compare:
            delta = [math.nan if r[2] is None else r[2] for r in points]
            errors.plot(xs, delta, ".", ms=4, color=curve["color"])
for dim, axis in data["axes"].items():
    if dim not in ("x", "y"):
        continue
    getattr(ax, "set_"+dim+"scale")("log" if axis["log"] else "linear")
    getattr(ax, "set_"+dim+"lim")(axis["min"], axis["max"])
    target = errors if compare and dim == "x" else ax
    getattr(target, "set_"+dim+"label")(axis["label"])
ax.tick_params(direction="in", top=True, right=True)
ax.legend(frameon=False)
for ext in (".svg", ".png"):
    fig.savefig(Path(__file__).with_suffix(ext), dpi=300)
`
}

// Small ZIP writer. Store files verbatim, with UTF-8 names and CRC-32.
const crcTable=Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=n&1?0xedb88320^(n>>>1):n>>>1
  return n>>>0
})
export function zip(files) {
  const encoder=new TextEncoder(), chunks=[], directory=[]
  let offset=0, size=0
  const record=(n,fields)=>{
    const buf=new Uint8Array(n), v=new DataView(buf.buffer)
    for(const [pos,val,len] of fields) len===4?v.setUint32(pos,val,true):v.setUint16(pos,val,true)
    return buf
  }
  for(const [name,raw] of Object.entries(files)) {
    const filename=encoder.encode(name), bytes=typeof raw==='string'?encoder.encode(raw):raw
    let sum=0xffffffff
    for(const b of bytes) sum=crcTable[(sum^b)&255]^(sum>>>8)
    const common=[[4,20],[6,2048],[12,33],[14,~sum,4],[18,bytes.length,4],[22,bytes.length,4],[26,filename.length]]
    chunks.push(record(30,[[0,0x04034b50,4],...common]),filename,bytes)
    directory.push(record(46,[[0,0x02014b50,4],[4,20],...common.map(([p,v,l])=>[p+2,v,l]),[42,offset,4]]),filename)
    offset+=30+filename.length+bytes.length
    size+=46+filename.length
  }
  const n=directory.length/2
  return new Blob([...chunks,...directory,record(22,[[0,0x06054b50,4],[8,n],[10,n],[12,size,4],[16,offset,4]])],{type:'application/zip'})
}

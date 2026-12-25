// All pixel coordinates refer to pixel centers. Axes are two independent tick pairs.
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export const hex = rgb => '#' + rgb.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
export const rgb = color => color.slice(1).match(/../g).map(s => parseInt(s, 16))
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const cross = (a, b) => a.x*b.y - a.y*b.x
const sub = (a,b) => ({ x:a.x-b.x, y:a.y-b.y })

function scale(axis) {
  const {min, max, log} = axis
  if (![min,max].every(Number.isFinite) || min === max || (log && Math.min(min,max) <= 0))
    throw new Error('axisValues')
  const f = log ? Math.log10 : Number
  const a = f(min), length = f(max)-a
  if (!Number.isFinite(length) || !length) throw new Error('axisValues')
  return {
    value: t => log ? 10**(a+t*length) : a+t*length,
    fraction: value => (f(value)-a)/length
  }
}

export function calibration(axes) {
  const [a,b,c,d] = axes.p
  const u = sub(b,a), v = sub(d,c)
  const det = cross(u,v), w = dist(a,b), h = dist(c,d)
  if (!Number.isFinite(det) || Math.abs(det) < 0.12*w*h || Math.min(w,h)<5)
    throw new Error('axisGeometry')
  const x = scale(axes.x), y = scale(axes.y)
  const fraction = p => ({x:cross(sub(p,a),v)/det, y:cross(u,sub(p,c))/det})
  const offset = fraction(a).y
  const pixel = (s,t) => ({ x:a.x+s*u.x+(t-offset)*v.x, y:a.y+s*u.y+(t-offset)*v.y })
  const value = p => {
    const f = fraction(p)
    return {x:x.value(f.x), y:y.value(f.y)}
  }
  return {w,h,x,y,fraction,pixel,value,project:(X,Y)=>pixel(x.fraction(X),y.fraction(Y)),
    // Shift one pixel perpendicular to the X axis, the direction of greatest Y sensitivity.
    sensitivity: p => {
      const t = fraction(p).y, dt = w/Math.abs(det)
      return Math.max(Math.abs(y.value(t+dt)-y.value(t)), Math.abs(y.value(t-dt)-y.value(t)))
    }}
}

// Find long dark borders. This is a geometry proposal only, never OCR.
export function frame(image) {
  const {width:w,height:h,data} = image
  const rows = new Uint32Array(h), cols = new Uint32Array(w)
  for (let i=0; i<w*h; i++) {
    const j=i*4
    if (data[j]+data[j+1]+data[j+2]<435 && data[j+3]>128) {
      cols[i%w]++
      rows[Math.floor(i/w)]++
    }
  }
  function lines(counts, size) {
    const out=[]
    for (let i=0;i<counts.length;i++) {
      if (counts[i] < size*0.32) continue
      let sum=0, mass=0
      while (i<counts.length && counts[i]>=size*0.32) {
        sum+=i*counts[i]
        mass+=counts[i++]
      }
      out.push(sum/mass)
    }
    return out
  }
  const ys=lines(rows,w), xs=lines(cols,h)
  const x0=xs[0]??w*.12, y0=ys.at(-1)??h*.86
  function extent(index,size,stride,fallback) {
    let run=0
    for(let k=0;k<size;k++) {
      const j=4*(index+k*stride)
      if(data[j]+data[j+1]+data[j+2]<435) run++
      else run=0
      if(run>size*.15) return k-run+1
    }
    return fallback
  }
  const x1=xs.length>1 ? xs.at(-1) : w-1-extent(Math.round(y0)*w+w-1,w,-1,w*.06)
  const y1=ys.length>1 ? ys[0] : extent(Math.round(x0),h,w,h*.08)
  const ok=x1-x0>w*.2 && y0-y1>h*.2
  const [l,r,b,t]=ok?[x0,x1,y0,y1]:[w*.12,w*.94,h*.86,h*.08]
  return [{x:l,y:b},{x:r,y:b},{x:l,y:b},{x:l,y:t}]
}

export function palette(image) {
  const votes = new Map(), {width,height,data:d} = image
  for(let i=0;i<width*height;i+=Math.max(1,Math.floor(width*height/800000))) {
    const j=i*4, r=d[j], g=d[j+1], b=d[j+2]
    if (d[j+3]<200 || Math.max(r,g,b)-Math.min(r,g,b)<40) continue
    const key=(r>>4)*256+(g>>4)*16+(b>>4)
    const bin=votes.get(key)??[0,0,0,0]
    bin[0]+=r; bin[1]+=g; bin[2]+=b; bin[3]++
    votes.set(key,bin)
  }
  const result=[]
  for(const [r,g,b,n] of [...votes.values()].sort((a,b)=>b[3]-a[3])) {
    const color=[r/n,g/n,b/n]
    if(n<5 || result.length===6) break
    if (result.every(c=>Math.hypot(...c.map((v,i)=>v-color[i]))>75)) result.push(color)
  }
  return result.map(hex)
}

// Scan along calibrated Y. Runs are weighted by proximity to the target RGB.
function bands(image, cal, s, color, limit, mask) {
  const {width,height,data} = image, [r,g,b]=color
  const start=cal.pixel(s,0), end=cal.pixel(s,1), steps=Math.ceil(cal.h)
  const dx=(end.x-start.x)/steps, dy=(end.y-start.y)/steps
  const bands=[]
  let weight=0, sum=0, peak=0, widthPx=0, previous=-1
  for (let i=0;i<=steps+1;i++) {
    const x=Math.round(start.x+i*dx), y=Math.round(start.y+i*dy)
    let score=0
    if(i<=steps && x>=0 && y>=0 && x<width && y<height) {
      const j=(y*width+x)*4
      if(j===previous) continue
      previous=j
      const error=(data[j]-r)**2+(data[j+1]-g)**2+(data[j+2]-b)**2
      if(error<=limit && data[j+3]>=128 && !mask.some(m=>x>=m.x0&&x<=m.x1&&y>=m.y0&&y<=m.y1))
        score=1-error/(limit+1)
    }
    if(score>0) {
      weight+=score
      peak=Math.max(peak,score)
      // Use the actual sampled pixel center. Using the scan index instead
      // would systematically shift results for fractional tick positions.
      sum+=score*cal.fraction({x,y}).y
      widthPx++
    } else if(weight) {
      bands.push({y:sum/weight, penalty:1-peak, width:widthPx})
      weight=sum=peak=widthPx=0
    }
  }
  return bands.sort((a,b)=>a.penalty-b.penalty).slice(0,24)
}

// Viterbi path through observed columns. Gaps are explicit, never interpolated.
export function trace(image, axes, {color,tolerance,step}, mask=[]) {
  const cal=calibration(axes), target=rgb(color), columns=[]
  if (!(step>=1 && step<=2000 && tolerance>=1 && tolerance<=255)) throw new Error('settings')
  const n=Math.ceil(cal.w/step)
  let last=null
  for (let i=0;i<=n;i++) {
    const s=i/n, list=bands(image,cal,s,target,tolerance*tolerance,mask)
    const col={s,list}
    columns.push(col)
    if (!list.length) continue
    for (const band of list) {
      let best=last?Infinity:0
      if(last) for (const prev of last.list) {
        const slope=Math.abs(band.y-prev.y)*cal.h/(1+(s-last.s)*cal.w)
        const cost=prev.cost+slope*(1+.15*slope)
        if(cost<best) {best=cost;band.prev=prev}
      }
      band.cost=best+band.penalty+Math.max(0,band.width-12)*.03
    }
    last=col
  }
  let pick=last?.list.reduce((a,b)=>a.cost<=b.cost?a:b)
  for (let i=n;i>=0;i--) {
    const col=columns[i]
    if (!col.list.length) continue
    col.pick=pick
    pick=pick.prev
  }
  // At a same-color crossing, two nearby bands can briefly become one.
  // Flag the entire joined run, but never bridge a missing scan or a mask gap.
  function nearPair(col,band){
    if(!col||col.list.length<2)return false
    const spacing=cal.w/n
    return col.list.filter(b=>Math.abs(b.y-band.y)*cal.h<=spacing+(b.width+band.width)/2+1).length>=2
  }
  for(let i=0;i<columns.length;){
    if(columns[i].list.length!==1){i++;continue}
    const first=i
    while(i<columns.length&&columns[i].list.length===1)i++
    if(nearPair(columns[first-1],columns[first].pick)&&nearPair(columns[i],columns[i-1].pick)){
      for(let j=first;j<i;j++)columns[j].joined=true
    }
  }
  // Measure thickness normal to the local tangent so steep slopes are not flagged by default.
  function thick(i,band){
    const l=columns[i-1],r=columns[i+1]
    const slope=l?.pick&&r?.pick?(r.pick.y-l.pick.y)*cal.h/((r.s-l.s)*cal.w):0
    return band.width/Math.hypot(1,slope)>16
  }
  return columns.map(({s,pick,list,joined},i)=>pick
    ? {...cal.pixel(s,pick.y), kind:joined || list.length>1 || thick(i,pick) || pick.penalty>.85?'check':'auto', width:pick.width}
    : {s,kind:'gap'})
}

export function parseReference(text) {
  const rows=[]
  for (const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)) {
    const line=raw.trim()
    if (!line || /^[#%]/.test(line)) continue
    const cells=line.split(/[,;\t]/.test(line)?/[,;\t]/:/\s+/).map(s=>s.trim().replace(/^"|"$/g,''))
    const x=Number(cells[0]), y=Number(cells[1])
    if (!cells[0] || !cells[1] || !Number.isFinite(x) || !Number.isFinite(y)) {
      if(!rows.length && !Number.isFinite(x) && !Number.isFinite(y)) continue
      throw new Error('referenceFormat')
    }
    rows.push({x,y})
    if(rows.length>100000) throw new Error('referenceFormat')
  }
  rows.sort((a,b)=>a.x-b.x)
  if(rows.length<2 || rows.some((p,i)=>i && p.x===rows[i-1].x)) throw new Error('referenceFormat')
  return rows
}

export function interpolate(rows,x) {
  if(!rows?.length || !Number.isFinite(x)) return null
  const first=rows[0], last=rows.at(-1)
  const eps=Number.EPSILON*16*Math.max(Math.abs(first.x),Math.abs(last.x),Math.abs(x))
  if (x<first.x-eps || x>last.x+eps) return null
  if (x<=first.x) return first.y
  if (x>=last.x) return last.y
  let lo=0, hi=rows.length-1
  while(hi-lo>1) {
    const mid=(hi+lo)>>1
    if(rows[mid].x<=x) lo=mid
    else hi=mid
  }
  const a=rows[lo], b=rows[hi]
  return a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x)
}

export function readings(curve,cal) {
  return curve.points.map((p,index)=>{
    const gap=p.kind==='gap'
    const {x,y}=gap?{x:cal.x.value(p.s),y:null}:cal.value(p)
    const ref=interpolate(curve.ref,x)
    return {index,x,y,px:gap?null:p.x,py:gap?null:p.y,kind:p.kind,
      sensitivity:gap?null:cal.sensitivity(p),ref,delta:ref===null||gap?null:y-ref}
  }).sort((a,b)=>a.x-b.x)
}
export function metrics(rows) {
  const e=rows.map(r=>r.delta).filter(Number.isFinite), n=e.length
  const mean=f=>e.reduce((v,d)=>v+f(d),0)/n
  return n?{n,mae:mean(Math.abs),rmse:Math.sqrt(mean(d=>d*d)),bias:mean(d=>d)}:null
}

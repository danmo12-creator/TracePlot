import test from 'node:test'
import assert from 'node:assert/strict'
import {calibration,frame,trace,readings,parseReference,metrics,interpolate,palette} from '../src/core.mjs'
import {table,xyTable,pythonScript,zip} from '../src/outputs.mjs'
import {spectrum} from '../src/demo.mjs'

const axes={x:{min:0,max:100,log:false,label:'Time (s)'},y:{min:0,max:1,log:false,label:'I'},
  p:[{x:40,y:350},{x:640,y:350},{x:40,y:350},{x:40,y:50}]}
function canvas(width=700,height=400) {
  const data=new Uint8ClampedArray(width*height*4).fill(255)
  const ink=(x,y,color=[36,99,235])=>data.set(color,4*(Math.round(y)*width+Math.round(x)))
  return {width,height,data,ink}
}
const options={step:5,color:'#2463eb',tolerance:48}
const near=(a,b,d=1e-9)=>assert.ok(Math.abs(a-b)<d,a+' vs '+b)
test('independent axis offsets, shear, log and reverse axes round-trip',()=>{
  const c=calibration({x:{min:1e3,max:1,log:true},y:{min:-40,max:50},
    p:[{x:80,y:401},{x:700,y:490},{x:24,y:350},{x:48,y:51}]})
  for(let i=0;i<=10;i++){
    const x=10**(3*i/10), y=45-7*i
    const v=c.value(c.project(x,y))
    near(v.x,x);near(v.y,y)
  }
  near(c.value(c.pixel(.5,.5)).x,Math.sqrt(1000))
})
test('reject invalid scales and parallel axes',()=>{
  assert.throws(()=>calibration({...axes,x:{min:-1,max:1,log:true}}))
  assert.throws(()=>calibration({...axes,y:{min:2,max:2}}))
  assert.throws(()=>calibration({...axes,p:[...axes.p.slice(0,2),...axes.p.slice(0,2)]}))
})
test('find frame and dominant color',()=>{
  const a=canvas()
  for(let x=40;x<=640;x++) {
    a.ink(x,350,[0,0,0]);a.ink(x,50,[0,0,0]);a.ink(x,180)
  }
  for(let y=50;y<=350;y++) {a.ink(40,y,[0,0,0]);a.ink(640,y,[0,0,0])}
  assert.deepEqual(frame(a),axes.p)
  assert.equal(palette(a)[0],options.color)
})
test('one-pixel sensitivity is a local conversion and scales on a log Y axis',()=>{
  const c=calibration(axes)
  near(c.sensitivity(c.pixel(.5,.8)),1/300)
  const log=calibration({...axes,y:{min:1,max:100,log:true}})
  near(log.sensitivity(log.pixel(.5,.8))/log.sensitivity(log.pixel(.5,.3)),10)
})
test('trace stays on a smooth line through a distractor, flags ambiguity and masks gaps',()=>{
  const a=canvas()
  for(let x=40;x<=640;x++) {
    if(x<400||x>440)a.ink(x,200+Math.cos(x*.035)*70)
    if(x>140&&x<240)a.ink(x,75)
  }
  const points=trace(a,axes,options)
  assert.equal(points.length,121)
  assert.equal(points.filter(p=>p.kind==='check').length,19)
  assert.equal(points.filter(p=>p.kind==='gap').length,9)
  for(const p of points)if(p.kind!=='gap')near(p.y,200+Math.cos(p.x*.035)*70,.501)
  const masked=trace(a,axes,options,[{x0:115,x1:260,y0:50,y1:100}])
  assert.ok(!masked.some(p=>p.kind==='check'))
  assert.equal(readings({points:masked},calibration(axes)).filter(r=>r.y===null).length,9)
})
test('empty figure leaves the entire trace missing',()=>{
  assert.ok(trace(canvas(),axes,options).every(p=>p.kind==='gap'))
})
test('reference input handles COMSOL comments, headers, tabs, semicolons and scientific notation',()=>{
  const rows=parseReference('% Model\n# header\nT,Y\n4;2\n1\t-2.0e+0\n2 0\n')
  assert.equal(interpolate(rows,0),null)
  assert.equal(interpolate(rows,5),null)
  assert.equal(interpolate(rows,1),-2)
  assert.equal(interpolate(rows,3),1)
  assert.throws(()=>parseReference('1,2\n1,4'))
  assert.throws(()=>parseReference('1,2\n2,'))
})
test('a distant reference endpoint cannot extend the comparison domain',()=>{
  const positive=parseReference('1e-6,1\n1e12,1')
  const negative=parseReference('-1e12,1\n-1e-6,1')
  assert.equal(interpolate(positive,0),null)
  assert.equal(interpolate(negative,0),null)
  assert.equal(interpolate(parseReference('0,1\n1e6,1'),-1e-9),null)
  // Allow roundoff at the endpoint itself, e.g. 0.1 + 0.2.
  assert.equal(interpolate(parseReference('0,1\n0.3,2'),0.1+0.2),2)
  assert.equal(interpolate(parseReference('-0.3,2\n0,1'),-(0.1+0.2)),2)
})
test('out-of-range samples stay out of residual statistics and CSV comparisons',()=>{
  const curve={name:'Test',ref:parseReference('1e-6,1\n1e12,1'),
    points:[{x:40,y:350,kind:'manual'},{x:100,y:50,kind:'manual'}]}
  const rows=readings(curve,calibration(axes))
  assert.equal(rows[0].x,0)
  assert.deepEqual(metrics(rows),{n:1,mae:0,rmse:0,bias:0})
  const first=table({axes,curves:[curve]}).split('\r\n')[1]
  assert.deepEqual(first.split(',').slice(7,9),['',''])
})
test('metrics use signed residuals and skip unmatched and missing values',()=>{
  const stats=metrics([{delta:1},{delta:-3},{delta:null},{delta:NaN}])
  assert.deepEqual(stats,{n:2,mae:2,rmse:Math.sqrt(5),bias:-1})
  assert.equal(metrics([]),null)
})
test('CSV quotes text, neutralizes formula names and leaves missing values empty',()=>{
  const project={axes,curves:[{name:'=1,"X"',...options,points:[{s:.5,kind:'gap'},{x:340,y:200,kind:'auto'}]}]}
  const csv=table(project)
  assert.ok(csv.includes('"\u0027=1,""X""",50,,gap'))
  assert.ok(csv.includes('50,0.5,auto'))
  assert.match(pythonScript(project),/json\.loads/)
})
test('ZIP ends with a two-entry directory',async()=>{
  const b=await zip({'hello.txt':'中文','bytes':new Uint8Array([1,2])}).arrayBuffer()
  const view=new DataView(b)
  assert.equal(view.getUint32(0,true),0x04034b50)
  assert.equal(view.getUint16(b.byteLength-12,true),2)
})
test('synthetic spectra benchmark with 3 resolutions and three peak shapes',()=>{
  for(const H of [180,360,720]){
    const W=2*H, a={x:{min:400,max:800},y:{min:0,max:1.2},p:[{x:0,y:H},{x:W,y:H},{x:0,y:H},{x:0,y:0}]}
    const errors=[]
    for(let i=0;i<3;i++) {
      const image=canvas(W+1,H+1)
      for(let x=0;x<=W;x++){
        const y=H*(1-spectrum(i,400+400*x/W)/1.2)
        for(let j=-1;j<=1;j++)image.ink(x,y+j)
      }
      const points=trace(image,a,{...options,step:3})
      for(const v of readings({points},calibration(a))) {
        assert.notEqual(v.y,null)
        errors.push(Math.abs(v.y-spectrum(i,v.x)))
      }
    }
    const mae=errors.reduce((a,b)=>a+b,0)/errors.length
    console.log({width:W,height:H,n:errors.length,mae,max:Math.max(...errors)})
    assert.ok(Math.max(...errors)<=.6/H+1e-10)
  }
})

test('fractional tick positions do not bias the measured pixel centers',()=>{
  const image=canvas()
  for(let x=40;x<=640;x++)image.ink(x,213)
  for(const offset of [-.49,.5]){
    const fractional={...axes,p:axes.p.map(p=>({...p,y:p.y+offset}))}
    for(const p of trace(image,fractional,options))near(p.y,213)
  }
})

test('the clipboard has exactly two columns and keeps a missing Y empty',()=>{
  const c={points:[{s:.8,kind:'gap'},{x:100,y:275,kind:'manual'}]}
  assert.equal(xyTable(c,calibration(axes)),'X\tY\r\n10\t0.25\r\n80\t\r\n')
})

test('a reversed X and log Y give ascending output X and signed residuals',()=>{
  const image=canvas()
  for(let x=40;x<=640;x++)image.ink(x,200)
  const a={...axes,x:{min:100,max:0},y:{min:1,max:100,log:true}}
  const points=trace(image,a,options), ref=[{x:20,y:7},{x:80,y:11}]
  const rows=readings({points,ref},calibration(a))
  near(rows[0].x,0)
  assert.equal(rows[0].delta,null)
  near(rows[60].y,10)
  near(rows[60].delta,1)
  near(rows.at(-1).x,100)
})

test('the example reference parses and the generated page contains no network dependencies',async()=>{
  const {readFile}=await import('node:fs/promises')
  const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8')
  const ref=parseReference(await read('examples/reference.csv'))
  assert.equal(ref.length,501)
  near(ref[0].y,.32)
  const html=await read('index.html')
  assert.match(html,/connect-src 'none'/)
  assert.doesNotMatch(html,/<script\s+[^>]*src=|<link\s+[^>]*href=|\bfetch\(|\bXMLHttpRequest\b/)
  new Function(html.match(/<script type="module">([\s\S]+)<\/script>/)[1])
})

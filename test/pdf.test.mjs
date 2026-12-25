import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {pdfRegion,previewTransform,supportsPdf,pdfDiagnostics} from '../src/pdf.mjs'

const origin={x:0,y:0},corner={x:1,y:1}
const full=(w,h)=>pdfRegion(origin,corner,w,h)

test('a full PDF page has no extra border from floating point roundoff',()=>{
  const scale=300/72
  assert.deepEqual(full(720*scale,480*scale),{x:0,y:0,w:3000,h:2000,valid:true})
})

test('PDF crops include partially selected pixels in either drag direction',()=>{
  const a={x:.755,y:.8},b={x:.101,y:.201},expected={x:10,y:20,w:66,h:60,valid:true}
  assert.deepEqual(pdfRegion(a,b,100,100),expected)
  assert.deepEqual(pdfRegion(b,a,100,100),expected)
  assert.deepEqual(pdfRegion({x:a.x,y:b.y},{x:b.x,y:a.y},100,100),expected)
})

test('PDF limits apply to the actual output crop, independently of page size',()=>{
  assert.equal(full(24,24).valid,true)
  assert.equal(full(23,200).valid,false)
  assert.equal(full(10000,2000).valid,true)
  assert.equal(full(10001,50).valid,false)
  assert.equal(full(4000,5001).valid,false)
  assert.equal(pdfRegion(origin,{x:.1,y:.2},20000,20000).valid,true)
})

test('bundled PDF.js files match the recorded upstream digests',()=>{
  const read=file=>readFileSync(new URL('../vendor/pdfjs/'+file,import.meta.url))
  const manifest=read('README.md').toString()
  for(const file of ['pdf.min.mjs','pdf.worker.min.mjs']){
    const bytes=gunzipSync(read(file+'.gz'))
    const digest=createHash('sha256').update(bytes).digest('hex')
    assert.ok(manifest.includes('| '+file+' | `'+digest+'` |'),file)
  }
})

test('fractional preview dimensions map to the true page edge in both orientations',()=>{
  for(const [w,h] of [[612,792],[792,612],[595,842],[842,595]]){
    const scale=1500/Math.max(w,h)
    const view={width:w*scale,height:h*scale}
    const W=Math.ceil(view.width),H=Math.ceil(view.height)
    const [sx,,,sy]=previewTransform(view,W,H)
    const pointer=(x,y)=>({x:x*view.width*sx/W,y:y*view.height*sy/H})
    for(const dpi of [150,300,450]){
      const width=w*dpi/72,height=h*dpi/72
      for(const x of [0,.8,.9])for(const y of [0,.8,.9]){
        const a=pointer(x,y),b=pointer(x+.1,y+.1)
        const expected=pdfRegion({x,y},{x:x+.1,y:y+.1},width,height)
        assert.deepEqual(pdfRegion(b,a,width,height),expected)
        if(w===612&&dpi===450&&x===.8)assert.equal(expected.x,3060)
      }
    }
  }
})

test('missing PDF primitives are detected before opening the document',()=>{
  const f=()=>{}
  const env={DecompressionStream:f,Blob:{prototype:{stream:f}},Promise:{try:f,withResolvers:f},
    Uint8Array:{prototype:{toHex:f}},Map:{prototype:{getOrInsertComputed:f}},
    WeakMap:{prototype:{getOrInsertComputed:f}},URL:{parse:f}}
  assert.ok(supportsPdf(env))
  for(const api of Object.keys(env))assert.equal(supportsPdf({...env,[api]:undefined}),false)
})

test('PDF image warnings reach both worker and local render paths without exposing document text',()=>{
  const read=name=>gunzipSync(readFileSync(new URL('../vendor/pdfjs/'+name+'.gz',import.meta.url))).toString()
  const worker=read('pdf.worker.min.mjs'),api=read('pdf.min.mjs')
  const messages=['Image exceeded maximum allowed size and was removed.','Unable to decode inline image',
    'Unable to decode image',"Dependent image isn't ready yet",'getOperatorList - ignoring XObject']
  for(const s of messages)assert.ok(worker.includes(s)||api.includes(s),s)
  for(const local of [false,true]){
    const events=[],host={console:{warn(){}},Event,dispatchEvent:e=>events.push(e.type),postMessage:m=>events.push(m)}
    const warn=new Function('globalThis','document',pdfDiagnostics+'\nclass Event {}\nreturn console.warn')(host,local?{}:undefined)
    warn('Warning: Setting up fake worker.')
    assert.equal(events.length,0)
    for(const s of messages)warn('Warning: '+s+' (private detail)')
    assert.deepEqual(events,messages.map(()=>local?'traceplot-image-missing':{tracePlotImageMissing:true}))
  }
})

test('portable CSP authorizes the exact inline module without allowing arbitrary inline scripts',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n')
  const code=html.match(/<script type="module">([\s\S]+)<\/script>/)[1]
  const hash=createHash('sha256').update(code).digest('base64')
  assert.equal(html.match(/script-src ([^;]+)/)[1],"'sha256-"+hash+"' blob:")
  assert.match(html,/worker-src blob:;/)
  assert.match(html,/connect-src 'none';/)
})

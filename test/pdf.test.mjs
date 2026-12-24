import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {pdfRegion} from '../src/pdf.mjs'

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

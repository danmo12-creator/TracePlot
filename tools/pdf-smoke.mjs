// Optional browser check. Use the same environment as tools/browser-smoke.mjs.
import {deflateSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {default:puppeteer}=await import(process.env.PUPPETEER_MODULE||'puppeteer-core')
const out=resolve('artifacts','pdf-'+Date.now())
mkdirSync(out,{recursive:true})

// No paper or fixture download. Page 1 is red. Page 2 has a centered blue
// rectangle with a green margin that must not be included in the crop.
function fixture(oversize=false){
  const stream=s=>`<< /Length ${s.length} >>\nstream\n${s}\nendstream`
  const page=n=>`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 720 480] /Resources << >> /Contents ${n} 0 R >>`
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    page(4),stream('1 0 0 rg 0 0 720 480 re f'),page(6),
    stream('0 1 0 rg 0 0 720 480 re f 0 0 1 rg 170 110 380 260 re f')]
  if(oversize){
    // An otherwise valid 1-bit image above the 40 MP limit. Page 2 remains usable.
    objects[2]=page(4).replace('/Resources << >>','/Resources << /XObject << /Scan 7 0 R >> >>')
    objects[3]=stream('1 0 0 rg 0 0 720 480 re f q 720 0 0 480 0 0 cm /Scan Do Q')
    const bytes=deflateSync(Buffer.alloc(6400*6400/8)).toString('latin1')
    objects.push(stream(bytes).replace('/Length','/Type /XObject /Subtype /Image /Width 6400 /Height 6400 /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /FlateDecode /Length'))
  }
  let pdf='%PDF-1.4\n',index='0000000000 65535 f \n'
  objects.forEach((o,i)=>{
    index+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf+=`${i+1} 0 obj\n${o}\nendobj\n`
  })
  return pdf+`xref\n0 ${objects.length+1}\n${index}trailer\n<< /Root 1 0 R /Size ${objects.length+1} >>\nstartxref\n${pdf.length}\n%%EOF\n`
}
writeFileSync(resolve(out,'pages.pdf'),fixture())
writeFileSync(resolve(out,'oversize.pdf'),fixture(true),'latin1')
writeFileSync(resolve(out,'broken.pdf'),'not a PDF')
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true})
console.log('Outputs',out)
try{
  const p=await browser.newPage()
  p.setDefaultTimeout(8000)
  const errors=[], network=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  p.on('console',msg=>{if(['error','warn','warning'].includes(msg.type()))console.log(msg.text().slice(0,240))})
  const cdp=await p.createCDPSession()
  await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:out})
  const upload=async name=>(await p.$('#file')).uploadFile(resolve(out,name))
  await p.setViewport({width:1280,height:880})
  await p.goto(pathToFileURL(resolve(process.argv[2]||'index.html')).href)
  await p.waitForSelector('.series')
  const original=await p.title()
  await upload('broken.pdf')
  await p.waitForFunction(()=>document.querySelector('#error')?.textContent)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#modal:not([open])')
  assert.equal(await p.title(),original)
  await upload('oversize.pdf')
  await p.waitForFunction(()=>/Import blocked|已阻止导入/.test(document.querySelector('#error')?.textContent))
  assert.ok(await p.$('#pdfUse:disabled'))
  assert.ok(await p.$('#pdfAll:disabled'))
  await p.click('#pdfNext')
  await p.waitForSelector('#pdfAll:enabled')
  assert.equal(await p.$eval('#error',el=>el.textContent),'')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#modal:not([open])')
  assert.equal(await p.title(),original)
  await upload('pages.pdf')
  const ready=async()=>{
    await p.waitForFunction(()=>document.querySelector('#pdfAll:enabled')||document.querySelector('#error')?.textContent)
    assert.equal(await p.$eval('#error',el=>el.textContent),'')
  }
  await ready()
  assert.equal(await p.$eval('#pdfTotal',el=>el.textContent),'2')
  await p.click('#pdfAll')
  assert.equal(await p.$eval('#pdfStatus',el=>el.textContent),'3000 × 2000 px')
  await p.click('#pdfNext')
  await ready()
  assert.ok(await p.$('#pdfUse:disabled'))
  await p.select('#pdfDpi','150')
  await p.$eval('#modal',el=>Promise.all(el.getAnimations().map(a=>a.finished)).then(()=>true))
  const {x,y,width,height}=await (await p.$('#pdfPreview')).boundingBox()
  await p.mouse.move(x+width*.75,y+height*.75)
  await p.mouse.down()
  await p.mouse.move(x+width*.25,y+height*.25,{steps:5})
  await p.mouse.up()
  await p.waitForSelector('#pdfUse:enabled')
  const dimensions=()=>p.$eval('#pdfStatus',el=>el.textContent.match(/\d+/g).map(Number))
  const [w,h]=await dimensions()
  assert.ok(Math.abs(w-750)<5&&Math.abs(h-500)<5,`Unexpected crop ${w} × ${h}`)
  await p.select('#pdfDpi','300')
  const [W,H]=await dimensions()
  assert.ok(Math.abs(W-2*w)<=2&&Math.abs(H-2*h)<=2)
  await p.screenshot({path:resolve(out,'crop.png')})
  await p.click('#pdfUse')
  await p.waitForSelector('.cal')
  assert.ok((await p.title()).includes('pages-p2.png'))
  await p.click('[data-act="apply"]')
  await p.click('[data-act="export"]')
  await p.click('[data-act="project"]')
  const saved=resolve(out,'pages-p2.trace.json')
  for(let k=0;k<100&&!existsSync(saved);k++)await new Promise(r=>setTimeout(r,40))
  const data=JSON.parse(readFileSync(saved,'utf8'))
  assert.equal(data.pdfSource.file,'pages.pdf')
  assert.equal(data.pdfSource.page,2)
  assert.equal(data.pdfSource.dpi,300)
  assert.equal(data.pdfSource.rotation,0)
  assert.equal(data.pdfSource.crop.w,W)
  assert.equal(data.pdfSource.crop.h,H)
  assert.ok(Math.abs(data.pdfSource.crop.x-750)<5&&Math.abs(data.pdfSource.crop.y-500)<5)
  const check=await p.evaluate(async url=>{
    const img=new Image()
    img.src=url
    await img.decode()
    const cv=document.createElement('canvas')
    cv.width=cv.height=1
    const g=cv.getContext('2d')
    g.drawImage(img,0,0,1,1)
    return [img.width,img.height,...g.getImageData(0,0,1,1).data]
  },data.image)
  assert.deepEqual(check,[W,H,0,0,255,255])
  assert.ok(!JSON.stringify(data).includes('application/pdf'))
  await p.setViewport({width:390,height:844})
  await upload('pages.pdf')
  await ready()
  assert.ok(await p.$eval('#modal',el=>el.scrollWidth<=el.clientWidth))
  await p.keyboard.press('Escape')
  await p.waitForSelector('#modal:not([open])')
  assert.ok((await p.title()).includes('pages-p2.png'))
  // Print the bundled scientific example into a PDF and follow it through tracing.
  const paper=await browser.newPage()
  const png=readFileSync('examples/power-factor.png').toString('base64')
  await paper.setContent(`<style>@page{size:1190px 765px;margin:0}body{margin:0}img{display:block}</style><img src="data:image/png;base64,${png}">`)
  await paper.pdf({path:resolve(out,'figure.pdf'),preferCSSPageSize:true,printBackground:true})
  await paper.close()
  await p.setViewport({width:1280,height:880})
  await upload('figure.pdf')
  await ready()
  await p.select('#pdfDpi','150')
  await p.click('#pdfAll')
  await p.click('#pdfUse')
  await p.waitForSelector('.cal')
  assert.ok((await p.title()).includes('figure-p1.png'))
  for(const [key,value] of [['min',300],['max',800]]){
    const sel=`input[data-axis="x"][data-key="${key}"]`
    await p.$eval(sel,el=>el.select())
    await p.keyboard.type(String(value))
  }
  await p.click('[data-act="apply"]')
  await p.click('[data-act="trace"]')
  await p.waitForSelector('tbody tr')
  const rows=(await p.$$('tbody tr')).length
  await p.screenshot({path:resolve(out,'chart.png')})
  assert.ok(rows>100,`Only ${rows} sample positions after PDF import`)
  await p.click('[data-act="compare"]')
  await p.click('[data-act="ref"]')
  await (await p.$('#reference')).uploadFile(resolve('examples/reference.csv'))
  await p.waitForFunction(()=>document.querySelector('#refText').value.length>100)
  await p.click('[data-act="compareNow"]')
  await p.waitForSelector('.stats')
  const [n,mae]=await p.$$eval('.stats b',els=>els.map(el=>Number(el.textContent)))
  console.log('Compared points and MAE',n,mae)
  assert.ok(n>0.9*rows&&mae<0.002)
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[])
  console.log('Offline PDF smoke test passed',W,H,'chart samples',rows)
}finally{await browser.close()}

// Optional. Run from the repo root with a local installation of puppeteer-core.
// CHROME_PATH must point to a Chrome/Chromium executable.
import assert from 'node:assert/strict'
import {existsSync, mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const {default: puppeteer} = await import(process.env.PUPPETEER_MODULE || 'puppeteer-core')
const browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH, headless: true})
const out = resolve('artifacts', String(Date.now()))
mkdirSync(out, {recursive: true})
console.log('Outputs', out)
try {
  const page = await browser.newPage()
  const errors = [], network = []
  const session = await page.createCDPSession()
  await session.send('Page.setDownloadBehavior', {behavior: 'allow', downloadPath: out})
  const click = id => page.click(`[data-act="${id}"]`)
  const upload = async (input, filename) => (await page.$('#'+input)).uploadFile(resolve(filename))
  const wait = async name => {
    for (let i=0; i<100; i++) {
      if (existsSync(resolve(out, name))) return
      await new Promise(r => setTimeout(r, 50))
    }
    throw Error('Missing download ' + name)
  }
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  page.on('request', request => {
    if (/^https?:/.test(request.url())) network.push(request.url())
  })
  const url = pathToFileURL(resolve(process.argv[2] || 'index.html')).href
  await page.setViewport({width: 1440, height: 900})
  await page.goto(url)
  await page.waitForSelector('.series')
  if (process.argv[2]) assert.equal(await page.$eval('html', el => el.lang), 'zh-CN')
  assert.equal((await page.$$('.series')).length, 3)
  await click('compare')
  await click('sampleRef')
  await page.waitForSelector('.residual')
  await page.click('.residual')
  assert.ok(await page.$('tr.selected'))
  await click('data')
  await click('moreStep')
  assert.equal(await page.$eval('#traceNote', e => e.hidden), false)
  await click('undo')
  assert.equal(await page.$eval('#traceNote', e => e.hidden), true)
  await click('export')
  await click('notes')
  await page.type('#notes','Synthetic reference for demonstration')
  await click('saveNotes')
  await click('export')
  await click('project')
  await wait('PL_spectra.trace.json')
  await click('language')
  await upload('file', 'examples/power-factor.png')
  await page.waitForSelector('.cal')
  for (const [key, value] of [['min',300],['max',800]]) {
    const sel = `input[data-axis="x"][data-key="${key}"]`
    await page.focus(sel)
    await page.$eval(sel, el => el.select())
    await page.keyboard.type(String(value))
    assert.equal(await page.$eval(sel, el => el.valueAsNumber), value)
  }
  await click('apply')
  await click('trace')
  await page.waitForSelector('tbody tr')
  assert.equal((await page.$$('tbody tr')).length, 108)
  await click('compare')
  await click('ref')
  await upload('reference','examples/reference.csv')
  await page.waitForFunction(() => document.querySelector('#refText').value.length > 100)
  await click('compareNow')
  await page.waitForSelector('.stats')
  const stats = await page.$$eval('.stats b', nodes => nodes.map(n => Number(n.textContent)))
  assert.equal(stats[0], 106)
  assert.ok(stats[1] > 0 && stats[1] < .002)
  console.log('n, MAE, RMSE, bias, max |delta|', stats)
  await click('export')
  await click('bundle')
  await wait('power-factor_trace.zip')
  await click('data')
  await click('point')
  await page.mouse.click(480,330)
  assert.equal((await page.$$('tbody tr')).length, 109)
  await click('undo')
  assert.equal((await page.$$('tbody tr')).length, 108)
  await click('redo')
  assert.equal((await page.$$('tbody tr')).length, 109)
  await upload('file', resolve(out,'PL_spectra.trace.json'))
  await page.waitForFunction(() => document.querySelectorAll('.series').length === 3)
  await click('compare')
  await page.waitForSelector('.stats')
  await click('export')
  await click('notes')
  assert.equal(await page.$eval('#notes', el => el.value),'Synthetic reference for demonstration')
  await click('close')
  await page.setViewport({width:390,height:844})
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('Browser smoke test passed')
} finally {
  await browser.close()
}

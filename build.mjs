import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'

const source = name => readFileSync(new URL('src/' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
// Importable modules share a scope in the portable file. Browser code has no file:// imports.
const code = ['core', 'outputs', 'icons', 'demo', 'app', 'desk', 'pdf', 'actions']
  .map(name => source(name + '.mjs').replace(/^import .*? from .+$/gm, '').replace(/^export /gm, ''))
  .join('\n')
// Keep the renderer offline and compressed. Only a PDF import expands the modules.
const pdfAsset = name => readFileSync(new URL('vendor/pdfjs/' + name, import.meta.url))
// Hash the exact inline module, including the template's boundary newlines.
const scriptHash = createHash('sha256').update('\n' + code + '\n').digest('base64')
const html = source('template.html')
  .replace('SCRIPT_HASH', scriptHash)
  .replace('PDFJS_API', () => pdfAsset('pdf.min.mjs.gz').toString('base64'))
  .replace('PDFJS_WORKER', () => pdfAsset('pdf.worker.min.mjs.gz').toString('base64'))
  .replace('PDFJS_LICENSE', () => pdfAsset('LICENSE').toString().replace(/\r\n/g, '\n'))
  .replace('/* STYLE */', () => source('style.css'))
  .replace('/* SCRIPT */', () => code)
const file = new URL('index.html', import.meta.url)
const [option, output] = process.argv.slice(2)

if (option === '--check') {
  if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== html)
    throw Error('Run node build.mjs and commit index.html')
} else if (option === '--zh' && output) {
  writeFileSync(output, html.replace('<html lang="en">', '<html lang="zh-CN">'))
} else if (!option) {
  writeFileSync(file, html)
} else {
  throw Error('Usage is node build.mjs [--check | --zh OUTPUT.html]')
}

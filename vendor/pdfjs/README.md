# PDF.js

Mozilla PDF.js comes from the official [pdfjs-dist 6.5.438 package](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438).
Both modules are unmodified apart from gzip compression. The upstream [Apache 2.0 license](LICENSE)
is included in the portable HTML. No CDN, PDF viewer, OCR service or external font downloads are used.

The files can be audited by unpacking `npm pack pdfjs-dist@6.5.438 --ignore-scripts` in a temporary
directory and comparing the decompressed bytes with the package's `build/` files. SHA-256 digests
before compression are listed below.

| File | SHA-256 |
| --- | --- |
| pdf.min.mjs | `3a88402882cfa3e7e72c2c9b5149f52f0f88baf1c5b62aa11a41abdbc2072440` |
| pdf.worker.min.mjs | `1e64c8240e54735ec5913b37acd5134747799cb8c6bb3777c70adbc01232d2aa` |

At runtime, TracePlot prefixes both decompressed modules with a module-local console adapter in `src/pdf.mjs`. This reports known image omissions without replacing the browser console. Check warning strings and both worker paths when upgrading. The stored gzip assets and their hashes exclude this adapter.

To refresh, gzip the two files with Node's `gzipSync(bytes, {level: 9})`, copy the upstream license,
update the version and digests, rebuild, and run the offline PDF smoke test.

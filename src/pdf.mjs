// Only the two trusted, bundled modules are turned into executable blob URLs.
// The selected paper is always passed as bytes to PDF.js.
// PDF.js 6.5 can resolve render() after skipping an image. Observe only its
// module-local diagnostics. Never override the host console or send PDF text.
// A real worker posts before its operator list, the main-thread fallback
// and canvas renderer dispatch synchronously. Test these strings on upgrades.
export const pdfDiagnostics=`
const console=Object.create(globalThis.console)
console.warn=(message,...rest)=>{
  globalThis.console.warn(message,...rest)
  if(/^Warning: (Image exceeded maximum allowed size|Image dimensions are missing|Unable to decode (inline )?image|Dependent image isn't ready|Invalid XObject|(?:getOperatorList - )?ignoring XObject)/i.test(message)){
    if(typeof document==='undefined')globalThis.postMessage({tracePlotImageMissing:true})
    else globalThis.dispatchEvent(new globalThis.Event('traceplot-image-missing'))
  }
}
`

export function supportsPdf(env){
  return [env.DecompressionStream,env.Blob?.prototype.stream,env.Promise?.withResolvers,
    env.Promise?.try,env.Uint8Array?.prototype.toHex,env.Map?.prototype.getOrInsertComputed,
    env.WeakMap?.prototype.getOrInsertComputed,env.URL?.parse].every(f=>typeof f==='function')
}

// The preview canvas has integer dimensions. Fill it exactly so its CSS
// fractions refer to the page, with no fractional strip along either edge.
export function previewTransform(view,width,height){
  return [width/view.width,0,0,height/view.height,0,0]
}

let renderer
async function pdfRenderer(){
  if(renderer)return renderer
  async function unpack(id){
    const data=Uint8Array.from(atob($(id).textContent),c=>c.charCodeAt(0))
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
    return URL.createObjectURL(new Blob([pdfDiagnostics,await new Response(stream).arrayBuffer()],{type:'text/javascript'}))
  }
  const api=await unpack('pdfApi')
  try{
    const pdf=await import(api)
    pdf.GlobalWorkerOptions.workerSrc=await unpack('pdfWorker')
    renderer=pdf
    return pdf
  }finally{URL.revokeObjectURL(api)}
}

// Coordinates are fractions of the rotated page, independent of preview size.
// Round outwards to avoid clipping a tick at the edge of the selection.
export function pdfRegion(a,b,width,height){
  const bounds=(v,w,size)=>[Math.floor(Math.min(v,w)*size+1e-8),Math.ceil(Math.max(v,w)*size-1e-8)]
  const [x,right]=bounds(a.x,b.x,width), [y,bottom]=bounds(a.y,b.y,height)
  const w=right-x,h=bottom-y
  return {x,y,w,h,valid:Math.min(w,h)>=24&&Math.max(w,h)<=10000&&w*h<=20000000}
}

async function openPdf(file){
  dialog(t('Extract a PDF figure','从 PDF 提取图表'),`
    <p>${t('Drag a box around one plot, including its ticks. Drag again to adjust.','拖动框选一张图表，保留坐标刻度。重新拖动即可调整。')}</p>
    <div id="pdfBar">
      <button class="outline" id="pdfBack" aria-label="${t('Previous page','上一页')}">‹</button>
      <label>${t('Page','页码')} <input id="pdfPage" type="number" min="1" value="1"> / <span id="pdfTotal">…</span></label>
      <button class="outline" id="pdfNext" aria-label="${t('Next page','下一页')}">›</button>
      <select id="pdfDpi" aria-label="${t('Resolution','分辨率')}">
        <option value="150">150 dpi</option><option value="300" selected>300 dpi</option><option value="450">450 dpi</option>
      </select>
    </div>
    <div id="pdfStage"><div id="pdfSheet" hidden><canvas id="pdfPreview"></canvas><div id="pdfBox" hidden></div></div></div>
    <div id="pdfFoot"><span role="status" id="pdfStatus"></span>
      <button class="text small" id="pdfAll">${t('Whole page','选择整页')}</button></div>
    <div class="actions">
      ${button('close','',t('Cancel','取消'),'outline')}
      <button id="pdfUse" class="primary" disabled>${t('Import selection','导入选区')}</button>
    </div>`)
  const sheet=$('pdfSheet'), input=$('pdfPage'), preview=$('pdfPreview'), box=$('pdfBox')
  const back=$('pdfBack'), next=$('pdfNext'), dpi=$('pdfDpi'), all=$('pdfAll'), use=$('pdfUse')
  const status=$('pdfStatus'), error=$('error')
  let job,doc,page,renderTask,start,end,busy,drag,worker,version
  let missing=false
  const markMissing=()=>{missing=true}
  const workerMessage=e=>{if(e.data?.tracePlotImageMissing===true)markMissing()}
  const current=()=>modal.open&&sheet.isConnected
  function cleanup(){
    if(current())return
    modal.removeEventListener('close',cleanup)
    renderTask?.cancel()
    globalThis.removeEventListener('traceplot-image-missing',markMissing)
    worker?.port?.removeEventListener('message',workerMessage)
    if(job)job.destroy().catch(()=>{}).finally(()=>worker.destroy())
    else worker?.destroy()
    preview.width=preview.height=0
    if(sheet.isConnected&&!modal.open)modal.replaceChildren()
  }
  modal.addEventListener('close',cleanup)
  function controls(loading){
    busy=loading
    input.disabled=busy||!doc
    back.disabled=input.disabled||input.valueAsNumber<=1
    next.disabled=input.disabled||input.valueAsNumber>=doc.numPages
    all.disabled=dpi.disabled=busy||missing||!page
    use.disabled=busy||!start||missing
    if(busy)status.textContent=t('Rendering locally…','正在本地渲染…')
  }
  function region(){
    const view=page.getViewport({scale:Number(dpi.value)/72})
    return pdfRegion(start,end,view.width,view.height)
  }
  function update(){
    if(!start||missing)return
    box.hidden=false
    const pct=x=>100*x+'%'
    Object.assign(box.style,{left:pct(Math.min(start.x,end.x)),top:pct(Math.min(start.y,end.y)),
      width:pct(Math.abs(end.x-start.x)),height:pct(Math.abs(end.y-start.y))})
    const r=region()
    status.textContent=`${r.w} × ${r.h} px`
    use.disabled=busy||missing||!r.valid||drag!=null
    error.textContent=r.valid||drag!=null?'':t('Resize the selection or change dpi. Use 24–10000 px per side and up to 20 MP.',
      '请调整选区或分辨率。单边 24 至 10000 像素，最多 2000 万像素。')
  }
  function fail(e){
    if(!current())return
    controls(false)
    status.textContent=''
    error.textContent=missing
      ?t('An image was omitted or could not be decoded. Import blocked. Try another page or paste a screenshot from your PDF viewer.','此页有图像被跳过或解码失败，已阻止导入。请换页，或关闭窗口后粘贴 PDF 阅读器截图。')
      :e.name==='PasswordException'
      ?t('Password-protected PDF. Use an unlocked copy or a screenshot.','PDF 受密码保护，请使用已解锁的副本或截图。')
      :t('Cannot render this PDF. Try another page or close this dialog and paste a screenshot.','无法渲染此 PDF，请换一页，或关闭窗口后粘贴截图。')
  }
  async function render(canvas,view,transform){
    renderTask=page.render({canvas,viewport:view,transform,background:'white',annotationMode:0})
    try{
      await renderTask.promise
      if(missing)throw Error('incomplete PDF')
    }finally{renderTask=null}
  }
  async function show(n){
    page?.cleanup()
    missing=false
    start=end=drag=page=null
    box.hidden=sheet.hidden=true
    input.value=clamp(Math.round(n)||1,1,doc.numPages)
    error.textContent=''
    controls(true)
    try{
      const p=await doc.getPage(input.valueAsNumber)
      if(!current())return
      page=p
      const {width,height}=p.getViewport({scale:1})
      const view=p.getViewport({scale:1500/Math.max(width,height)})
      preview.width=Math.ceil(view.width)
      preview.height=Math.ceil(view.height)
      await render(preview,view,previewTransform(view,preview.width,preview.height))
      if(!current())return
      sheet.hidden=false
      controls(false)
      status.textContent=t('Drag to select a figure','拖动框选图表')
    }catch(e){page=null;fail(e)}
  }
  back.onclick=()=>show(input.valueAsNumber-1)
  next.onclick=()=>show(input.valueAsNumber+1)
  input.onchange=()=>show(input.valueAsNumber)
  input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
  dpi.onchange=update
  all.onclick=()=>{start={x:0,y:0};end={x:1,y:1};update()}
  function relative(e){
    const r=preview.getBoundingClientRect()
    return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)}
  }
  preview.onpointerdown=e=>{
    if(busy||drag!=null||missing||e.button!==0)return
    drag=e.pointerId
    preview.setPointerCapture(drag)
    start=end=relative(e)
    update()
  }
  preview.onpointermove=e=>{if(drag===e.pointerId){end=relative(e);update()}}
  preview.onpointerup=e=>{if(drag===e.pointerId){end=relative(e);drag=null;update()}}
  preview.onpointercancel=e=>{
    if(drag!==e.pointerId)return
    start=end=drag=null
    box.hidden=use.disabled=true
    status.textContent=t('Drag to select a figure','拖动框选图表')
  }
  preview.onlostpointercapture=e=>{if(drag===e.pointerId){drag=null;update()}}
  use.onclick=async()=>{
    if(busy||missing||!start||drag!=null)return
    const {x,y,w,h,valid}=region()
    if(!valid)return
    controls(true)
    try{
      const canvas=makeCanvas()
      canvas.width=w;canvas.height=h
      // Render directly into a clipped surface at output resolution, never upscale the preview.
      const resolution=Number(dpi.value)
      const view=page.getViewport({scale:resolution/72})
      await render(canvas,view,[1,0,0,1,-x,-y])
      if(!current())return
      const name=file.name.replace(/\.pdf$/i,'').slice(0,480)+'-p'+page.pageNumber+'.png'
      importCanvas(canvas,name,null,{file:file.name.slice(0,512),page:page.pageNumber,dpi:resolution,
        rotation:view.rotation,crop:{x,y,w,h},pdfjs:version})
      if(current()){controls(false);update()}
    }catch(e){fail(e)}
  }
  controls(true)
  try{
    if(!supportsPdf(globalThis)){
      controls(false)
      status.textContent=''
      error.textContent=t('This browser lacks required PDF features. Update it or close this dialog and paste a screenshot.','浏览器缺少 PDF 渲染功能，请升级浏览器，或关闭窗口后粘贴截图。')
      return
    }
    const pdf=await pdfRenderer()
    version=pdf.version
    if(!current())return
    const data=new Uint8Array(await file.arrayBuffer())
    if(!current())return
    worker=new pdf.PDFWorker()
    await worker.promise
    if(!current())return
    globalThis.addEventListener('traceplot-image-missing',markMissing)
    worker.port.addEventListener('message',workerMessage)
    job=pdf.getDocument({data,worker,useWorkerFetch:false,useWasm:false,disableWorkerRendering:true,
      maxImageSize:40000000,canvasMaxAreaInBytes:80000000})
    doc=await job.promise
    if(!current())return
    input.max=doc.numPages
    $('pdfTotal').textContent=doc.numPages
    await show(1)
  }catch(e){fail(e)}
}

// Only the two trusted, bundled modules are turned into executable blob URLs.
// The selected paper is always passed as bytes to PDF.js.
let renderer
async function pdfRenderer(){
  if(renderer)return renderer
  async function unpack(id){
    const data=Uint8Array.from(atob($(id).textContent),c=>c.charCodeAt(0))
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
    return URL.createObjectURL(new Blob([await new Response(stream).arrayBuffer()],{type:'text/javascript'}))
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
  let job,doc,page,renderTask,start,end,busy,drag
  const current=()=>modal.open&&sheet.isConnected
  function cleanup(){
    if(current())return
    modal.removeEventListener('close',cleanup)
    renderTask?.cancel()
    job?.destroy().catch(()=>{})
    if(sheet.isConnected&&!modal.open)modal.replaceChildren()
  }
  modal.addEventListener('close',cleanup)
  function controls(loading){
    busy=loading
    input.disabled=busy||!doc
    back.disabled=input.disabled||input.valueAsNumber<=1
    next.disabled=input.disabled||input.valueAsNumber>=doc.numPages
    all.disabled=dpi.disabled=busy||!page
    use.disabled=busy||!start
    if(busy)status.textContent=t('Rendering locally…','正在本地渲染…')
  }
  function region(){
    const view=page.getViewport({scale:Number(dpi.value)/72})
    return pdfRegion(start,end,view.width,view.height)
  }
  function update(){
    if(!start)return
    box.hidden=false
    const pct=x=>100*x+'%'
    Object.assign(box.style,{left:pct(Math.min(start.x,end.x)),top:pct(Math.min(start.y,end.y)),
      width:pct(Math.abs(end.x-start.x)),height:pct(Math.abs(end.y-start.y))})
    const r=region()
    status.textContent=`${r.w} × ${r.h} px`
    use.disabled=!r.valid||!!drag
    error.textContent=r.valid||drag?'':t('Resize the selection or change dpi. Use 24–10000 px per side and up to 20 MP.',
      '请调整选区或分辨率。单边 24 至 10000 像素，最多 2000 万像素。')
  }
  function fail(e){
    if(!current())return
    controls(false)
    status.textContent=''
    error.textContent=e.name==='PasswordException'
      ?t('Password-protected PDF. Use an unlocked copy or a screenshot.','PDF 受密码保护，请使用已解锁的副本或截图。')
      :t('Cannot render this PDF. Try another page or close this dialog and paste a screenshot.','无法渲染此 PDF，请换一页，或关闭窗口后粘贴截图。')
  }
  async function render(canvas,view,x=0,y=0){
    renderTask=page.render({canvas,viewport:view,transform:[1,0,0,1,-x,-y],
      background:'white',annotationMode:0})
    await renderTask.promise
    renderTask=null
  }
  async function show(n){
    page?.cleanup()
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
      await render(preview,view)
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
    if(busy||drag||e.button!==0)return
    drag=e.pointerId
    preview.setPointerCapture(drag)
    start=end=relative(e)
    update()
  }
  preview.onpointermove=e=>{if(drag===e.pointerId){end=relative(e);update()}}
  preview.onlostpointercapture=e=>{if(drag===e.pointerId){drag=null;update()}}
  use.onclick=async()=>{
    if(busy||!start)return
    const {x,y,w,h,valid}=region()
    if(!valid)return
    controls(true)
    try{
      const canvas=makeCanvas()
      canvas.width=w;canvas.height=h
      // Render directly into a clipped surface at output resolution, never upscale the preview.
      await render(canvas,page.getViewport({scale:Number(dpi.value)/72}),x,y)
      if(!current())return
      const name=file.name.replace(/\.pdf$/i,'').slice(0,480)+'-p'+page.pageNumber+'.png'
      importCanvas(canvas,name)
      if(current()){controls(false);update()}
    }catch(e){fail(e)}
  }
  controls(true)
  try{
    const pdf=await pdfRenderer()
    if(!current())return
    const data=new Uint8Array(await file.arrayBuffer())
    if(!current())return
    job=pdf.getDocument({data,useWorkerFetch:false,useWasm:false,disableWorkerRendering:true,
      maxImageSize:40000000,canvasMaxAreaInBytes:80000000})
    doc=await job.promise
    if(!current())return
    input.max=doc.numPages
    $('pdfTotal').textContent=doc.numPages
    await show(1)
  }catch(e){fail(e)}
}

function popup(el,html) {
  const m=$('menu'), a=el.getBoundingClientRect()
  m.innerHTML=html;m.hidden=false
  m.style.left=clamp(a.right-m.offsetWidth,8,innerWidth-m.offsetWidth-8)+'px'
  m.style.top=(a.bottom+m.offsetHeight+12<innerHeight?a.bottom+5:a.top-m.offsetHeight-5)+'px'
}
function dialog(title,content,action,label){
  modal.innerHTML=`<div class="between"><h2>${title}</h2>${sq('close','close',t('Close','关闭'))}</div>${content}<div class="error" id="error"></div>
    ${action?`<div class="actions">${button('close','',t('Cancel','取消'),'outline')}${button(action,'',label,'primary')}</div>`:''}`
  if(!modal.open)modal.showModal()
}
function help(){
  dialog(t('Quick guide','使用指南'),t(`
  <p><b>1 · Import a figure</b><br>Drop a PDF, pick a page and select a plot including its ticks. You can also drop a PNG, JPEG or WebP, or paste a screenshot. Use one Cartesian plot per image.</p>
  <p><b>2 · Calibrate</b><br>Set two ticks per axis and enter their actual readings, even for log scales. The frame is a guess. Check all four ticks. Only this range is traced.</p>
  <p><b>3 · Extract</b><br>Pick a line color and mask the legend (M). Set the maximum spacing in pixels and trace. A new trace replaces the active points. Undo with Ctrl+Z. Add a separate curve for each color.</p>
  <p><b>4 · Review</b><br>Drag points with Select (V), add (P) or erase (E). Orange marks indicate ambiguous matches or missing samples. Gaps stay blank. ΔY / px is sensitivity to a one-pixel shift, not experimental uncertainty. O hides the overlay. Scroll to zoom, hold Space to pan.</p>
  <p><b>5 · Compare and save</b><br>Match units before comparing. Residuals are Y minus linearly interpolated reference, with no extrapolation. Marked values are included. Export a ZIP to preserve your work before leaving. It includes the source image.</p>`,`
  <p><b>1 · 导入图片</b><br>拖入 PDF，选择页码并框选图表，保留刻度。也可粘贴截图或拖入 PNG、JPEG、WebP。每张图片保留一幅笛卡尔坐标图。</p>
  <p><b>2 · 标定坐标轴</b><br>在每条轴上各选两个已知刻度，填写实际读数。对数轴也填写原值。自动识别的边框需要核对，提取仅限标定范围。</p>
  <p><b>3 · 提取曲线</b><br>用吸管取色，用遮罩（M）排除图例。设置最大采样间距后提取。再次提取会替换当前曲线的点，Ctrl+Z 可撤销。不同颜色请分别添加曲线。</p>
  <p><b>4 · 逐点复核</b><br>选择（V）可拖动修正，加点（P）、擦除（E）能手动编辑。橙色表示待复核或缺失，缺失值留空。ΔY / px 表示偏移一个像素时的读图灵敏度，并非实验不确定度。O 隐藏叠加层，滚轮缩放，按住空格平移。</p>
  <p><b>5 · 对比和保存</b><br>请先统一单位。残差为提取值减去线性插值的参考值，不外推。统计含待复核点。离开前请导出 ZIP 保存工作，包内含原始图像。</p>`))
}
function referenceDialog(){
  dialog(t('Compare with a reference','与仿真或参考数据对比'),`<p>${esc(curve().name)} · ${t('Paste X,Y in the same units. We use the first two columns, interpolate linearly at traced X and never extrapolate. ΔY = traced − reference.','粘贴单位一致的 X、Y 数据。取前两列，在提取点的 X 位置线性插值，不做外推。ΔY = 提取值 − 参考值。')}</p>
    ${button('browseRef','upload',t('Open CSV / TSV / TXT','打开 CSV / TSV / TXT'),'outline')}
    <textarea rows="7" id="refText" placeholder="X,Y&#10;400,0.12&#10;410,0.15" class="mono"></textarea>`,'compareNow',t('Compare','开始对比'))
  $('refText').focus()
}
function compareWith(ref){
  checkpoint();curve().ref=ref;tab='compare';hidden=false;modal.close();render()
}
function guarded(callback) {
  if(dirty&&!confirm(t('Replace this project? Unsaved changes will be lost.','替换当前项目？未导出的修改会丢失。')))return
  callback()
}
function validate(data,w,h) {
  const finite=Number.isFinite, ok=v=>{if(!v)throw Error('project')}
  const point=p=>finite(p.x)&&finite(p.y)
  const text=s=>typeof s==='string'&&s.length<=512
  ok(data.notes===undefined||(typeof data.notes==='string'&&data.notes.length<=4000))
  ok(data.version===1&&text(data.name)&&Array.isArray(data.curves)&&data.curves.length>=1&&data.curves.length<=100)
  if(data.pdfSource!==undefined){
    const s=data.pdfSource, r=s?.crop
    ok(s&&text(s.file)&&text(s.pdfjs)&&Number.isSafeInteger(s.page)&&s.page>0)
    ok([150,300,450].includes(s.dpi)&&[0,90,180,270].includes(s.rotation))
    ok(r&&[r.x,r.y].every(v=>Number.isSafeInteger(v)&&v>=0)&&r.w===w&&r.h===h)
  }
  const a=data.axes
  ok(Array.isArray(a.p)&&a.p.length===4&&a.p.every(p=>point(p)&&p.x>=0&&p.y>=0&&p.x<=w&&p.y<=h))
  for(const k of ['x','y'])ok(text(a[k].label)&&typeof a[k].log==='boolean')
  calibration(a)
  ok(Array.isArray(data.mask)&&data.mask.length<1000&&data.mask.every(m=>[m.x0,m.x1,m.y0,m.y1].every(finite)))
  for(const c of data.curves){
    ok(text(c.name)&&typeof c.color==='string'&&/^#[a-f\d]{6}$/i.test(c.color)&&typeof c.visible==='boolean')
    ok(Number.isInteger(c.step)&&c.step>=1&&c.step<=2000&&Number.isInteger(c.tolerance)&&c.tolerance>=1&&c.tolerance<=200)
    ok(Array.isArray(c.points)&&c.points.length<=100000&&c.points.every(p=>p.kind==='gap'?finite(p.s):point(p)&&['auto','manual','check'].includes(p.kind)))
    ok(Array.isArray(c.ref)&&c.ref.length<=100000&&c.ref.every((p,i)=>point(p)&&(!i||c.ref[i-1].x<p.x)))
  }
  delete data.pending
}
function importCanvas(canvas,name,data,pdfSource){
  const {width:w,height:h}=canvas,isNew=!data
  if(data)validate(data,w,h)
  guarded(()=>{
    let pixels
    if(isNew){
      pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h)
      data={version:1,name,pending:true,mask:[],axes:{
        p:frame(pixels),x:{min:0,max:1,log:false,label:'X'},y:{min:0,max:1,log:false,label:'Y'}}}
      if(pdfSource)data.pdfSource=pdfSource
    }
    setup(data,canvas,isNew,pixels)
    modal.close()
  })
}
async function openFile(file){
  if(!file)return
  if(modal.open&&$('pdfSheet'))return
  try{
    if(file.size>96*1024*1024)throw Error('size')
    if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))return openPdf(file)
    let data,blob=file
    if(/\.json$/i.test(file.name)) {
      data=JSON.parse(await file.text())
      if(!/^data:image\/png;base64,/.test(data.image))throw Error()
      blob=new Blob([decodePNG(data.image)],{type:'image/png'})
      delete data.image
    }else if(!/^image\/(png|jpeg|webp)$/i.test(file.type)&&!/\.(png|jpe?g|webp)$/i.test(file.name))throw Error()
    const pic=await createImageBitmap(blob)
    const canvas=makeCanvas(), w=canvas.width=pic.width,h=canvas.height=pic.height
    if(Math.min(w,h)<24||Math.max(w,h)>10000||w*h>20000000){pic.close();throw Error('size')}
    const g=canvas.getContext('2d',{willReadFrequently:true})
    g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(pic,0,0);pic.close()
    importCanvas(canvas,file.name,data)
  }catch(e){
    const msg=e.message==='size'?t('Use a file up to 96 MB. Images must be 24–10000 px per side, up to 20 MP.','文件不超过 96 MB，图片单边 24 至 10000 像素，最多 2000 万像素。'):t('Use PDF, PNG, JPEG, WebP or a TracePlot project.','请选择 PDF、PNG、JPEG、WebP 或 TracePlot 工程。')
    if(modal.open)$('error').textContent=msg
    else notify(msg)
  }
}
function decodePNG(url) {
  const s=atob(url.split(',')[1]), a=new Uint8Array(s.length)
  for(let i=0;i<a.length;i++)a[i]=s.charCodeAt(i)
  return a
}
function save(data,suffix,mime){
  const blob=data instanceof Blob?data:new Blob([data],{type:mime})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=project.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]/g,'_').slice(0,120)+suffix
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function exportFile(kind){
  if(kind==='csv')return save('\ufeff'+table(project),'.csv','text/csv;charset=utf-8')
  if(kind==='python')return save(pythonScript(project),'_replot.py','text/plain')
  const url=source.toDataURL()
  const json=JSON.stringify({...project,image:url})
  if(kind==='project')save(json,'.trace.json','application/json')
  else save(zip({'data.csv':'\ufeff'+table(project),'replot.py':pythonScript(project),'project.trace.json':json,
    ...(project.notes?{'citation.txt':project.notes+'\n'}:{}),
    'source.png':decodePNG(url),'README.txt':t('TracePlot 1 | Research bundle','TracePlot 1 | 科研复核包')+'\n\n'+
    t(`Import project.trace.json in TracePlot to review the calibration, masks, references and pixel coordinates.
Run python replot.py with Matplotlib 3.6+ to create PNG & SVG. Use --stats-only without Matplotlib.
data.csv includes all curves, even hidden overlays. gap = no Y, check = review, manual = user edit.
y_per_pixel is a local sensitivity, not experimental uncertainty. Reference values use linear interpolation in X without extrapolation. Residuals = digitized minus reference. Check points are included.
source.png is the decoded figure on white. Check redistribution rights before sharing.`,
    `在 TracePlot 中导入 project.trace.json 即可复核标定、遮罩、参考数据和像素坐标。
使用 Matplotlib 3.6+ 执行 python replot.py 生成 PNG 和 SVG。不安装绘图库时可加 --stats-only。
data.csv 含所有曲线，包括隐藏的叠加层。gap 为缺失，check 为待复核，manual 为手动修改。
y_per_pixel 为局部灵敏度，不代表实验不确定度。参考值采用线性插值，不外推。残差为提取值减参考值。统计包含待复核点。
source.png 为白底解码图。分享前请确认原图授权。`)}),'_trace.zip')
  dirty=false
}
async function copyData(){
  const text=xyTable(curve(),cal)
  try{await navigator.clipboard.writeText(text);notify(t('X,Y copied as TSV','已复制 X、Y 两列，可直接粘贴到表格'))}
  catch{dialog(t('Copy with Ctrl+C','按 Ctrl+C 复制'),'<textarea rows="8" id="clip"></textarea>');$('clip').value=text;$('clip').select()}
}
function execute(id,el){
  const [action,key]=id.split(':'),i=Number(key),c=curve()
  if(draft&&!['import','language','help','close','browse','example','mark','apply','cancelAxes','detect','pan','plus','minus','fit','fold','data','compare'].includes(action))return
  switch(action){
    case 'help':return help()
    case 'language':zh=!zh;location.hash=zh?'zh':'en';break
    case 'close':return modal.close()
    case 'import':return dialog(t('Import figure or project','导入图片或工程'),`<button class="drop" data-act="browse">${icon('upload',26)}${t('Drop a file or click to browse','拖入文件或点击选择')}<small>PDF · PNG · JPEG · WebP · .trace.json</small></button>
      <p>${t('Paste a screenshot with Ctrl+V. Everything stays on your device.','也可按 Ctrl+V 粘贴截图。所有操作在本机完成。')}</p>${button('example','waves',t('Open demo spectra','打开光谱示例'),'text')}`)
    case 'browse':return $('file').click()
    case 'example':return guarded(()=>{modal.close();example()})
    case 'notes':
      dialog(t('Source & notes','来源和备注'),`<p>${t('Record the DOI, figure number, reference source and processing choices. Saved in the project and in citation.txt inside the ZIP.','记录论文 DOI、图号、参考数据来源及处理方法。备注会随工程保存，并写入复核包的 citation.txt。')}</p><textarea id="notes" rows="7" maxlength="4000"></textarea>`,'saveNotes',t('Save','保存'))
      $('notes').value=project.notes||''
      return $('notes').focus()
    case 'saveNotes':checkpoint();project.notes=$('notes').value.trim();modal.close();break
    case 'export':return popup(el,button('bundle','box',t('Research bundle · ZIP','科研复核包 · ZIP'),'text')+'<hr>'+button('csv','table',t('All curves · CSV','全部曲线 · CSV'))+button('python','code',t('Replot · Python','重绘脚本 · Python'))+button('project','save',t('Save project · JSON','保存工程 · JSON'))+'<hr>'+button('notes','edit',t('Source & notes','来源和备注')))
    case 'bundle':case 'csv':case 'python':case 'project':return exportFile(action)
    case 'calibrate':editAxes();break
    case 'cancelAxes':if(!project.pending){draft=null;mode='select'}break
    case 'detect':draft.p=frame(image);anchor=0;mode='axes';break
    case 'mark':anchor=i;mode='axes';break
    case 'apply':return applyAxes()
    case 'select':case 'point':case 'pan':case 'mask':case 'erase':case 'pipette':return setMode(mode===action?(draft?'axes':'select'):action)
    case 'overlay':hidden=!hidden;break
    case 'minus':return magnification(.8)
    case 'plus':return magnification(1.25)
    case 'fit':zoom=1;pan={x:0,y:0};return draw()
    case 'undo':return restore(history,future)
    case 'redo':return restore(future,history)
    case 'trace':{
      const points=trace(image,project.axes,c,project.mask)
      if(!points.some(p=>p.kind!=='gap'))return notify(t('No match. Pick a line color or increase tolerance.','未匹配到曲线，请重新取色或调高容差。'))
      checkpoint();c.tracedWith=traceSettings(c);c.points=points;c.visible=true;hidden=false;mode='select';selected=-1;focusFlags=false
      notify(units(valid(c))+' · '+flags(c).length+t(' to review',' 待复核'))
      break
    }
    case 'new':
      if(project.curves.length>=100)return notify(t('100 curves maximum','最多支持 100 条曲线'))
      checkpoint()
      project.curves.push(newCurve(project.curves.length+1,colors.find(color=>!project.curves.some(v=>v.color===color))??'#222222'))
      active=project.curves.length-1;selected=-1;focusFlags=false;mode='pipette';hidden=false;tab='data';break
    case 'eye':project.curves[i].visible=!project.curves[i].visible;hidden=false;break
    case 'more':return popup(el,button('rename:'+i,'edit',t('Rename','重命名'))+button('clear:'+i,'erase',t('Clear points','清空数据点'))+button('remove:'+i,'bin',t('Delete curve','删除曲线'),'danger',t('Delete curve','删除曲线'),project.curves.length<2))
    case 'rename':
      dialog(t('Curve name','曲线名称'),`<input id="name" maxlength="90" value="${esc(project.curves[i].name)}">`,'name:'+i,t('Save','保存'))
      return $('name').select()
    case 'name':if(!$('name').value.trim())return
      checkpoint();project.curves[i].name=$('name').value.trim();modal.close();break
    case 'clear':checkpoint();project.curves[i].points=[];selected=-1;break
    case 'remove':checkpoint();project.curves.splice(i,1);active=Math.min(project.curves.length-1,active-(i<active?1:0));selected=-1;break
    case 'series':active=i;selected=-1;focusFlags=false;mode='select';break
    case 'less':case 'moreStep':return change('step',clamp(c.step+(action==='less'?-1:1),1,2000))
    case 'color':mode='select';return change('color',key)
    case 'fold':$('dataPane').classList.toggle('folded');return renderTable()
    case 'data':case 'compare':tab=action;$('dataPane').classList.remove('folded');return renderTable()
    case 'flags':focusFlags=!focusFlags;selected=-1;$('dataPane').classList.remove('folded');break
    case 'row':{
      selected=i;c.visible=true;hidden=false
      const p=c.points[i], q=screen(p.kind==='gap'?cal.pixel(p.s,.5):p)
      if(q.x<12||q.y<12||q.x>stage.clientWidth-12||q.y>stage.clientHeight-12){
        pan.x+=stage.clientWidth/2-q.x;pan.y+=stage.clientHeight/2-q.y
      }
      renderSide();renderTools();renderTable();return draw()
    }
    case 'ref':return referenceDialog()
    case 'browseRef':return $('reference').click()
    case 'compareNow':
      try{return compareWith(parseReference($('refText').value))}
      catch{$('error').textContent=t('Use at least two numeric rows with unique X. Decimal point required.','请提供至少两行数值，X 不可重复，小数点用英文句点。');return}
    case 'removeRef':return compareWith([])
    case 'sampleRef':return compareWith(Array.from({length:81},(_,j)=>({x:400+5*j,y:spectrum(active%3,397+5*j)*.975})))
    case 'copy':return copyData()
  }
  render()
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]')
  $('menu').hidden=true
  if(el) execute(el.dataset.act,el)
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')$('menu').hidden=true
  if(modal.open){
    if(e.key==='Enter'&&$('name'))modal.querySelector('.primary').click()
    return
  }
  if(e.target.matches('input,textarea,select'))return
  if(e.key==='Enter'&&e.target.matches('.series'))return e.target.click()
  const k=e.key.toLowerCase()
  if(e.ctrlKey||e.metaKey){
    if(!['z','y','s'].includes(k))return
    e.preventDefault();return execute(k==='s'?'project':k==='y'||e.shiftKey?'redo':'undo')
  }
  if(k===' '&&!e.target.matches('button')){e.preventDefault();hold=true;board.style.cursor='grab';return}
  if(e.repeat)return
  if(k==='delete'&&!draft)return erasePoint(selected)
  const action=({v:'select',p:'point',m:'mask',e:'erase',h:'pan',o:'overlay',f:'fit',escape:draft?'cancelAxes':'select'})[k]
  if(action)execute(action)
})
document.addEventListener('keyup',e=>{if(e.key===' '){hold=false;renderTools()}})
window.onblur=()=>hold=false
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
$('reference').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(file&&$('refText'))$('refText').value=await file.text()
}
document.onpaste=e=>{
  const file=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'))
  if(file){e.preventDefault();openFile(file)}
}
document.ondragover=e=>{e.preventDefault();document.body.classList.add('dropping')}
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('dropping')}
document.ondrop=e=>{
  e.preventDefault();document.body.classList.remove('dropping')
  openFile(e.dataTransfer.files[0])
}
$('grip').onpointerdown=e=>{
  const grip=e.target,pane=$('dataPane'),start=pane.offsetHeight
  grip.setPointerCapture(e.pointerId)
  pane.classList.remove('folded')
  grip.onpointermove=m=>pane.style.height=clamp(start+e.clientY-m.clientY,60,innerHeight*.64)+'px'
  grip.onlostpointercapture=()=>{grip.onpointermove=null;renderTable()}
}
new ResizeObserver(()=>draw()).observe(stage)
example()

// UI source files are assembled into one inline module by build.mjs.
const $=id=>document.getElementById(id)
const stage=$('stage'), board=$('board'), ctx=board.getContext('2d'), modal=$('modal')
let zh=location.hash==='#zh'||(location.hash!=='#en' && (document.documentElement.lang==='zh-CN'||navigator.language.startsWith('zh')))
const t=(en,cn)=>zh?cn:en
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=(x,n=6)=>x==null || !Number.isFinite(x)?'—':String(+x.toPrecision(n))
const units=n=>n+t(' pts',' 点')
const curve=()=>project.curves[active]
const valid=c=>c.points.filter(p=>p.kind!=='gap').length
const flags=c=>c.points.filter(p=>['gap','check'].includes(p.kind))
const modeNames=()=>({auto:t('Traced','自动提取'),manual:t('Manual','手动'),gap:t('Missing','缺失'),check:t('Review','待复核')})
const button=(id,ico,label='',cls='',tip=label,disabled=false)=>`<button type="button" data-act="${id}" class="${cls}${label?'':' square'}" title="${esc(tip)}" aria-label="${esc(tip)}" ${disabled?'disabled':''}>${ico?icon(ico):''}${label}</button>`
const sq=(id,ico,tip,cls='',disabled=false)=>button(id,ico,'',cls,tip,disabled)
const sep='<span class="sep"></span>'
function traceSettings(c,axes=project.axes,mask=project.mask){
  const {color,tolerance,step}=c
  return {color,tolerance,step,anchors:axes.p,mask:mask.slice()}
}
function updateTraceNote(c){
  const note=$('traceNote')
  if(note)note.hidden=!c.points.length||!c.tracedWith||JSON.stringify(c.tracedWith)===JSON.stringify(traceSettings(c))
}
const newCurve=(i,color='#2463eb')=>({name:t('Curve ','曲线 ')+i,color,visible:true,step:Math.max(1,Math.round(source.width/120)),tolerance:56,ref:[],points:[]})
const makeCanvas=()=>document.createElement('canvas')
let source=makeCanvas(),image,colors,project,active=0,cal,mode='select',draft,anchor=0,tab='data',selected=-1,hidden=false
let zoom=1,pan={x:0,y:0},scaleFactor=1,origin,gesture,hold=false,focusFlags=false,dirty=false,history=[],future=[],noteTimer
function notify(message) {
  $('notice').textContent=message
  $('notice').hidden=false
  clearTimeout(noteTimer)
  noteTimer=setTimeout(()=>$('notice').hidden=true,3500)
}
function snapshot(){return structuredClone({project,active})}
function checkpoint() {
  history.push(snapshot())
  if(history.length>32) history.shift()
  future=[]
  dirty=true
}
function restore(from,to) {
  if(!from.length || draft) return
  to.push(snapshot())
  ;({project,active}=from.pop())
  cal=calibration(project.axes)
  selected=-1;focusFlags=false;dirty=true
  render()
}
function setup(data,canvas,needsAxes=false,pixels) {
  $('notice').hidden=true
  const next=calibration(data.axes)
  pixels??=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height)
  project=data;source=canvas;image=pixels;colors=palette(pixels);cal=next
  mode='select';active=0;history=[];future=[];draft=null;tab='data';selected=-1;dirty=false;hidden=false;focusFlags=false
  if(needsAxes) {
    project.curves=[newCurve(1,colors[0]??'#222222')]
    editAxes()
  }
  zoom=1;pan={x:0,y:0}
  render()
}
function example(){
  const canvas=makeCanvas(), demo=drawExample(canvas)
  for(const c of demo.curves)c.tracedWith=traceSettings(c,demo.axes,demo.mask)
  setup(demo,canvas)
}
function render() {
  document.documentElement.lang=zh?'zh-CN':'en'
  document.title='TracePlot · '+project.name
  $('header').innerHTML=`<div class="flex brand">${logo}TracePlot</div>${sep}
  <button class="project" data-act="import">${icon('image')}<span class="truncate">${esc(project.name)}</span>${project.demo?'<span class="tag">'+t('Demo','示例')+'</span>':''}${icon('down',14)}</button>
  <div class="spacer"></div><div class="actions">${button('language','globe',t('中文','EN'))}${sq('help','help',t('Quick guide','使用指南'))}</div>${sep}
  <button class="outline" data-act="import">${icon('upload')}${t('Import','导入图片')}<span class="optional">${t('figure','')}</span></button>
  <button class="primary" data-act="export" ${draft?'disabled':''}>${icon('download')}${t('Export','导出')}${icon('down',14)}</button>`
  renderTools();renderSide();renderTable();draw()
}

function renderTools(){
  const tool=(id,ico,label,key,cls='optional')=>`<button data-act="${id}" class="${mode===id?'on':''}" title="${label} (${key})" aria-label="${label}" ${draft?'disabled':''}>${icon(ico,18)}<span class="${cls}">${label}</span></button>`
  $('tools').innerHTML=tool('select','cursor',t('Select','选择'),'V','compact')+
    sq('pan','hand',t('Pan (H or hold Space)','平移（H 或按住空格）'),mode==='pan'?'on':'')+sep+
    tool('point','point',t('Add point','加点'),'P','compact')+tool('erase','erase',t('Erase','擦除'),'E')+
    tool('mask','mask',t('Mask','遮罩'),'M')+sep+
    sq('undo','undo',t('Undo','撤销')+' (Ctrl+Z)','',draft||!history.length)+
    sq('redo','redo',t('Redo','重做')+' (Ctrl+Y)','',draft||!future.length)+
    '<div class="spacer"></div>'+sq('overlay',hidden?'hide':'eye',t('Toggle overlay','切换叠加层')+' (O)',hidden?'on':'',!!draft)+sep+
    sq('minus','minus',t('Zoom out','缩小'))+'<button data-act="fit" id="zoom" class="mono"></button>'+
    sq('plus','plus',t('Zoom in','放大'))+sq('fit','fit',t('Fit to view','适应窗口')+' (F)')
  const instructions={
    select:'',pan:t('Drag to pan · scroll to zoom','拖动平移 · 滚轮缩放'),
    pipette:t('Click a solid part of the line to sample its color','点击曲线颜色最实的部位取色'),
    point:t('Click to place a point · Esc to finish','点击添加数据点 · Esc 结束'),
    erase:t('Click a point to remove it','点击数据点以擦除'),
    mask:t('Drag to exclude an area · click a mask to remove · retrace to apply','框选要排除的区域 · 点击遮罩删除 · 重新提取后生效'),
    axes:t('Mark tick ','点击刻度 ')+['X₁','X₂','Y₁','Y₂'][anchor]+t(' · confirm its value in the panel',' · 在面板内确认读数')
  }
  $('hint').textContent=instructions[mode]
  $('hint').hidden=!instructions[mode]
  board.style.cursor=mode==='pan'||hold?'grab':mode==='select'?'default':'crosshair'
  $('loupe').hidden=true
  updateZoom()
}
function updateZoom(){if($('zoom'))$('zoom').textContent=Math.round(zoom*100)+'%'}
function renderSide(){
  if(draft) return axisPanel()
  const c=curve()
  const axisRow=(axis,key)=>`<div class="axisline"><b>${key}</b><span class="mono truncate" title="${esc(axis.label)}">${fmt(axis.min)}  →  ${fmt(axis.max)}</span><small>${axis.log?t('Log₁₀','对数'):t('Linear','线性')}</small></div>`
  $('side').innerHTML=`<div class="block" id="axes">
    <div class="title">${icon('axes',19)}<h2>${t('Axes','坐标轴')}</h2>
    <div class="actions spacer"><span class="tag good">${icon('check',13)}${t('Calibrated','已标定')}</span>${sq('calibrate','edit',t('Edit calibration','编辑标定'),'small')}</div></div>
    ${axisRow(project.axes.x,'X')}${axisRow(project.axes.y,'Y')}</div>
    <div class="block" id="curves">
    <div class="title">${icon('waves',19)}<h2>${t('Curves','曲线')}</h2><span class="count">${project.curves.length}</span>
    ${button('new','plus',t('Add','添加'),'text small spacer')}</div>
    ${project.curves.map((v,i)=>`<div class="series ${i===active?'active':''}" data-act="series:${i}" role="button" tabindex="0">
    <i class="dot" style="--c:${v.color}"></i><b class="grow truncate" title="${esc(v.name)}">${esc(v.name)}</b><small>${units(valid(v))}</small>
    <div class="actions">${sq('eye:'+i,v.visible?'eye':'hide',t('Toggle points','显示或隐藏数据点'),'small')}${sq('more:'+i,'more',t('Curve options','曲线选项'),'small more')}</div></div>`).join('')}</div>
    <div class="block" id="trace">
    <div class="title">${icon('tune',19)}<h2>${t('Extraction','提取设置')}</h2></div>
    <h3>${t('Curve color','曲线颜色')}</h3>
    <div class="flex" style="margin-top:8px"><label class="colorbox flex"><i style="--c:${c.color}"></i><span class="mono">${c.color.toUpperCase()}</span><input type="color" id="color" value="${c.color}" aria-label="RGB"></label>
    ${sq('pipette','pipette',t('Pick color from image','从图中吸取颜色'),'outline '+(mode==='pipette'?'on':''))}</div>
    ${project.demo?'':`<div class="swatches">${colors.map(v=>`<button data-act="color:${v}" style="--c:${v}" title="${v}"></button>`).join('')}</div>`}
    <label class="control"><span class="between">${t('Color tolerance','颜色容差')}<output id="tol">${c.tolerance}</output></span>
    <input type="range" min="1" max="200" value="${c.tolerance}" id="tolerance"></label>
    <div class="control between">${t('Sample spacing','采样间距')}<div class="stepper flex">
    ${sq('less','minus','−','small')}<input type="number" min="1" max="2000" id="step" value="${c.step}" aria-label="px"><small>px</small>${sq('moreStep','plus','+','small')}</div></div>
    ${button('trace','wand',t('Trace curve','自动提取曲线'),'primary full')}
    <p class="note" hidden id="traceNote">${t('Settings changed. Trace again to replace the current points, including manual edits.','提取设置已更改。重新提取将覆盖已有数据点，包括手动修改。')}</p>
    ${project.mask.length&&!project.demo?button('mask','mask',t('Excluded regions','已遮罩区域')+' · '+project.mask.length,'small text'):''}</div>
    <div class="privacy">${icon('shield',15)}${t('Local processing · No uploads','本地处理 · 图片不会上传')}</div>`
  updateTraceNote(c)
  $('tolerance').oninput=e=>$('tol').value=e.target.value
  $('tolerance').onchange=e=>change('tolerance',+e.target.value)
  $('step').onchange=e=>{
    const step=clamp(Math.round(+e.target.value),1,2000)
    if(step!==c.step){checkpoint();c.step=step;updateTraceNote(c);renderTools()}
    e.target.value=step
  }
  $('color').onchange=e=>change('color',e.target.value)
}
function change(prop,value){
  if(curve()[prop]!==value){checkpoint();curve()[prop]=value}
  renderSide();renderTools();draw()
}
function editAxes(){
  draft=structuredClone(project.axes)
  anchor=0;mode='axes';hidden=false
  $('side').scrollTop=0
}
function axisPanel(){
  const pair=(key,i)=>`<div class="pair"><div class="between"><h3>${key.toUpperCase()} ${t('axis','轴')}</h3>
    <select data-axis="${key}" data-key="log"><option value="0">${t('Linear','线性')}</option><option value="1" ${draft[key].log?'selected':''}>Log₁₀</option></select></div>
    <input data-axis="${key}" data-key="label" maxlength="120" value="${esc(draft[key].label)}" placeholder="${t('Axis title & units','坐标名称及单位')}">
    ${['min','max'].map((prop,j)=>`<div class="anchor">
    ${button('mark:'+(i+j),'target',key.toUpperCase()+(j+1),anchor===i+j?'on':'outline')}
    <input type="number" step="any" data-axis="${key}" data-key="${prop}" value="${draft[key][prop]}" aria-label="${key+prop}">
    <small class="mono">${Math.round(draft.p[i+j].x)}, ${Math.round(draft.p[i+j].y)}</small></div>`).join('')}</div>`
  $('side').innerHTML=`<div class="block cal">
  <div class="title">${icon('target')}<h2>${t('Calibrate axes','标定坐标轴')}</h2></div>
  <p class="note">${t('Check the proposed bounds. Choose X1, X2, Y1 or Y2, click its tick on the figure, then enter the value. Use the outermost labeled ticks.','核对自动定位的范围。选中 X1、X2、Y1 或 Y2，点击图中对应刻度并填写读数。尽量选最外侧的已知刻度。')}</p>
  ${button('detect','fit',t('Detect frame again','重新识别边框'),'outline small')}
  ${pair('x',0)}${pair('y',2)}<div id="axisError" class="error"></div>
  <div class="flex calactions">${project.pending?'':button('cancelAxes','',t('Cancel','取消'),'outline')}
  ${button('apply','check',t('Apply calibration','确认标定'),'primary')}</div></div>`
  $('side').oninput=e=>{
    const {key,axis}=e.target.dataset
    if(!axis||!draft)return
    draft[axis][key]=key==='log'?e.target.value==='1':key==='label'?e.target.value:e.target.valueAsNumber
  }
}
const coords=p=>Math.round(p.x)+', '+Math.round(p.y)
function applyAxes(){
  try {
    const next=calibration(draft)
    checkpoint()
    if(project.pending)history=[]
    delete project.pending
    for(const c of project.curves)for(const p of c.points)if(p.kind==='gap')p.s=next.fraction(cal.pixel(p.s,0)).x
    project.axes=draft;cal=next;draft=null;mode='select';render()
  } catch(e) {
    $('axisError').textContent=e.message==='axisValues'?t('Enter distinct finite readings. Log inputs must be positive.','两个刻度读数必须不同，对数轴读数须为正。'):t('Mark two distinct ticks on each axis. Axes cannot be parallel.','请在每条轴上标出两个不同的刻度，横纵轴不能平行。')
  }
}

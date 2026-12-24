
function renderTable(){
  const c=curve(), rows=readings(c,cal), n=flags(c).length, comparing=tab==='compare'
  const folded=$('dataPane').classList.contains('folded')
  $('tabs').innerHTML=`<button class="tab ${comparing?'':'active'}" data-act="data">${icon('table')}${t('Data points','数据点')} <span class="count">${valid(c)}</span></button>
  <button class="tab ${comparing?'active':''}" data-act="compare">${icon('compare')}${t('Compare','仿真对比')}</button>
  <div class="actions spacer">${n&&!comparing?button('flags','warning',n+' '+t('to review','待复核'),'warn small '+(focusFlags?'on':'')):''}
  ${comparing?button('ref','upload',t('Reference','参考数据'),'small','',!!draft):button('copy','copy',t('Copy X,Y','复制 X,Y'),'small',t('Copy two columns for a spreadsheet','复制两列数据到表格'),!!draft)}
  ${sq('fold',folded?'up':'down',t('Resize panel','收放面板'),'small')}</div>`
  const grid=$('grid')
  if(draft) {
    grid.innerHTML=`<div class="empty">${icon('axes',22)}${t('Confirm the axis values to start tracing.','请先确认坐标轴标定，再提取曲线。')}</div>`
    return
  }
  if(comparing&&!c.ref.length) {
    grid.innerHTML=`<div class="empty">${t('Overlay an X,Y reference and measure residuals for ','为下列曲线叠加 X、Y 参考数据并计算残差 · ')}${esc(c.name)}
    <div class="flex">${button('ref','upload',t('Paste or import CSV','粘贴或导入 CSV'),'outline')}${project.demo?button('sampleRef','',t('Try example','试用示例'),'text'):''}</div></div>`
    return
  }
  if(!rows.length) {
    grid.innerHTML=`<div class="empty">${t('Pick the line color and trace, or add points manually.','吸取曲线颜色后自动提取，也可用加点工具手动取点。')}</div>`
    return
  }
  const stats=metrics(rows)
  const prefix=comparing?`<div class="stats">${stats?`<span>n <b>${stats.n}</b></span><span>MAE <b>${fmt(stats.mae,4)}</b></span><span>RMSE <b>${fmt(stats.rmse,4)}</b></span><span>${t('Bias','平均偏差')} <b>${fmt(stats.bias,4)}</b></span>${residualView(rows)}`:t('No overlap','无重叠数据')}${button('removeRef','close',t('Remove','移除'),'small spacer')}</div>`:''
  const head=comparing?`<th>${t('Reference','参考值')}</th><th>Δ Y</th>`:`<th title="${t('Largest change in Y for a one-pixel shift, not a confidence interval','偏移一像素引起的最大 Y 变化，非置信区间')}">ΔY / px</th><th class="compact">${t('Pixel (x, y)','像素 (x, y)')}</th>`
  const names=modeNames()
  grid.innerHTML=prefix+`<table><thead><tr><th>#</th><th title="${esc(project.axes.x.label)}">X</th><th title="${esc(project.axes.y.label)}">Y</th>${head}<th>${t('Status','状态')}</th></tr></thead>
  <tbody>${rows.map((r,i)=>{
    if(focusFlags&&n&&!comparing&&['auto','manual'].includes(r.kind))return ''
    return `<tr data-act="row:${r.index}" class="${selected===r.index?'selected':''}"><td>${i+1}</td><td>${fmt(r.x,8)}</td><td>${fmt(r.y,8)}</td>
    ${comparing?`<td>${fmt(r.ref)}</td><td>${fmt(r.delta)}</td>`:`<td>${fmt(r.sensitivity,4)}</td><td class="compact">${r.px==null?'—':fmt(r.px,5)+', '+fmt(r.py,5)}</td>`}
    <td><span class="flag ${r.kind}"><i></i>${names[r.kind]}</span></td></tr>`
  }).join('')}</tbody></table>`
  if(selected>=0) grid.querySelector('.selected')?.scrollIntoView({block:'nearest'})
}
const screen=p=>({x:origin.x+(p.x+.5)*scaleFactor,y:origin.y+(p.y+.5)*scaleFactor})
const pixel=p=>({x:(p.x-origin.x)/scaleFactor-.5,y:(p.y-origin.y)/scaleFactor-.5})
const inside=p=>p.x>=0&&p.x<source.width&&p.y>=0&&p.y<source.height
function ring(p,r,stroke,fill,w=1.7){
  ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI)
  ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=w;ctx.strokeStyle=stroke;ctx.stroke()
}
function path(points,color,width,dash=[]){
  ctx.beginPath()
  let move=true
  for(const p of points) {
    if(!p || !Number.isFinite(p.x+p.y)){move=true;continue}
    const q=screen(p)
    if(move)ctx.moveTo(q.x,q.y)
    else ctx.lineTo(q.x,q.y)
    move=false
  }
  ctx.lineWidth=width;ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])
}
function paintMask(m){
  const p=screen({x:m.x0,y:m.y0}),w=(m.x1-m.x0)*scaleFactor,h=(m.y1-m.y0)*scaleFactor
  ctx.fillStyle='#ff924533';ctx.strokeStyle='#df752a';ctx.lineWidth=1.3
  ctx.fillRect(p.x,p.y,w,h);ctx.setLineDash([4,3]);ctx.strokeRect(p.x,p.y,w,h);ctx.setLineDash([])
}
function draw(){
  const w=stage.clientWidth,h=stage.clientHeight,dpr=window.devicePixelRatio||1
  if(w<80||h<80)return
  if(board.width!==Math.round(w*dpr)||board.height!==Math.round(h*dpr)){
    board.width=Math.round(w*dpr);board.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.clearRect(0,0,w,h)
  const pad=w<600?14:28
  scaleFactor=Math.min((w-pad*2)/source.width,(h-pad*2)/source.height)*zoom
  const W=source.width*scaleFactor,H=source.height*scaleFactor
  pan.x=clamp(pan.x,30-(w+W)/2,(w+W)/2-30)
  pan.y=clamp(pan.y,30-(h+H)/2,(h+H)/2-30)
  origin={x:(w-W)/2+pan.x,y:(h-H)/2+pan.y}
  ctx.save()
  ctx.shadowColor='#1d365c28';ctx.shadowBlur=14;ctx.shadowOffsetY=3
  ctx.fillStyle='white';ctx.fillRect(origin.x,origin.y,W,H)
  ctx.restore()
  ctx.imageSmoothingEnabled=scaleFactor<3;ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,origin.x,origin.y,W,H)
  updateZoom()
  if(draft){
    const p=draft.p
    path(p.slice(0,2),'#2166fb',1.8,[6,4]);path(p.slice(2),'#923af2',1.8,[6,4])
    for(const i of [0,1,2,3].sort((a,b)=>(a===anchor)-(b===anchor))){
      const q=screen(p[i]), color=i<2?'#245ce5':'#843be5'
      ring(q,i===anchor?6:4,'white',color,1.5)
      const x=clamp(q.x+(i<2?-15:-40),0,w-30),y=clamp(q.y+(i<2?9:-22),0,h-20)
      ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,30,20,4);ctx.fill()
      ctx.fillStyle='#fff';ctx.font='600 12px Segoe UI,sans-serif';ctx.fillText(['X1','X2','Y1','Y2'][i],x+7,y+14)
    }
    return
  }
  if(hidden)return
  if(mode==='mask') project.mask.forEach(paintMask)
  if(gesture?.kind==='mask')paintMask(rect(gesture.first,gesture.last))
  const c=curve()
  if(c.ref.length) {
    ctx.save()
    const corners=[[0,0],[1,0],[1,1],[0,1]].map(a=>screen(cal.pixel(...a)))
    ctx.beginPath();for(const p of corners)ctx.lineTo(p.x,p.y)
    ctx.closePath();ctx.clip()
    path(c.ref.map(p=>cal.project(p.x,p.y)),'#172749',2,[6,4])
    ctx.restore()
  }
  for(const v of project.curves) {
    if(!v.visible)continue
    const current=v===c
    const points=v.points
    const radius=clamp(v.step*scaleFactor*.28,2.1,3.9)
    for(let i=0;i<points.length;i++) {
      const p=points[i], focused=current&&selected===i
      if(p.kind==='gap'){
        if(current) {
          const a=cal.pixel(p.s,0),b=cal.pixel(p.s,1)
          if(focused)path([a,b],'#ea8a15',1.6,[3,3])
          ring(screen(a),3,'white','#ee921c',1)
        }
        continue
      }
      const q=screen(p)
      if(q.x<0||q.x>w||q.y<0||q.y>h)continue
      if(focused)ring(q,10,'#172749','#ffffff80')
      if(current)ring(q,radius,p.kind==='check'?'#cf690b':v.color,p.kind==='check'?'#ffe1a6':'white',1.7)
      else ring(q,1.8,'#ffffffdd',v.color,.85)
    }
  }
}
function magnify(p,q){
  const canvas=$('loupe'),g=canvas.getContext('2d')
  canvas.hidden=false
  canvas.style.left=clamp(q.x+(q.x+182<stage.clientWidth?22:-176),0,stage.clientWidth-157)+'px'
  canvas.style.top=clamp(q.y-162,0,stage.clientHeight-157)+'px'
  g.fillStyle='white';g.fillRect(0,0,151,151);g.imageSmoothingEnabled=false
  g.drawImage(source,Math.round(p.x)-10,Math.round(p.y)-10,21,21,0,0,151,151)
  g.fillStyle='#ec2956';g.fillRect(75,0,1,151);g.fillRect(0,75,151,1);g.strokeStyle='#ec2956';g.strokeRect(72,72,7,7)
}
function magnification(factor,q={x:stage.clientWidth/2,y:stage.clientHeight/2}){
  const previous=zoom
  zoom=clamp(zoom*factor,.4,30)
  pan.x+=(q.x-stage.clientWidth/2-pan.x)*(1-zoom/previous)
  pan.y+=(q.y-stage.clientHeight/2-pan.y)*(1-zoom/previous)
  draw()
}
function rect(a,b) {return {x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)}}
function at(e){const box=board.getBoundingClientRect();return {x:e.clientX-box.left,y:e.clientY-box.top}}
function nearest(q) {
  let best=-1, d=12
  if(!curve().visible||hidden)return best
  curve().points.forEach((p,i)=>{
    const r=dist(q,screen(p))
    if(r<d){d=r;best=i}
  })
  return best
}
function sortPoints(point){
  const order=p=>p.kind==='gap'?p.s:cal.fraction(p).x
  curve().points.sort((a,b)=>order(a)-order(b))
  selected=curve().points.indexOf(point)
}
function erasePoint(i) {
  if(i<0)return
  checkpoint()
  const points=curve().points,p=points[i]
  if(p.kind==='gap'||p.kind==='manual')points.splice(i,1)
  else points[i]={kind:'gap',s:cal.fraction(p).x}
  selected=-1;render()
}
function setMode(next) {
  mode=next
  if(!['pan','select'].includes(mode))hidden=false
  renderTools();renderSide();draw()
}
board.onpointerdown=e=>{
  if(gesture || e.button>1)return
  const q=at(e), p=pixel(q)
  stage.focus({preventScroll:true})
  board.setPointerCapture(e.pointerId)
  if(e.button===1||hold||mode==='pan'){
    gesture={kind:'pan',q,pan:{...pan}};board.style.cursor='grabbing';return
  }
  if(!inside(p))return
  if(draft) {
    draft.p[anchor]=p
    anchor=(anchor+1)%4;renderSide();renderTools();draw();return
  }
  const c=curve(), i=nearest(q)
  if(mode==='pipette') {
    const j=4*(clamp(Math.round(p.y),0,image.height-1)*image.width+clamp(Math.round(p.x),0,image.width-1))
    change('color',hex([...image.data.slice(j,j+3)]));setMode('select')
  } else if(mode==='point') {
    checkpoint()
    const mark={...p,kind:'manual'}
    const f=cal.fraction(p).x
    let gap=-1,threshold=c.step*.5/cal.w
    c.points.forEach((pt,j)=>{
      if(pt.kind==='gap'&&Math.abs(pt.s-f)<=threshold){gap=j;threshold=Math.abs(pt.s-f)}
    })
    if(gap>=0)c.points[gap]=mark
    else c.points.push(mark)
    c.visible=true;sortPoints(mark);render()
  } else if(mode==='mask')gesture={kind:'mask',first:p,last:p}
  else if(mode==='erase')erasePoint(i)
  else {
    selected=i
    if(i!==-1)gesture={kind:'move',q,i,started:false}
    else gesture={kind:'pan',q,pan:{...pan}}
    renderTable();draw()
  }
}
board.onpointermove=e=>{
  const q=at(e),p=pixel(q)
  if(gesture?.kind==='pan'){
    pan={x:gesture.pan.x+q.x-gesture.q.x,y:gesture.pan.y+q.y-gesture.q.y}
    draw();return
  }
  if(!inside(p)){$('status').textContent='';$('loupe').hidden=true;return}
  const v=cal.value(p)
  $('status').textContent=draft?coords(p)+' px':'X  '+fmt(v.x)+'   ·   Y  '+fmt(v.y)
  if(['axes','pipette','point'].includes(mode)||gesture?.kind==='move')magnify(p,q)
  if(gesture?.kind==='move' && (gesture.started||dist(q,gesture.q)>2)){
    if(!gesture.started){checkpoint();gesture.started=true}
    curve().points[gesture.i]={...p,kind:'manual'}
    draw()
  }else if(gesture?.kind==='mask'){gesture.last=p;draw()}
  else if(mode==='select'&&!hold)board.style.cursor=nearest(q)>=0?'move':'default'
}
board.onpointerup=board.onpointercancel=()=>{
  const g=gesture
  gesture=null
  if(!g)return
  if(g.kind==='move'&&g.started)sortPoints(curve().points[g.i])
  if(g.kind==='mask'){
    const m=rect(g.first,g.last)
    if((m.x1-m.x0)*scaleFactor>3&&(m.y1-m.y0)*scaleFactor>3){
      checkpoint();project.mask.push(m)
    } else {
      const i=project.mask.findIndex(r=>m.x0>=r.x0&&m.x0<=r.x1&&m.y0>=r.y0&&m.y0<=r.y1)
      if(i!==-1){checkpoint();project.mask.splice(i,1)}
    }
  }
  if(g.kind==='pan'){board.style.cursor=hold||mode==='pan'?'grab':'default';return}
  render()
}
board.onpointerleave=()=>{$('loupe').hidden=true;$('status').textContent=''}
board.onwheel=e=>{e.preventDefault();$('loupe').hidden=true;magnification(Math.exp(-e.deltaY*.0015),at(e))}

// A symmetric residual plot in calibrated X. No segment spans a missing sample.
function residualView(rows) {
  const values=rows.filter(r=>Number.isFinite(r.delta))
  if(!values.length)return ''
  const worst=values.reduce((a,b)=>Math.abs(a.delta)>=Math.abs(b.delta)?a:b)
  const peak=Math.abs(worst.delta)
  const width=180,mid=18
  const dots=values.map(r=>{
    const x=cal.x.fraction(r.x)*width
    if(!Number.isFinite(x)||x<-.001||x>width+.001)return ''
    const y=mid-(peak?r.delta/peak*15:0)
    return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r===worst?2.8:1.65}" fill="${r===worst?'#e57c21':'#245ce5'}"/>`
  }).join('')
  const title=t('Go to largest absolute residual','定位最大绝对残差')+' · X = '+fmt(worst.x)+', ΔY = '+fmt(worst.delta)
  return `<button class="residual" data-act="row:${worst.index}" title="${title}" aria-label="${title}">
    <svg width="186" height="36" viewBox="-3 0 186 36" aria-hidden="true"><path d="M0 18H180" stroke="#a2b1c9" stroke-dasharray="3 3"/>${dots}</svg>
    <span>max |ΔY| <b>${fmt(peak,4)}</b></span>${icon('target',15)}</button>`
}

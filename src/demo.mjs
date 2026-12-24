import { trace } from './core.mjs'

// A deterministic synthetic raster. The extraction only sees pixels.
export function spectrum(i,x) {
  const peak=(center,sigma)=>Math.exp(-.5*((x-center)/sigma)**2)
  const ripple=.003*Math.sin(x*1.53+i)+.002*Math.sin(.8*x)
  return .03+.032*i+ripple+
    .08*peak(432+5*i,12)+(.12-.018*i)*peak(461+6*i,15)+
    [1.035,.87,.735][i]*peak([516,563,622][i],[22,26,29][i])+
    [.23,.2,.161][i]*peak([560,613,678][i],28)+.035*peak(725+2*i,19)
}

export function drawExample(canvas) {
  const width=1480, height=856
  canvas.width=width; canvas.height=height
  const g=canvas.getContext('2d',{willReadFrequently:true})
  const l=154,r=1394,t=64,b=724
  const X=x=>l+(x-400)/400*(r-l), Y=y=>b-y/1.2*(b-t)
  g.fillStyle='white'
  g.fillRect(0,0,width,height)
  g.translate(.5,.5)
  const line=(x,y,a,b,c='#242c3a',w=2.5)=>{
    g.lineWidth=w; g.strokeStyle=c; g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()
  }
  const label=(s,x,y,alignment='center',size=28)=>{
    g.fillStyle='#1b2330';g.font=size+'px Arial, sans-serif'
    g.textBaseline='middle';g.textAlign=alignment;g.fillText(s,x,y)
  }
  for(let i=0;i<=12;i++) {
    const y=Y(i/10)
    if(i%2===0) {
      label((i/10).toFixed(1),l-24,y,'right')
      if(i>0 && i<12) line(l,y,r,y,'#e9edf3',1.6)
    }
    line(l,y,l+(i%2?7:14),y)
  }
  for(let i=0;i<=16;i++) {
    const x=X(400+i*25)
    if(i%2===0) label(String(400+i*25),x,b+37)
    line(x,b,x,b-(i%2?7:14))
  }
  label('Wavelength (nm)',(l+r)/2,812,'center',35)
  g.save();g.translate(47,(b+t)/2);g.rotate(-Math.PI/2);label('PL intensity (a.u.)',0,0,'center',35);g.restore()
  g.lineWidth=3;g.strokeStyle='#202734';g.strokeRect(l,t,r-l,b-t)
  const axes={x:{min:400,max:800,log:false,label:'Wavelength (nm)'},y:{min:0,max:1.2,log:false,label:'PL intensity (a.u.)'},
    p:[{x:l,y:b},{x:r,y:b},{x:l,y:b},{x:l,y:t}]}
  const curves=['#2463eb','#099f83','#ee743b'].map((color,i)=>{
    const name='Sample '+'ABC'[i]
    g.strokeStyle=color;g.lineWidth=5.6;g.lineJoin='round'
    g.beginPath()
    for(let j=l;j<=r;j++) g.lineTo(j,Y(spectrum(i,400+(j-l)*400/(r-l))))
    g.stroke()
    const y=130+i*49
    line(1115,y,1180,y,color,5.6);label(name,1200,y,'left',28)
    return {name,color,step:20,tolerance:56,visible:true,ref:[]}
  })
  const mask=[{x0:1090,y0:96,x1:1370,y1:264}]
  const image=g.getImageData(0,0,width,height)
  for(const curve of curves) curve.points=trace(image,axes,curve,mask)
  return {version:1, name:'PL_spectra.png',axes,curves,mask,demo:true}
}

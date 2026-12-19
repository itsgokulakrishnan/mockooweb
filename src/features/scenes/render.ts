import {bounds,clamp,inverse,valid,type Zone,type Point} from './model'

function context(canvas:HTMLCanvasElement,width:number,height:number){
 canvas.width=width;canvas.height=height
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 if(!ctx)throw Error('Canvas unavailable. Try a smaller resolution.')
 ctx.imageSmoothingQuality='high'
 return ctx
}
function surface(w:number,h:number,art:ImageBitmap,z:Zone){
 const ctx=context(document.createElement('canvas'),w,h)
 const edge=Math.min(w,h),border=z.frame==='None'?0:edge*z.border/100
 const pad=border+edge*z.mat/100
 ctx.fillStyle='#faf8f2';ctx.fillRect(0,0,w,h)
 if(border){
 const colors={Oak:['#835029','#cc9963','#a97140'],White:['#bcbab5','#fff','#eae7df'],Black:['#121216','#454448','#212125'],None:[]}[z.frame]
 const gradient=ctx.createLinearGradient(0,0,w,h)
 colors.forEach((c,i)=>gradient.addColorStop(i/2,c))
 ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
 ctx.fillStyle='#f9f7f2';ctx.fillRect(border,border,w-2*border,h-2*border)
 }
 const aw=w-2*pad,ah=h-2*pad
 const factor=(z.fit==='Cover'?Math.max:Math.min)(aw/art.width,ah/art.height)
 const dw=z.fit==='Stretch'?aw:art.width*factor,dh=z.fit==='Stretch'?ah:art.height*factor
 ctx.save();ctx.beginPath();ctx.rect(pad,pad,aw,ah);ctx.clip()
 ctx.drawImage(art,(w-dw)/2,(h-dh)/2,dw,dh)
 ctx.restore()
 if(border){
 ctx.shadowColor='#0007';ctx.shadowBlur=border*.6;ctx.shadowOffsetY=border*.16
 ctx.strokeStyle='#0005';ctx.lineWidth=Math.max(1,border*.07)
 ctx.strokeRect(border,border,w-2*border,h-2*border)
 }
 const pixels=ctx.getImageData(0,0,w,h).data
 ctx.canvas.width=0
 return pixels
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
function place(ctx:CanvasRenderingContext2D,z:Zone,art:ImageBitmap){
 if(!valid(z.corners))throw Error('Adjust the corners to form a convex print.')
 const p=z.corners.map(({x,y})=>({x:x*ctx.canvas.width,y:y*ctx.canvas.height}))
 const [a,b,c,d]=p
 const w=Math.max(2,Math.ceil(Math.max(distance(a,b),distance(c,d))))
 const h=Math.max(2,Math.ceil(Math.max(distance(b,c),distance(d,a))))
 const unit=Math.min(w,h)/100
 const path=new Path2D()
 p.forEach(({x,y},i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath()
 if(z.shadow){
 ctx.save()
 ctx.shadowBlur=z.blur*unit;ctx.shadowColor='rgba(0,0,0,'+z.shadow/100+')'
 ctx.shadowOffsetX=z.offset*unit*.55;ctx.shadowOffsetY=z.offset*unit
 // Clip out the interior so room light is still available for compositing.
 const outside=new Path2D(path);outside.rect(0,0,ctx.canvas.width,ctx.canvas.height)
 ctx.clip(outside,'evenodd');ctx.fill(path);ctx.restore()
 }
 // Diagonal quads can have side lengths much larger than their bounding box.
 // Limit intermediate allocations independently of the exported room size.
 const sampleScale=Math.min(1,16384/Math.max(w,h),Math.sqrt(60000000/(w*h)))
 const tw=Math.max(2,Math.floor(w*sampleScale)),th=Math.max(2,Math.floor(h*sampleScale))
 const source=surface(tw,th,art,z),m=inverse(p)
 const box=bounds(p),left=Math.floor(box.x),top=Math.floor(box.y)
 const width=Math.ceil(box.x+box.w)-left,height=Math.ceil(box.y+box.h)-top
 const frame=ctx.getImageData(left,top,width,height),out=frame.data
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const X=x+left+.5,Y=y+top+.5,k=m[6]*X+m[7]*Y+m[8]
 const u=(m[0]*X+m[1]*Y+m[2])/k,v=(m[3]*X+m[4]*Y+m[5])/k
 if(u<0||u>1||v<0||v>1)continue
 const sx=clamp(u*tw-.5,0,tw-1),sy=clamp(v*th-.5,0,th-1)
 const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy
 const i=4*(iy*tw+ix),j=ix<tw-1?4:0,l=iy<th-1?4*tw:0
 const target=4*(y*width+x)
 const luminance=(out[target]*.2126+out[target+1]*.7152+out[target+2]*.0722)/255
 const gain=z.light/100*(1+z.ambient/100*(luminance-.72))
 for(let channel=0;channel<3;channel++){
 const n=i+channel
 out[target+channel]=gain*((1-fy)*((1-fx)*source[n]+fx*source[n+j])+fy*((1-fx)*source[n+l]+fx*source[n+j+l]))
 }
 out[target+3]=255
 }
 ctx.putImageData(frame,left,top)
}

export function render(canvas:HTMLCanvasElement,room:ImageBitmap,zones:Zone[],art:Map<string,ImageBitmap>,scale:number){
 const w=Math.max(1,Math.round(room.width*scale)),h=Math.max(1,Math.round(room.height*scale))
 if(w*h>60000000||Math.max(w,h)>16384)throw Error('Choose a smaller export. Maximum 60 MP and 16,384 px per side.')
 const ctx=context(canvas,w,h)
 ctx.drawImage(room,0,0,w,h)
 for(const z of zones){
 const image=art.get(z.artworkId)
 if(image)place(ctx,z,image)
 }
}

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
 const direction=(z.angle??60)*Math.PI/180
 const center=w*.5,mid=h*.5
 const gradient=ctx.createLinearGradient(center-w*Math.cos(direction),mid-h*Math.sin(direction),center+w*Math.cos(direction),mid+h*Math.sin(direction))
 colors.forEach((c,i)=>gradient.addColorStop(i/2,c))
 ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
 // Four mitred rails, shaded according to their normals.
 for(let i=0;i<4;i++){
 const W=i%2?h:w,H=i%2?w:h
 ctx.save()
 ctx.translate([0,w,w,0][i],[0,0,h,h][i]);ctx.rotate(i*Math.PI/2)
 ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W-border,border);ctx.lineTo(border,border);ctx.closePath();ctx.clip()
 const lit=Math.sin(direction-i*Math.PI/2)
 ctx.fillStyle=lit>0?'white':'black';ctx.globalAlpha=Math.abs(lit)*.14;ctx.fillRect(0,0,W,H)
 ctx.globalAlpha=.32;ctx.fillRect(0,0,W,Math.max(.6,border*.09))
 if(z.frame==='Oak'){
 for(let j=1;j<border;j+=1.25){
 ctx.globalAlpha=.035+.045*Math.abs(Math.sin(j*15.24));ctx.fillStyle=Math.sin(j*2.64)>0?'#50250a':'#ffeac4'
 ctx.fillRect(0,j,W,.85)
 }
 }
 ctx.restore()
 }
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
 if(z.glass){
 // Reflect a broad window and mullion on the glazing, staying inside the rails.
 const dx=Math.cos((z.angle??60)*Math.PI/180)>0?1:-1
 const shine=ctx.createLinearGradient(dx>0?0:w,0,dx>0?w:0,h*.42)
 for(const [stop,alpha] of [[0,.35],[.18,.19],[.19,.02],[.21,.02],[.22,.38],[.4,.13],[.406,.01],[.74,0],[1,.08]])
 shine.addColorStop(stop,'rgba(255,255,255,'+alpha*z.glass/50+')')
 ctx.save();ctx.globalCompositeOperation='screen';ctx.fillStyle=shine
 ctx.fillRect(border,border,w-border*2,h-border*2);ctx.restore()
 }
 const pixels=ctx.getImageData(0,0,w,h).data
 ctx.canvas.width=0
 return pixels
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
function place(ctx:CanvasRenderingContext2D,z:Zone,art:ImageBitmap,room:ImageBitmap,mask?:HTMLImageElement){
 if(!valid(z.corners))throw Error('Adjust the corners to form a convex print.')
 const p=z.corners.map(({x,y})=>({x:x*ctx.canvas.width,y:y*ctx.canvas.height}))
 const [a,b,c,d]=p
 const w=Math.max(2,Math.ceil(Math.max(distance(a,b),distance(c,d))))
 const h=Math.max(2,Math.ceil(Math.max(distance(b,c),distance(d,a))))
 const unit=Math.min(w,h)/100
 const path=new Path2D()
 p.forEach(({x,y},i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath()
 const angle=(z.angle??61)*Math.PI/180
 const dx=Math.cos(angle),dy=Math.sin(angle)
 const thickness=(z.thickness??0)*unit
 const cast=z.offset*unit*(1+thickness/unit*.1)
 const depthX=thickness*clamp((.5-(a.x+c.x)/2/ctx.canvas.width)*1.8+dx*.35,-1,1)
 const depthY=thickness*clamp((.6-(a.y+c.y)/2/ctx.canvas.height)*1.4+.18,-1,1)
 if(z.shadow){
 ctx.save()
 const outside=new Path2D(path);outside.rect(0,0,ctx.canvas.width,ctx.canvas.height)
 ctx.clip(outside,'evenodd')
 for(const contact of [false,true]){
 ctx.shadowBlur=contact?Math.max(.6,unit*.68):z.blur*unit+thickness*.35
 ctx.shadowColor='rgba(20,13,8,'+z.shadow/100*(contact ? .78 : .87)+')'
 ctx.shadowOffsetX=depthX+dx*(contact?unit*.32:cast)
 ctx.shadowOffsetY=depthY+dy*(contact?unit*.32:cast)
 ctx.fill(path)
 }
 ctx.restore()
 }
 if(thickness){
 for(let i=0;i<4;i++){
 const u=p[i],v=p[(i+1)%4]
 const nx=v.y-u.y,ny=u.x-v.x
 if(nx*depthX+ny*depthY<=0)continue
 const light=(1-(nx*dx+ny*dy)/Math.hypot(nx,ny))*.5
 ctx.beginPath();ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);ctx.lineTo(v.x+depthX,v.y+depthY);ctx.lineTo(u.x+depthX,u.y+depthY);ctx.closePath()
 ctx.fillStyle={Black:'#211f20',Oak:'#97613d',White:'#dfdcd6',None:'#ddd6c7'}[z.frame];ctx.fill()
 ctx.fillStyle='rgba(0,0,0,'+(.48-light*.42)+')';ctx.fill()
 }
 }
 // Diagonal quads can have side lengths much larger than their bounding box.
 // Limit intermediate allocations independently of the exported room size.
 const sampleScale=Math.min(1.5,16384/Math.max(w,h),Math.sqrt(24000000/(w*h)))
 const tw=Math.max(2,Math.floor(w*sampleScale)),th=Math.max(2,Math.floor(h*sampleScale))
 const source=surface(tw,th,art,z),m=inverse(p)
 const box=bounds(p),left=Math.floor(box.x),top=Math.floor(box.y)
 const width=Math.ceil(box.x+box.w)-left,height=Math.ceil(box.y+box.h)-top
 const warmth=(z.warmth??0)/100
 // Tile the destination. Four subpixel samples resolve diagonal edges and
 // minified artwork without allocating a supersampled full-room bitmap.
 for(let row=0;row<height;row+=256){
 const rows=Math.min(256,height-row)
 const frame=ctx.getImageData(left,top+row,width,rows),out=frame.data
 for(let y=0;y<rows;y++)for(let x=0;x<width;x++){
 const target=4*(y*width+x)
 const luminance=(out[target]*.2126+out[target+1]*.7152+out[target+2]*.0722)/255
 const gain=z.light/100*(1+z.ambient/100*(luminance-.72))
 let red=0,green=0,blue=0,n=0
 for(let sample=0;sample<4;sample++){
 const X=x+left+.25+(sample%2)*.5,Y=y+row+top+.25+(sample>>1)*.5
 const k=m[6]*X+m[7]*Y+m[8]
 const u=(m[0]*X+m[1]*Y+m[2])/k,v=(m[3]*X+m[4]*Y+m[5])/k
 if(u<0||u>1||v<0||v>1)continue
 const sx=clamp(u*tw-.5,0,tw-1),sy=clamp(v*th-.5,0,th-1)
 const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy
 const i=4*(iy*tw+ix),j=ix<tw-1?4:0,l=iy<th-1?4*tw:0
 const A=(1-fy)*(1-fx),B=fx*(1-fy),C=(1-fx)*fy,D=fx*fy
 red+=source[i]*A+source[i+j]*B+source[i+l]*C+source[i+j+l]*D
 green+=source[i+1]*A+source[i+j+1]*B+source[i+l+1]*C+source[i+j+l+1]*D
 blue+=source[i+2]*A+source[i+j+2]*B+source[i+l+2]*C+source[i+j+l+2]*D
 n++
 }
 if(!n)continue
 const rest=1-n*.25
 out[target]=out[target]*rest+red*.25*gain*(1+warmth*.22)
 out[target+1]=out[target+1]*rest+green*.25*gain
 out[target+2]=out[target+2]*rest+blue*.25*gain*(1-warmth*.32)
 out[target+3]=out[target+3]*rest+255*n*.25
 }
 ctx.putImageData(frame,left,top+row)
 }
 if(mask&&z.occlusion){
 const margin=Math.ceil(Math.abs(cast)+thickness*2+unit*(z.blur*3+4))
 const x=Math.max(0,left-margin),y=Math.max(0,top-margin)
 const W=Math.min(ctx.canvas.width,left+width+margin)-x,H=Math.min(ctx.canvas.height,top+height+margin)-y
 const tile=context(document.createElement('canvas'),W,Math.min(H,256))
 for(let offset=0;offset<H;offset+=256){
 tile.clearRect(0,0,W,256)
 tile.drawImage(room,-x,-y-offset,ctx.canvas.width,ctx.canvas.height)
 tile.globalCompositeOperation='destination-in'
 tile.drawImage(mask,-x,-y-offset,ctx.canvas.width,ctx.canvas.height)
 tile.globalCompositeOperation='source-over'
 const chunk=Math.min(H-offset,256)
 ctx.drawImage(tile.canvas,0,0,W,chunk,x,y+offset,W,chunk)
 }
 tile.canvas.width=0
 }
}

export function render(canvas:HTMLCanvasElement,room:ImageBitmap,zones:Zone[],art:Map<string,ImageBitmap>,scale:number,mask?:HTMLImageElement){
 const w=Math.max(1,Math.round(room.width*scale)),h=Math.max(1,Math.round(room.height*scale))
 if(w*h>60000000||Math.max(w,h)>16384)throw Error('Choose a smaller export. Maximum 60 MP and 16,384 px per side.')
 const ctx=context(canvas,w,h)
 ctx.drawImage(room,0,0,w,h)
 for(const z of zones){
 const image=art.get(z.artworkId)
 if(image)place(ctx,z,image,room,mask)
 }
}

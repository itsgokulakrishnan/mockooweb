import {refine} from './matte'
import {bounds,clamp,rectangle,valid,type Point,type Zone} from './model'
export type Detected={label:string;score:number;l:number;t:number;r:number;b:number}
type Geometry={objects:Detected[];depth:Float32Array;w:number;h:number}
export type Analysis={
 version:1;depth:boolean;objects:Detected[];light:{angle:number;intensity:number;warmth:number;contrast:number}
 illumination?:number[];wall:number[];mask:string;opening?:Point[];slope:number;convergence:number;vertical:number
}
export type Option={name:string;corners:Point[];inset?:boolean}
const grid=40
const median=(values:number[],fraction=.5)=>values.sort((a,b)=>a-b)[Math.floor(values.length*fraction)]??0
const inside=(box:Detected,x:number,y:number)=>x>=box.l&&x<=box.r&&y>=box.t&&y<=box.b

async function vision(room:ImageBitmap){
 const copy=await createImageBitmap(room)
 const worker=new Worker(new URL('./vision.worker.ts',import.meta.url),{type:'module'})
 try{
 return await new Promise<Geometry>((resolve,reject)=>{
 const timeout=setTimeout(()=>reject(Error('Room models timed out')),45000)
 worker.onmessage=({data})=>{clearTimeout(timeout);if(data.error)reject(Error(data.error));else resolve(data)}
 worker.onerror=e=>{clearTimeout(timeout);reject(Error(e.message||'Room models could not start'))}
 worker.postMessage(copy,[copy])
 })
 }finally{worker.terminate();copy.close()}
}

// Find long structural edges by voting in slope / intercept space. Coordinates
// are normalized, with intercepts measured at the middle of the photograph.
type Line={m:number;b:number;score:number}
function lines(gray:Float32Array,w:number,h:number,transpose:boolean){
 const W=transpose?h:w,H=transpose?w:h
 const votes=new Float32Array(61*H),at=(x:number,y:number)=>transpose?x*w+y:y*w+x
 for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
 const dy=Math.abs(gray[at(x,y+1)]-gray[at(x,y-1)])
 if(dy<15||dy<Math.abs(gray[at(x+1,y)]-gray[at(x-1,y)])*1.2)continue
 for(let k=0;k<=60;k++){
 const b=Math.round(y-(k-30)*.01*H*(x/W-.5))
 if(b>0&&b<H-1)votes[k*H+b]+=Math.min(1,dy/50)
 }
 }
 const peaks:Line[]=[]
 for(let i=0;i<votes.length;i++){
 if(votes[i]<W*.12)continue
 peaks.push({m:(Math.floor(i/H)-30)*.01,b:(i%H+.5)/H,score:votes[i]/W})
 }
 const result:Line[]=[]
 for(const p of peaks.sort((a,b)=>b.score-a.score)){
 if(result.every(l=>Math.abs(l.b-p.b)>.016))result.push(p)
 if(result.length===12)break
 }
 return result
}
function intersection(h:Line,v:Line){
 const x=(v.b+v.m*(h.b-.5-.5*h.m))/(1-h.m*v.m)
 return {x,y:h.b+h.m*(x-.5)}
}
function findOpening(horizontal:Line[],vertical:Line[],gray:Float32Array,w:number,h:number){
 let best:Point[]|undefined,high=0
 const get=(x:number,y:number)=>gray[Math.floor(y*h)*w+Math.floor(x*w)]
 for(const t of horizontal)for(const b of horizontal)for(const l of vertical)for(const r of vertical){
 if(b.b-t.b<.15||r.b-l.b<.14||b.b>.88||Math.abs(t.m-b.m)>.16||Math.abs(l.m-r.m)>.13)continue
 const p=[intersection(t,l),intersection(t,r),intersection(b,r),intersection(b,l)]
 if(!valid(p)||p.some(a=>a.x<.025||a.y<.025||a.x>.975||a.y>.975))continue
 const B=bounds(p)
 const samples:number[]=[]
 for(let i=1;i<8;i++)for(let j=1;j<8;j++)samples.push(get(B.x+B.w*i/8,B.y+B.h*j/8))
 const mean=median(samples)
 if(median(samples.map(a=>Math.abs(a-mean)),.85)>13)continue
 // The blank interior should be bounded by actual rails, not unrelated lines.
 let confidence=1
 for(let i=0;i<4;i++){
 const a=p[i],d=p[(i+1)%4]
 let hits=0
 for(let j=1;j<20;j++){
 const x=a.x+(d.x-a.x)*j/20,y=a.y+(d.y-a.y)*j/20
 const dx=Math.sign(d.y-a.y)*.012,dy=-Math.sign(d.x-a.x)*.012
 const outside=get(x+dx,y+dy),interior=get(x-dx,y-dy)
 if(Math.abs(interior-mean)<20&&Math.abs(interior-outside)>18)hits++
 }
 confidence=Math.min(confidence,hits/19)
 }
 const score=confidence*Math.sqrt(B.w*B.h)
 if(confidence>.68&&score>high){high=score;best=p}
 }
 return best
}
export function measure(pixels:Uint8ClampedArray,w:number,h:number,geometry?:Geometry){
 const n=w*h,gray=new Float32Array(n),depth=new Float32Array(n),edges=new Float32Array(n)
 const objects=geometry?.objects??[]
 for(let i=0;i<n;i++){
 gray[i]=.2126*pixels[i*4]+.7152*pixels[i*4+1]+.0722*pixels[i*4+2]
 if(geometry)depth[i]=geometry.depth[Math.floor(Math.floor(i/w)*geometry.h/h)*geometry.w+Math.floor(i%w*geometry.w/w)]
 }
 const values=Array.from(depth),low=median(values,.015),range=Math.max(.001,median(values,.985)-low)
 for(let i=0;i<n;i++){
 depth[i]=clamp((depth[i]-low)/range)
 edges[i]=Math.abs(gray[i]-gray[i%w?i-1:i])+Math.abs(gray[i]-gray[i>=w?i-w:i])
 }
 const horizontal=lines(gray,w,h,false),verticals=lines(gray,w,h,true)
 const opening=findOpening(horizontal,verticals,gray,w,h)
 // Seek a family of lines sharing a vanishing point. A lone furniture
 // edge is insufficient evidence of convergence.
 function family(edges:Line[]){
 let slope=edges[0]?.m??0,convergence=0,best=-1
 for(const a of edges)for(const b of edges){
 if(a!==b&&Math.abs(a.b-b.b)<.18)continue
 const c=a===b?0:(a.m-b.m)/(a.b-b.b)
 if(Math.abs(c)>.45)continue
 const s=a.m-c*(a.b-.5)
 let support=0,n=0
 for(const edge of edges){
 const error=Math.abs(edge.m-s-c*(edge.b-.5))
 if(error>.026)continue
 support+=edge.score**2*(1-(error/.026)**2);n++
 }
 if(c!==0&&n<3)continue
 const score=support/(1+Math.abs(c)*1.8+Math.abs(s)*.7)
 if(score>best){best=score;slope=s;convergence=c}
 }
 return {slope,convergence}
 }
 const {slope,convergence}=family(horizontal),vertical=family(verticals).slope
 // Fit a robust inverse-depth plane from low-texture samples across the upper wall.
 const bins=Array.from({length:12},()=>[] as number[])
 for(let y=0;y<h*.67;y++)for(let x=0;x<w;x++){
 const i=y*w+x
 if(edges[i]<14&&!objects.some(o=>inside(o,x/w,y/h)))bins[Math.floor(x/w*12)].push(depth[i])
 }
 const cols=bins.map((bin,i)=>({x:(i+.5)/12,d:median(bin,.35),count:bin.length})).filter(v=>v.count>10)
 const slopes=cols.flatMap(a=>cols.filter(b=>b.x-a.x>.24).map(b=>(b.d-a.d)/(b.x-a.x)))
 const dx=clamp(median(slopes),-.85,.85),base=median(cols.map(col=>col.d-dx*(col.x-.5)))
 const mask=new Uint8ClampedArray(n),wall=Array(grid*grid).fill(0),counts=wall.slice(),flux=wall.slice(),weights=wall.slice()
 let r=0,b=0,count=0,brightness=0,sx=0,sy=0,xx=0,yy=0
 const lights:number[]=[]
 for(let i=0;i<n;i++){
 const x=(i%w+.5)/w,y=(Math.floor(i/w)+.5)/h
 const obj=objects.find(o=>inside(o,x,y))
 const diff=depth[i]-base-dx*(x-.5)
 const foreground=geometry?clamp((diff-(obj?.label==='Plant' ? .025 : obj ? .06 : .115))/.08):0
 const cost=clamp(edges[i]/24)
 mask[i]=255*foreground
 const idx=Math.floor(y*grid)*grid+Math.floor(x*grid)
 wall[idx]+=(1-foreground)*(1-cost)*(obj ? .05 : 1)*(gray[i]<16||gray[i]>251 ? .38 : 1)
 counts[idx]++
 if(!obj&&foreground<.2&&cost<.45){flux[idx]+=gray[i];weights[idx]++}
 if(y>.78||foreground>.35||obj||cost>.8)continue
 const lum=gray[i]/255
 lights.push(lum);brightness+=lum;r+=pixels[i*4];b+=pixels[i*4+2];count++
 sx+=x;sy+=y;xx+=lum*x;yy+=lum*y
 }
 const intensity=count?brightness/count:.7
 const gx=(xx-intensity*sx)/Math.max(1,count),gy=(yy-intensity*sy)/Math.max(1,count)
 const angle=Math.round(Math.atan2(Math.max(.003,-gy+.005),-gx)*180/Math.PI)
 const contrast=clamp(median(lights,.91)-median(lights,.09))
 const warmth=clamp((r-b)/Math.max(1,r+b),-.22,.22)
 const illumination=flux.map((v,i)=>weights[i]?Math.round(v/weights[i]):-1)
 return {mask,properties:{illumination,version:1 as const,objects,opening,depth:!!geometry,light:{angle,intensity,contrast,warmth},
 slope,vertical,convergence,wall:wall.map((v,i)=>Math.round(v*100/Math.max(1,counts[i])))}}
}
export async function analyse(room:ImageBitmap):Promise<Analysis>{
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,384/Math.max(room.width,room.height))
 const w=canvas.width=Math.max(1,Math.round(room.width*scale)),h=canvas.height=Math.max(1,Math.round(room.height*scale))
 const ctx=canvas.getContext('2d')!
 ctx.drawImage(room,0,0,w,h)
 const frame=ctx.getImageData(0,0,w,h)
 let geometry:Geometry|undefined
 try{geometry=await vision(room)}catch(error){console.warn('Using edge and light analysis only',error)}
 const {mask,properties}=measure(frame.data,w,h,geometry)
 for(let i=0;i<mask.length;i++){
 frame.data[4*i]=frame.data[4*i+1]=frame.data[4*i+2]=255;frame.data[4*i+3]=mask[i]
 }
 ctx.putImageData(frame,0,0)
 return {...properties,mask:geometry?refine(room,canvas):''}
}

export function recommend(a:Analysis,aspect:number,ratio:number,zones:Zone[]=[]){
 const options:Option[]=[],candidates:(Option&{score:number})[]=[]
 function free(corners:Point[]){
 const b=bounds(corners)
 return valid(corners)&&zones.every(z=>{
 const other=bounds(z.corners)
 return b.x+b.w<other.x||other.x+other.w<b.x||b.y+b.h<other.y||other.y+other.h<b.y
 })
 }
 const opening=a.opening&&rectangle(a.opening)
 if(opening&&free(opening))options.push({name:'Existing frame',corners:opening,inset:true})
 const furniture=a.objects.filter(o=>['Sofa','Bed','Table','Chair'].includes(o.label)).sort((a,b)=>(b.r-b.l)-(a.r-a.l))[0]
 const anchor=furniture?(furniture.l+furniture.r)/2:.5
 const ceiling=furniture?furniture.t:.86
 const corrected=ratio/aspect
 for(const span of [.64,.55,.46,.38,.31,.24,.17]){
 const w=span*Math.min(1,corrected),h=span/Math.max(1,corrected)
 for(let j=0;j<grid*.78;j++)for(let i=0;i<grid;i++){
 const cx=(i+.5)/grid,cy=(j+.5)/grid
 if(cx-w/2<.02||cx+w/2>.98||cy-h/2<.03||cy+h/2>.92)continue
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>{
 const x=sx*w/2,y=sy*h/2
 return {x:cx+x,y:cy+y}
 })
 if(!free(corners))continue
 // Evaluate the entire projected footprint plus space for cast shadows.
 const footprint=bounds(corners)
 const gap=Math.min(.018,span*.055)
 const left=Math.floor((footprint.x-gap)*grid),right=Math.ceil((footprint.x+footprint.w+gap)*grid)
 const top=Math.floor((footprint.y-gap)*grid),bottom=Math.ceil((footprint.y+footprint.h+gap)*grid)
 if(left<0||top<0||right>grid||bottom>grid)continue
 let total=0,count=0,blocked=0,clutter=0
 for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
 const v=a.wall[y*grid+x]/100
 total+=v;count++;if(v<.28)blocked++;if(v<.7)clutter++
 }
 if(total/count<.46||blocked/count>.17)continue
 const score=total/count-2.4*blocked/count-.96*clutter/count+.82*span-.38*Math.abs(cx-anchor)-.56*Math.abs(cy-ceiling*.48)-Math.max(0,cy+h/2-ceiling)*2
 candidates.push({name:'',corners,score})
 }
 }
 for(const item of candidates.sort((a,b)=>b.score-a.score)){
 const p=bounds(item.corners)
 if(options.some(o=>{
 const b=bounds(o.corners)
 return Math.hypot(b.x+b.w/2-p.x-p.w/2,b.y+b.h/2-p.y-p.h/2)<.15&&Math.abs(b.w-p.w)+Math.abs(b.h-p.h)<.24
 }))continue
 options.push({name:options.length?'Option '+(options.length+1):'Best fit',corners:item.corners})
 if(options.length===3)break
 }
 return options
}
export function automatic(a:Analysis,option:Option):Partial<Zone>{
 const {intensity,contrast,angle,warmth}=a.light
 const box=bounds(option.corners)
 // Interpolate a low-frequency irradiance field from unobstructed wall
 // samples. Never project high-frequency wallpaper onto the printed surface.
 const field:number[]=[]
 if(a.illumination){
 for(let j=0;j<5;j++)for(let i=0;i<5;i++){
 const cx=(box.x+box.w*i/4)*grid,cy=(box.y+box.h*j/4)*grid
 let weight=0,sum=0
 for(let y=Math.max(0,Math.floor(cy)-4);y<Math.min(grid,cy+5);y++)
 for(let x=Math.max(0,Math.floor(cx)-4);x<Math.min(grid,cx+5);x++){
 const l=a.illumination[y*grid+x]
 if(l<0)continue
 const k=Math.exp(-((x+.5-cx)**2+(y+.5-cy)**2)/6)*a.wall[y*grid+x]/100
 weight+=k;sum+=k*l
 }
 field.push(weight?sum/weight/255:intensity)
 }
 }
 const reference=median(field.slice())||intensity
 const size=Math.min(bounds(option.corners).w,bounds(option.corners).h)
 const inset=option.inset
 return {field:field.map(v=>clamp(v-reference,-.35,.35)),perspective:false,corners:rectangle(option.corners),fit:'Contain',frame:inset?'None':'Black',border:inset?0:2.5,mat:inset?0:4,
 shadow:inset?0:Math.round(12+contrast*36+intensity*12),blur:Math.round(1+4*(1-contrast)+.25/size),
 offset:inset?0:Math.round(clamp(.7+contrast*4+.17/size,1,10)),angle,
 light:Math.round(90+12*reference),ambient:Math.round(20+contrast*28),warmth:Math.round(warmth*100),
 thickness:inset?0:2,occlusion:a.depth,glass:inset?8:12,auto:true}
}

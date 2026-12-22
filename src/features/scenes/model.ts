export type Point={x:number;y:number}
export type Zone={
 perspective?:boolean
 field?:number[];auto?:boolean;angle?:number;glass?:number;occlusion?:boolean;warmth?:number;thickness?:number
 id:string
 corners:Point[]
 artworkId:string
 fit:'Cover'|'Contain'
 aperture?:number;zoom?:number;panX?:number;panY?:number
 frame:'None'|'Oak'|'Walnut'|'Black'|'White'
 border:number
 mat:number
 shadow:number
 blur:number
 offset:number
 light:number
 ambient:number
}
export type Scene={
 analysis?:import('./analysis').Analysis
 id:string;name:string;file:string;thumbnail:string;width:number;height:number
 zones:Zone[];createdAt:string;updatedAt:string
}
export const clamp=(v:number,min=0,max=1)=>Math.max(min,Math.min(max,v))
export function newZone(width:number,height:number,index=0):Zone{
 const w=Math.min(.32,.54*height/width*.75),h=w*width/height/.75
 const x=clamp((1-w)/2+index*.04,0,1-w),y=clamp(.44-h/2+index*.04,0,1-h)
 return {id:crypto.randomUUID(),artworkId:'',fit:'Contain',frame:'Black',border:3,mat:4,
 shadow:32,blur:4,offset:2,light:100,ambient:12,thickness:2,glass:12,
 corners:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]}
}
export function valid(points:Point[]){
 return points.length===4&&points.every(({x,y},i)=>{
 const b=points[(i+1)%4],c=points[(i+2)%4]
 return x>=0&&y>=0&&x<=1&&y<=1&&(b.x-x)*(c.y-y)-(b.y-y)*(c.x-x)>.00003
 })
}
export function bounds(p:Point[]){
 const xs=p.map(a=>a.x),ys=p.map(a=>a.y)
 const x=Math.min(...xs),y=Math.min(...ys)
 return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y}
}
export function translate(p:Point[],dx:number,dy:number){
 const {x,y,w,h}=bounds(p)
 return p.map(a=>({x:clamp(a.x+clamp(dx,-x,1-x-w)),y:clamp(a.y+clamp(dy,-y,1-y-h))}))
}
export function resize(p:Point[],width:number,height:number){
 const {x,y,w,h}=bounds(p)
 const left=clamp(x+(w-width)/2,0,1-width),top=clamp(y+(h-height)/2,0,1-height)
 return p.map(a=>({x:clamp(left+(a.x-x)*width/w),y:clamp(top+(a.y-y)*height/h)}))
}

// Adjugate of the matrix mapping the unit square onto a convex quadrilateral.
// Divide by the third coordinate to recover texture coordinates at each output pixel.
export function inverse([p,q,r,s]:Point[]){
 const dx=p.x-q.x+r.x-s.x,dy=p.y-q.y+r.y-s.y
 const det=(q.x-r.x)*(s.y-r.y)-(s.x-r.x)*(q.y-r.y)
 const g=(dx*(s.y-r.y)-dy*(s.x-r.x))/det
 const h=((q.x-r.x)*dy-(q.y-r.y)*dx)/det
 const a=q.x*(1+g)-p.x,b=s.x*(1+h)-p.x,c=p.x
 const d=q.y*(1+g)-p.y,e=s.y*(1+h)-p.y,f=p.y
 return [e-f*h,c*h-b,b*f-c*e,f*g-d,a-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
}

// All insets are percentages of the shorter outside dimension. Solve for the
// outside ratio with the shorter side normalized to one, before projection.
export function frameRatio(z:Zone,original:number){
 const r=z.fit==='Cover'&&z.aperture?z.aperture:original
 const inset=2*(z.mat+(z.frame==='None'?0:z.border))/100
 return r>=1?inset+(1-inset)*r:1/(inset+(1-inset)/r)
}
export function planeRatio(p:Point[],aspect:number){
 const len=(i:number,j:number)=>Math.hypot((p[i].x-p[j].x)*aspect,p[i].y-p[j].y)
 return (len(0,1)+len(2,3))/(len(0,3)+len(1,2))
}
export function reframe(p:Point[],from:number,to:number,shrink=false){
 const b=bounds(p),k=to/from
 const sy=Math.min(shrink?Math.min(1,1/k):1/Math.sqrt(k),1/b.h,1/(b.w*k))
 return resize(p,b.w*k*sy,b.h*sy)
}
export function proportional(p:Point[],factor:number){
 const b=bounds(p)
 const f=clamp(factor,Math.sqrt(.000031/Math.max(b.w*b.h,.000031)),Math.min(1/b.w,1/b.h))
 return resize(p,b.w*f,b.h*f)
}
export function pull(p:Point[],index:number,dx:number,dy:number,aspect:number,perspective:boolean){
 if(perspective)return p.map((v,i)=>i===index?{x:clamp(v.x+dx),y:clamp(v.y+dy)}:v)
 const a=p[(index+2)%4]
 const x=(p[index].x-a.x)*aspect,y=p[index].y-a.y
 const limit=(v:number,o:number)=>v===o?Infinity:((v>o?1:0)-o)/(v-o)
 const max=Math.min(...p.flatMap(v=>[limit(v.x,a.x),limit(v.y,a.y)]))
 const factor=clamp(1+(dx*aspect*x+dy*y)/(x*x+y*y),0,max)
 return p.map(v=>({x:clamp(a.x+factor*(v.x-a.x)),y:clamp(a.y+factor*(v.y-a.y))}))
}
export function crop(z:Zone,width:number,height:number,aw:number,ah:number){
 const factor=Math.max(aw/width,ah/height)*(z.fit==='Cover'?(z.zoom??100)/100:1)
 const w=width*factor,h=height*factor
 return {w,h,x:(aw-w)*(1-(z.panX??0)/100)/2,y:(ah-h)*(1-(z.panY??0)/100)/2}
}


// Legacy corners may contain rotation, shear or projective distortion. Keep
// only their center and available extent when reconstructing a flat print.
export function rectangle(p:Point[],normalizedRatio?:number){
 const b=bounds(p)
 const w=normalizedRatio?Math.min(b.w,b.h*normalizedRatio):b.w
 const h=normalizedRatio?Math.min(b.h,b.w/normalizedRatio):b.h
 const x=b.x+(b.w-w)/2,y=b.y+(b.h-h)/2
 const right=Math.min(1,x+w),bottom=Math.min(1,y+h)
 return [{x,y},{x:right,y},{x:right,y:bottom},{x,y:bottom}]
}

export function placementCorners(zone:Zone,aspect:number,original?:number){
 if(zone.perspective===true)return zone.corners
 return rectangle(zone.corners,original?frameRatio(zone,original)/aspect:undefined)
}

// For straight prints the inverse is translation and diagonal scale only.
// Never infer projective terms from old coordinates or from lighting.
export function samplingMatrix(p:Point[],perspective=false){
 if(perspective)return inverse(p)
 const {x,y,w,h}=bounds(p)
 return [1/w,0,-x/w,0,1/h,-y/h,0,0,1]
}

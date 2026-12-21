export type Point={x:number;y:number}
export type Zone={
 field?:number[];auto?:boolean;angle?:number;glass?:number;occlusion?:boolean;warmth?:number;thickness?:number
 id:string
 corners:Point[]
 artworkId:string
 fit:'Cover'|'Contain'|'Stretch'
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
 shadow:32,blur:4,offset:2,light:100,ambient:12,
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

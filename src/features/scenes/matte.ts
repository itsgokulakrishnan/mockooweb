import {clamp} from './model'

// Separable running box means keep the guided filter linear in image area.
function mean(input:Float32Array,w:number,h:number,r:number){
 const temp=new Float32Array(w*h),out=new Float32Array(w*h)
 function pass(src:Float32Array,dst:Float32Array,rows:number,size:number,stride:number,step:number){
 for(let y=0;y<rows;y++){
 const start=y*step
 let sum=0
 for(let i=-r;i<size;i++){
 if(i+r<size)sum+=src[start+(i+r)*stride]
 if(i<0)continue
 if(i>r)sum-=src[start+(i-r-1)*stride]
 dst[start+i*stride]=sum/(Math.min(size-1,i+r)-Math.max(0,i-r)+1)
 }
 }
 }
 pass(input,temp,h,w,1,w)
 pass(temp,out,w,h,w,1)
 return out
}

// Regress depth alpha against the high-resolution photograph locally. Average
// overlapping estimates to follow small occluders without tracing wall grain.
export function refine(room:ImageBitmap,coarse:HTMLCanvasElement){
 const scale=Math.min(1,1536/Math.max(room.width,room.height))
 const canvas=document.createElement('canvas')
 const w=canvas.width=Math.max(1,Math.round(room.width*scale)),h=canvas.height=Math.max(1,Math.round(room.height*scale))
 const ctx=canvas.getContext('2d',{willReadFrequently:true})!
 ctx.drawImage(coarse,0,0,w,h)
 const pixels=ctx.getImageData(0,0,w,h),alpha=new Float32Array(w*h)
 for(let i=0;i<alpha.length;i++)alpha[i]=pixels.data[4*i+3]/255
 ctx.drawImage(room,0,0,w,h)
 const rgb=ctx.getImageData(0,0,w,h).data
 const luma=alpha.map((_,i)=>(rgb[i*4]+2*rgb[i*4+1]+rgb[i*4+2])/1020)
 const smooth=(x:Float32Array)=>mean(x,w,h,Math.max(2,Math.round(10*scale* Math.max(room.width,room.height)/1536)))
 const L=smooth(luma),A=smooth(alpha),LL=smooth(luma.map(x=>x*x)),LA=smooth(luma.map((x,i)=>x*alpha[i]))
 const slope=LA.map((x,i)=>(x-L[i]*A[i])/(LL[i]-L[i]*L[i]+.001))
 const b=smooth(A.map((x,i)=>x-slope[i]*L[i])),a=smooth(slope)
 for(let i=0;i<alpha.length;i++){
 const t=clamp((a[i]*luma[i]+b[i]-.16)/.68)
 pixels.data[i*4+3]=Math.round(255*t*t*(3-2*t))
 }
 ctx.putImageData(pixels,0,0)
 return canvas.toDataURL('image/png')
}

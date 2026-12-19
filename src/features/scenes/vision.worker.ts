import mjs from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'
import {env,InferenceSession,Tensor} from 'onnxruntime-web/wasm'
import wasm from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import type {Detected} from './analysis'

env.wasm.numThreads=1
env.wasm.wasmPaths={mjs:new URL(mjs,self.location.href).href,wasm:new URL(wasm,self.location.href).href}
env.logLevel='error'
async function infer(model:string,input:Float32Array,w:number,h:number){
 const session=await InferenceSession.create('/room-'+model+'.onnx',{executionProviders:['wasm']})
 try{
 const result=await session.run({[session.inputNames[0]]:new Tensor('float32',input,[1,3,h,w])})
 return result[session.outputNames[0]].data as Float32Array
 }finally{await session.release()}
}
const classes:Record<number,string>={0:'Person',15:'Cat',16:'Dog',39:'Bottle',45:'Bowl',56:'Chair',57:'Sofa',58:'Plant',59:'Bed',60:'Table',62:'TV',63:'Laptop',68:'Microwave',69:'Oven',71:'Sink',72:'Fridge',73:'Book',75:'Vase'}
function detect(data:Float32Array,w:number,h:number){
 const boxes:Detected[]=[]
 let n=0
 for(const step of [8,16,32])for(let y=0;y<416/step;y++)for(let x=0;x<416/step;x++,n+=85){
 if(data[n+4]<.24)continue
 let best=0
 for(let k=1;k<80;k++)if(data[n+5+k]>data[n+5+best])best=k
 const score=data[n+4]*data[n+5+best]
 if(!classes[best]||score<.24)continue
 const cx=(data[n]+x)*step/w,cy=(data[n+1]+y)*step/h
 const bw=Math.exp(data[n+2])*step/w,bh=Math.exp(data[n+3])*step/h
 const l=Math.max(0,cx-bw/2),t=Math.max(0,cy-bh/2),r=Math.min(1,cx+bw/2),b=Math.min(1,cy+bh/2)
 if(r>l&&b>t)boxes.push({label:classes[best],score,l,t,r,b})
 }
 const kept:Detected[]=[]
 for(const a of boxes.sort((a,b)=>b.score-a.score)){
 if(!kept.some(b=>{
 const area=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t))
 return area/((a.r-a.l)*(a.b-a.t)+(b.r-b.l)*(b.b-b.t)-area)>.42
 }))kept.push(a)
 }
 return kept.slice(0,20)
}
function input(bitmap:ImageBitmap,depth:boolean){
 const ratio=bitmap.width/bitmap.height
 const w=depth?Math.max(98,Math.round(28*Math.min(1,ratio))*14):Math.round(416*Math.min(1,ratio))
 const h=depth?Math.max(98,Math.round(28*Math.min(1,1/ratio))*14):Math.round(416*Math.min(1,1/ratio))
 const W=depth?w:416,H=depth?h:416
 const ctx=new OffscreenCanvas(W,H).getContext('2d')!
 ctx.fillStyle='#727272';ctx.fillRect(0,0,W,H)
 ctx.drawImage(bitmap,0,0,w,h)
 const src=ctx.getImageData(0,0,W,H).data
 const plane=W*H,tensor=new Float32Array(3*plane)
 for(let c=0;c<3;c++)for(let i=0;i<plane;i++)
 tensor[i+c*plane]=depth?(src[i*4+c]/255-[.485,.456,.406][c])/[.229,.224,.225][c]:src[i*4+2-c]
 return {tensor,w,h}
}
self.onmessage=async({data:room}:MessageEvent<ImageBitmap>)=>{
 try{
 const obj=input(room,false),dep=input(room,true)
 room.close()
 const objects=detect(await infer('objects',obj.tensor,416,416),obj.w,obj.h)
 const depth=await infer('depth',dep.tensor,dep.w,dep.h)
 self.postMessage({objects,depth,w:dep.w,h:dep.h})
 }catch(e){self.postMessage({error:String(e)})}
}

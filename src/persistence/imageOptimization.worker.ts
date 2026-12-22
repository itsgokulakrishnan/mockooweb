import encodeMozJpeg from '@jsquash/jpeg/encode'
import {optimise as optimisePng} from '@jsquash/oxipng'

type Request=
 |{id:string;image:Blob;format:'PNG';quality:number}
 |{id:string;image:ImageBitmap;format:'JPEG';quality:number}
interface WorkerScope{
 onmessage:((event:MessageEvent<Request>)=>void)|null
 postMessage(message:unknown,transfer?:Transferable[]):void
}
const scope=self as unknown as WorkerScope

scope.onmessage=async({data}:MessageEvent<Request>)=>{
 let bitmap:ImageBitmap|undefined
 try{
  let buffer:ArrayBuffer
  if(data.format==='PNG'){
   buffer=await optimisePng(await data.image.arrayBuffer(),{level:4,optimiseAlpha:false})
  }else{
   bitmap=data.image
   const canvas=new OffscreenCanvas(bitmap.width,bitmap.height)
   const context=canvas.getContext('2d')
   if(!context)throw Error('Could not optimize JPEG without a canvas context.')
   context.drawImage(bitmap,0,0)
   const pixels=context.getImageData(0,0,bitmap.width,bitmap.height)
   buffer=await encodeMozJpeg(pixels,{
    quality:Math.round(data.quality),
    progressive:true,
    optimize_coding:true,
    trellis_opt_zero:true,
    trellis_opt_table:true
   })
  }
  scope.postMessage({id:data.id,buffer},[buffer])
 }catch(error){
  scope.postMessage({id:data.id,error:error instanceof Error?error.message:String(error)})
 }finally{bitmap?.close()}
}

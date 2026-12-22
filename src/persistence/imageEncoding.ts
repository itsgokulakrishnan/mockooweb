import encodeMozJpeg from '@jsquash/jpeg/encode'
import {optimise as optimisePng} from '@jsquash/oxipng'

const mimeTypes={JPEG:'image/jpeg',PNG:'image/png',WebP:'image/webp'} as const
type ImageFormat=keyof typeof mimeTypes

function canvasBlob(canvas:HTMLCanvasElement,mimeType:string,quality:number){
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?.size&&blob.type===mimeType?resolve(blob):reject(Error('Could not encode '+mimeType+' at this resolution.')),mimeType,quality/100))
}

export async function encodeImageCanvas(canvas:HTMLCanvasElement,format:ImageFormat,quality=90,optimize=true){
 const mimeType=mimeTypes[format]
 const original=await canvasBlob(canvas,mimeType,quality)
 if(!optimize||original.size<10*1024*1024)return original
 if(format==='PNG'){
  const optimized=await optimisePng(await original.arrayBuffer(),{level:3,optimiseAlpha:false})
  return optimized.byteLength<original.size?new Blob([optimized],{type:mimeType}):original
 }
 if(format==='JPEG'){
  const context=canvas.getContext('2d')
  if(!context)throw Error('Could not optimize JPEG without a canvas context.')
  const encoded=await encodeMozJpeg(context.getImageData(0,0,canvas.width,canvas.height),{quality:Math.round(quality),progressive:true})
  const optimized=new Blob([encoded],{type:mimeType})
  return optimized.size<original.size?optimized:original
 }
 return original
}

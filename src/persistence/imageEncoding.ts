const mimeTypes={JPEG:'image/jpeg',PNG:'image/png',WebP:'image/webp'} as const
type ImageFormat=keyof typeof mimeTypes
type WorkerResult={id:string;buffer?:ArrayBuffer;error?:string}

let worker:Worker|undefined
let sequence=0
const pending=new Map<string,{resolve:(buffer:ArrayBuffer)=>void;reject:(error:Error)=>void}>()

function failPending(error:Error){
 for(const request of pending.values())request.reject(error)
 pending.clear()
 worker?.terminate()
 worker=undefined
}

function getWorker(){
 if(worker)return worker
 const instance=new Worker(new URL('./imageOptimization.worker.ts',import.meta.url),{type:'module'})
 instance.onmessage=({data}:MessageEvent<WorkerResult>)=>{
  const request=pending.get(data.id)
  if(!request)return
  pending.delete(data.id)
  if(data.error)request.reject(Error(data.error))
  else if(data.buffer)request.resolve(data.buffer)
  else request.reject(Error('Image optimization worker returned no output.'))
 }
 instance.onerror=event=>failPending(Error(event.message||'Image optimization worker failed.'))
 instance.onmessageerror=()=>failPending(Error('Could not read the image optimization worker response.'))
 worker=instance
 return instance
}

function canvasBlob(canvas:HTMLCanvasElement,mimeType:string,quality:number){
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?.size&&blob.type===mimeType?resolve(blob):reject(Error('Could not encode '+mimeType+' at this resolution.')),mimeType,quality/100))
}

function optimizeInWorker(image:Blob|ImageBitmap,format:ImageFormat,quality:number){
 const id=String(++sequence)
 return new Promise<ArrayBuffer>((resolve,reject)=>{
  pending.set(id,{resolve,reject})
  try{
   const instance=getWorker()
   if(format==='JPEG')instance.postMessage({id,image,format,quality},[image as ImageBitmap])
   else instance.postMessage({id,image,format,quality})
  }
  catch(error){pending.delete(id);reject(error instanceof Error?error:Error(String(error)))}
 })
}

export async function encodeImageCanvas(canvas:HTMLCanvasElement,format:ImageFormat,quality=90,optimize=true){
 const mimeType=mimeTypes[format]
 const original=await canvasBlob(canvas,mimeType,quality)
 if(!optimize||original.size<10*1024*1024||format==='WebP')return original
 const input=format==='JPEG'?await createImageBitmap(canvas):original
 const buffer=await optimizeInWorker(input,format,quality)
 return buffer.byteLength<original.size?new Blob([buffer],{type:mimeType}):original
}

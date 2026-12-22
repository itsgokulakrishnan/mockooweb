import {beforeEach,expect,it,vi} from 'vitest'
import {encodeImageCanvas} from '../src/persistence/imageEncoding'

const requests:Array<{format:string;quality:number}>=[]
class TestWorker{
 onmessage:((event:MessageEvent)=>void)|null=null
 onerror:((event:ErrorEvent)=>void)|null=null
 onmessageerror:(()=>void)|null=null
 postMessage(request:{id:string;format:string;quality:number}){
  requests.push({format:request.format,quality:request.quality})
  const buffer=new ArrayBuffer(request.format==='JPEG'?2048:1024)
  queueMicrotask(()=>this.onmessage?.({data:{id:request.id,buffer}} as MessageEvent))
 }
 terminate(){}
}
beforeEach(()=>{requests.length=0;vi.stubGlobal('Worker',TestWorker)})

function largeCanvas(mimeType:string){
 const canvas=document.createElement('canvas')
 canvas.width=10;canvas.height=10
 Object.defineProperty(canvas,'toBlob',{value:(callback:(blob:Blob|null)=>void)=>callback(new Blob([new Uint8Array(10*1024*1024+1)],{type:mimeType}))})
 return canvas
}

it('losslessly optimizes large PNGs in a worker without changing format',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG')
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(1024)
 expect(requests).toEqual([{format:'PNG',quality:90}])
})

it('uses worker-based MozJPEG at the selected quality',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/jpeg'),'JPEG',92)
 expect(output.type).toBe('image/jpeg')
 expect(output.size).toBe(2048)
 expect(requests).toEqual([{format:'JPEG',quality:92}])
})

it('does not silently convert large WebP files to another format',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/webp'),'WebP')
 expect(output.type).toBe('image/webp')
 expect(output.size).toBe(10*1024*1024+1)
 expect(requests).toEqual([])
})

it('skips compression for preview renders',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG',90,false)
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(10*1024*1024+1)
 expect(requests).toEqual([])
})

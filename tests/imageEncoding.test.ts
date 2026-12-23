import {beforeEach,expect,it,vi} from 'vitest'
import {encodeImageCanvas} from '../src/persistence/imageEncoding'

const requests:Array<{format:string;quality:number;image:unknown}>=[]
const bitmap={width:10,height:10,close:vi.fn()}
class TestWorker{
 onmessage:((event:MessageEvent)=>void)|null=null
 onerror:((event:ErrorEvent)=>void)|null=null
 onmessageerror:(()=>void)|null=null
 postMessage(request:{id:string;format:string;quality:number;image:unknown}){
  requests.push({format:request.format,quality:request.quality,image:request.image})
  const buffer=new ArrayBuffer(request.format==='JPEG'?2048:1024)
  queueMicrotask(()=>this.onmessage?.({data:{id:request.id,buffer}} as MessageEvent))
 }
 terminate(){}
}
beforeEach(()=>{requests.length=0;bitmap.close.mockClear();vi.stubGlobal('Worker',TestWorker);vi.stubGlobal('createImageBitmap',vi.fn(async()=>bitmap))})

function largeCanvas(mimeType:string,size=10*1024*1024+1){
 const canvas=document.createElement('canvas')
 canvas.width=10;canvas.height=10
 Object.defineProperty(canvas,'toBlob',{value:(callback:(blob:Blob|null)=>void)=>callback(new Blob([new Uint8Array(size)],{type:mimeType}))})
 return canvas
}

it('losslessly optimizes large PNGs in a worker without changing format',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG')
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(1024)
 expect(requests).toEqual([{format:'PNG',quality:90,image:expect.any(Blob)}])
})

it('encodes large JPEGs from original canvas pixels at the selected quality',async()=>{
 const canvas=largeCanvas('image/jpeg')
 const output=await encodeImageCanvas(canvas,'JPEG',92)
 expect(output.type).toBe('image/jpeg')
 expect(output.size).toBe(2048)
 expect(requests).toEqual([{format:'JPEG',quality:92,image:bitmap}])
 expect(createImageBitmap).toHaveBeenCalledWith(canvas)
})

it('optimizes single-render JPEGs above 1 MB',async()=>{
 const canvas=largeCanvas('image/jpeg',1024*1024+1)
 const output=await encodeImageCanvas(canvas,'JPEG',90)
 expect(output.size).toBe(2048)
 expect(requests.map(({format,quality})=>({format,quality}))).toEqual([{format:'JPEG',quality:90}])
 expect(createImageBitmap).toHaveBeenCalledWith(canvas)
})

it('losslessly optimizes PNGs above 1 MB',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/png',1024*1024+1),'PNG')
 expect(output.type).toBe('image/png')
 expect(requests.map(({format,quality})=>({format,quality}))).toEqual([{format:'PNG',quality:90}])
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

import {beforeEach,expect,it,vi} from 'vitest'
import encodeMozJpeg from '@jsquash/jpeg/encode'
import {optimise as optimisePng} from '@jsquash/oxipng'
import {encodeImageCanvas} from '../src/persistence/imageEncoding'

vi.mock('@jsquash/jpeg/encode',()=>({default:vi.fn()}))
vi.mock('@jsquash/oxipng',()=>({optimise:vi.fn()}))

beforeEach(()=>{
 vi.mocked(encodeMozJpeg).mockReset()
 vi.mocked(optimisePng).mockReset()
})

function largeCanvas(mimeType:string){
 const canvas=document.createElement('canvas')
 canvas.width=10;canvas.height=10
 Object.defineProperty(canvas,'toBlob',{value:(callback:(blob:Blob|null)=>void)=>callback(new Blob([new Uint8Array(10*1024*1024+1)],{type:mimeType}))})
 Object.defineProperty(canvas,'getContext',{value:()=>({getImageData:()=>({data:new Uint8ClampedArray(400),width:10,height:10})})})
 return canvas
}

it('losslessly optimizes large PNGs without changing format',async()=>{
 vi.mocked(optimisePng).mockResolvedValue(new ArrayBuffer(1024))
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG')
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(1024)
 expect(optimisePng).toHaveBeenCalledTimes(1)
 expect(vi.mocked(optimisePng).mock.calls[0][1]).toEqual({level:3,optimiseAlpha:false})
})

it('keeps the original PNG when lossless optimization cannot shrink it',async()=>{
 vi.mocked(optimisePng).mockResolvedValue(new ArrayBuffer(12*1024*1024))
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG')
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(10*1024*1024+1)
})

it('uses MozJPEG at the selected quality for oversized JPEGs',async()=>{
 vi.mocked(encodeMozJpeg).mockResolvedValue(new ArrayBuffer(2048))
 const output=await encodeImageCanvas(largeCanvas('image/jpeg'),'JPEG',92)
 expect(output.type).toBe('image/jpeg')
 expect(output.size).toBe(2048)
 expect(encodeMozJpeg).toHaveBeenCalledWith(expect.objectContaining({width:10,height:10}),{quality:92,progressive:true})
})

it('does not silently convert large WebP files to another format',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/webp'),'WebP')
 expect(output.type).toBe('image/webp')
 expect(output.size).toBe(10*1024*1024+1)
 expect(encodeMozJpeg).not.toHaveBeenCalled()
 expect(optimisePng).not.toHaveBeenCalled()
})

it('skips slow compression for preview renders',async()=>{
 const output=await encodeImageCanvas(largeCanvas('image/png'),'PNG',90,false)
 expect(output.type).toBe('image/png')
 expect(output.size).toBe(10*1024*1024+1)
 expect(optimisePng).not.toHaveBeenCalled()
})

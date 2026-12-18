import {expect,it,vi} from 'vitest'
import {withEditor} from '../src/features/studio/bridge'

function header(){
 const bytes=new DataView(new ArrayBuffer(26))
 bytes.setUint32(0,0x38425053);bytes.setUint16(4,1);bytes.setUint16(12,3)
 bytes.setUint32(14,600);bytes.setUint32(18,400);bytes.setUint16(22,8);bytes.setUint16(24,3)
 return new Blob([bytes.buffer])
}
it('does not open a third-party frame for malformed input',async()=>{
 await expect(withEditor(new Blob(['bad']),new AbortController().signal,vi.fn())).rejects.toThrow(/incomplete/)
 expect(document.querySelector('iframe')).toBeNull()
})
it('removes a stalled editor on timeout and ignores unrelated frame acknowledgements',async()=>{
 vi.useFakeTimers()
 try{
 const run=withEditor(header(),new AbortController().signal,vi.fn())
 const failure=expect(run).rejects.toThrow(/Initialize Photopea: Photopea timed out/)
 await vi.advanceTimersByTimeAsync(1)
 expect(document.querySelector('iframe')).toBeTruthy()
 window.dispatchEvent(new MessageEvent('message',{origin:'https://www.photopea.com',source:window,data:'done'}))
 await vi.advanceTimersByTimeAsync(45000)
 await failure
 expect(document.querySelector('iframe')).toBeNull()
 }finally{vi.useRealTimers()}
})

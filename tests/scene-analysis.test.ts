import {it,expect} from 'vitest'
import {measure,recommend,automatic} from '../src/features/scenes/analysis'
import {bounds} from '../src/features/scenes/model'

function room(reverse:boolean){
 const w=160,h=120
 const pixels=new Uint8ClampedArray(w*h*4),depth=new Float32Array(w*h)
 for(let i=0;i<w*h;i++){
 const x=i%w
 const value=70+(reverse?x:w-x)
 pixels.set([value+10,value,value-10,255],i*4)
 if(i>=80*w&&x>=32&&x<128)depth[i]=1
 }
 const {mask,properties}=measure(pixels,w,h,{w,h,depth,objects:[
 {label:'Sofa',score:.92,l:.2,t:2/3,r:.8,b:1}
 ]})
 return {mask,analysis:{...properties,mask:''}}
}
it('keeps the foreground out of wall placements and respects print proportions',()=>{
 const {mask,analysis}=room(false)
 expect(mask[160*90+80]).toBe(255)
 expect(mask[160*30+80]).toBe(0)
 const options=recommend(analysis,4/3,1.5)
 expect(options.length).toBe(3)
 const b=bounds(options[0].corners)
 expect(b.y+b.h).toBeLessThan(.67)
 expect(b.w*4/3/b.h).toBeCloseTo(1.5)
})
it('directs shadows away from the brighter side of the room',()=>{
 const angles=[false,true].map(reverse=>{
 const {analysis}=room(reverse)
 return automatic(analysis,recommend(analysis,4/3,1)[0]).angle!
 })
 expect(angles[0]).toBeLessThan(90)
 expect(angles[1]).toBeGreaterThan(90)
})

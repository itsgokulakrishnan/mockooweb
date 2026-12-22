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
 const placements=[false,true].map(reverse=>{
 const {analysis}=room(reverse)
 return automatic(analysis,recommend(analysis,4/3,1)[0])
 })
 expect(placements[0].angle).toBeLessThan(90)
 expect(placements[1].angle).toBeGreaterThan(90)
 expect(placements.every(placement=>placement.glass&&placement.thickness)).toBe(true)
})

it('uses the placement area to sample broad lighting without copying artwork textures',()=>{
 const {analysis}=room(false)
 const options=recommend(analysis,4/3,1.5)
 const field=automatic(analysis,options[0]).field!
 expect(field).toHaveLength(25)
 expect(field[0]).toBeGreaterThan(field[4])
 expect(field.every(v=>Number.isFinite(v)&&Math.abs(v)<=.35)).toBe(true)
})
it('rejects a misleading diagonal when multiple parallel edges agree',()=>{
 const w=240,h=180,pixels=new Uint8ClampedArray(w*h*4)
 for(let i=0;i<w*h;i++){
 const y=Math.floor(i/w),x=i%w
 const v=y===Math.round(20+.12*x)||[65,110,148].includes(y)?30:180
 pixels.set([v,v,v,255],4*i)
 }
 const {properties}=measure(pixels,w,h)
 expect(Math.abs(properties.slope)).toBeLessThan(.02)
 expect(Math.abs(properties.convergence)).toBeLessThan(.02)
})

it('keeps automatic openings and wall suggestions upright even with strong perspective evidence',()=>{
 const {analysis}=room(false)
 const opening=[{x:.3,y:.14},{x:.7,y:.19},{x:.68,y:.6},{x:.31,y:.55}]
 const options=recommend({...analysis,opening,slope:.24,vertical:-.18,convergence:.32},4/3,1.5)
 expect(options.length).toBeGreaterThan(1)
 for(const {corners:[a,b,c,d]} of options){
 expect([a.x,b.x,a.y,c.y]).toEqual([d.x,c.x,b.y,d.y])
 }
})

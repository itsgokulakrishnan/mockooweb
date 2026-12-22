import {expect,it} from 'vitest'
import {bounds,placementCorners,samplingMatrix,crop,frameRatio,newZone,proportional,pull,reframe,inverse,resize,translate,valid} from '../src/features/scenes/model'

it('maps a trapezoid to its four artwork corners and perspective center',()=>{
 const p=[{x:0,y:0},{x:1,y:0},{x:.75,y:1},{x:.25,y:1}]
 const m=inverse(p)
 const map=({x,y}:typeof p[number])=>[0,3].map(i=>(m[i]*x+m[i+1]*y+m[i+2])/(m[6]*x+m[7]*y+m[8]))
 expect(p.map(map)).toEqual([[0,0],[1,0],[1,1],[0,1]])
 expect(map({x:.5,y:2/3})[1]).toBeCloseTo(.5)
 expect(valid(p)).toBe(true)
 expect(valid([p[1],p[0],p[2],p[3]])).toBe(false)
 expect(valid([p[0],p[0],p[2],p[3]])).toBe(false)
})

it('keeps moved and resized zones on the photograph',()=>{
 const p=[{x:.1,y:.1},{x:.4,y:.11},{x:.35,y:.55},{x:.18,y:.5}]
 const moved=translate(p,-1,2)
 expect(valid(moved)).toBe(true)
 expect(bounds(moved).x).toBe(0)
 expect(bounds(moved).w).toBeCloseTo(.3)
 const resized=resize(moved,.6,.4)
 expect(valid(resized)).toBe(true)
 expect(bounds(resized).w).toBeCloseTo(.6)
 expect(bounds(resized).h).toBeCloseTo(.4)
})

it('keeps the mat opening at the original print ratio in either orientation',()=>{
 const zone=newZone(1600,900)
 expect(zone.thickness).toBeGreaterThan(0)
 expect(zone.glass).toBeGreaterThan(0)
 for(const ratio of [.45,1,2.75]){
 const r=frameRatio(zone,ratio)
 const w=Math.max(1,r),h=Math.max(1,1/r)
 const pad=(zone.mat+zone.border)/100
 expect((w-2*pad)/(h-2*pad)).toBeCloseTo(ratio,10)
 const p=reframe(zone.corners,.75,r)
 expect(bounds(p).w*1600/(bounds(p).h*900)).toBeCloseTo(r)
 }
})
it('locks the opposite corner and scales both axes unless perspective is explicit',()=>{
 const p=newZone(1600,900).corners
 const q=pull(p,2,.13,.02,16/9,false)
 expect(q[0]).toEqual(p[0])
 expect(bounds(q).w/bounds(p).w).toBeCloseTo(bounds(q).h/bounds(p).h)
 expect(q[1].x).toBe(q[2].x)
 expect(pull(p,2,.13,.02,16/9,true)[1]).toEqual(p[1])
 expect(valid(proportional(q,100))).toBe(true)
})
it('keeps zoomed artwork covering the opening at both pan limits',()=>{
 for(const pan of [-100,100]){
 const z={...newZone(1200,900),fit:'Cover' as const,zoom:235,panX:pan,panY:-pan}
 const rect=crop(z,900,1400,600,400)
 expect(rect.w/rect.h).toBeCloseTo(900/1400)
 expect(rect.x).toBeLessThanOrEqual(0)
 expect(rect.y).toBeLessThanOrEqual(0)
 expect(rect.x+rect.w).toBeGreaterThanOrEqual(600)
 expect(rect.y+rect.h).toBeGreaterThanOrEqual(400)
 }
})

it('removes legacy skew from the print and sampling matrix unless explicitly enabled',()=>{
 const corners=[{x:.1,y:.12},{x:.7,y:.16},{x:.74,y:.8},{x:.15,y:.76}]
 const zone={...newZone(1500,1000),corners,angle:145,thickness:8}
 const p=placementCorners(zone,1.5,.8)
 const [a,b,c,d]=p
 expect([a.x,b.x,a.y,c.y]).toEqual([d.x,c.x,b.y,d.y])
 expect(bounds(p).w*1.5/bounds(p).h).toBeCloseTo(frameRatio(zone,.8),12)
 const m=samplingMatrix(p)
 expect([m[1],m[3],m[6],m[7],m[8]]).toEqual([0,0,0,0,1])
 expect(placementCorners({...zone,perspective:true},1.5,.8)).toEqual(corners)
 expect(placementCorners({...zone,perspective:false,angle:5,thickness:0},1.5,.8)).toEqual(p)
})

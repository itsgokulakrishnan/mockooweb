import {expect,it} from 'vitest'
import {bounds,inverse,resize,translate,valid} from '../src/features/scenes/model'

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

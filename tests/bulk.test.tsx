import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import Bulk from '../src/features/bulk/Bulk'
import {runBatch} from '../src/features/bulk/runner'
import {driveArtworkSelection,driveBatchReady,drivePilotCompleted,drivePilotReady,planBatch} from '../src/features/bulk/model'
import {offlineRenderer} from '../src/features/studio/renderer'
import {sampleTemplates} from '../src/features/templates/sampleData'
import {defaultExport} from '../src/features/generator/model'
import type {Artwork} from '../src/features/artworks/types'
it('excludes incompatible and duplicated pairs and discards cancelled work',async()=>{
 const a={id:'id',width:3000,height:2000} as Artwork
 const jobs=planBatch([a,a],sampleTemplates.slice(0,2),[],defaultExport,[])
 expect(jobs).toHaveLength(1)
 const controller=new AbortController(),save=vi.fn()
 const run=runBatch(jobs,{controller,pause:false},()=>new Promise(()=>{}),save,()=>{})
 controller.abort()
 expect((await run).jobs[0].status).toBe('cancelled')
 expect(save).not.toHaveBeenCalled()
})
it('allows manual assignments and blocks offline renders',async()=>{
 URL.createObjectURL=()=> 'blob:sample';URL.revokeObjectURL=vi.fn()
 render(<Bulk renderer={offlineRenderer}/>)
 const input=(await screen.findAllByRole('checkbox'))[0] as HTMLInputElement
 fireEvent.click(input)
 expect(input.checked).toBe(false)
 fireEvent.click(screen.getByText('Auto-match'))
 expect(input.checked).toBe(true)
 fireEvent.click(screen.getAllByRole('button',{name:'Start 10-mockup pilot'})[0])
 expect(screen.getByRole('alert').textContent).toContain('first-run pilot')
})

it('requires the complete 2-artwork by 5-template Drive pilot and unlocks only after ten saves',async()=>{
 const artworks=[{id:'art-1'},{id:'art-2'}] as Artwork[]
 const templates=Array.from({length:5},(_,i)=>({id:'scene-'+i})) as LibraryTemplate[]
 const jobs=artworks.flatMap(art=>templates.map(scene=>({id:JSON.stringify([art.id,scene.id]),key:art.id+scene.id,artworkId:art.id,templateId:scene.id,status:'pending' as const,stage:'Waiting',percent:null})))
 expect(drivePilotReady(artworks,templates,jobs)).toBe(true)
 expect(driveBatchReady(artworks,templates,jobs)).toBe(true)
 expect(driveBatchReady([...artworks,{id:'art-3'}] as Artwork[],templates,jobs)).toBe(false)
 expect(driveArtworkSelection(['sample-1','sample-2'],['drive-1','drive-2'],false)).toEqual(['drive-1','drive-2'])
 expect(driveArtworkSelection(['existing','drive-1'],['drive-2','drive-1'],true)).toEqual(['existing','drive-1','drive-2'])
 expect(drivePilotReady(artworks.slice(0,1),templates,jobs)).toBe(false)
 expect(drivePilotReady(artworks,templates.slice(0,4),jobs)).toBe(false)
 expect(drivePilotReady(artworks,templates,[...jobs.slice(1),jobs[1]])).toBe(false)

 let active=0,maximum=0,saved=0
 const result=await runBatch(jobs,{pause:false,controller:new AbortController()},async job=>{
  active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setTimeout(resolve,0));active--
  return {id:'output-'+job.id} as GeneratedMockup
 },async()=>{saved++},()=>{},1)
 expect(maximum).toBe(1)
 expect(saved).toBe(10)
 expect(drivePilotCompleted(result.status,result.jobs)).toBe(true)
 expect(drivePilotCompleted('paused',result.jobs)).toBe(false)
 expect(drivePilotCompleted(result.status,result.jobs.slice(1))).toBe(false)
})

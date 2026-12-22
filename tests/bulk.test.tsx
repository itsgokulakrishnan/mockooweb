import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import Bulk from '../src/features/bulk/Bulk'
import BulkScenePicker from '../src/features/bulk/BulkScenePicker'
import {runBatch} from '../src/features/bulk/runner'
import {compatibility,driveArtworkSelection,driveBatchReady,planBatch} from '../src/features/bulk/model'
import {imageSceneTemplate,parseImageSceneTemplateId} from '../src/features/bulk/imageSceneTemplate'
import type {Scene} from '../src/features/scenes/model'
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
 fireEvent.click(screen.getAllByRole('button',{name:'Start Bulk Generation'})[0])
 expect(screen.getByRole('alert').textContent).toContain('Photopea is disconnected')
})

it('allows any number of Drive artworks while requiring five templates',async()=>{
 const artworks=Array.from({length:6},(_,i)=>({id:'art-'+i})) as Artwork[]
 const templates=Array.from({length:5},(_,i)=>({id:'scene-'+i})) as LibraryTemplate[]
 const jobs=artworks.flatMap(art=>templates.map(scene=>({id:JSON.stringify([art.id,scene.id]),key:art.id+scene.id,artworkId:art.id,templateId:scene.id,status:'pending' as const,stage:'Waiting',percent:null})))
 expect(driveBatchReady(artworks,templates,jobs)).toBe(true)
 expect(driveBatchReady(artworks,templates,jobs.slice(1))).toBe(false)
 expect(driveBatchReady(artworks,templates.slice(0,4),jobs)).toBe(false)
 expect(driveArtworkSelection(['existing','drive-1'],['drive-2','drive-1'])).toEqual(['existing','drive-1','drive-2'])

 let active=0,maximum=0,saved=0
 const result=await runBatch(jobs,{pause:false,controller:new AbortController()},async job=>{
  active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setTimeout(resolve,0));active--
  return {id:'output-'+job.id} as GeneratedMockup
 },async()=>{saved++},()=>{},1)
 expect(maximum).toBe(1)
 expect(saved).toBe(30)
})

it('creates compatible batch templates for a selected image-scene placement',()=>{
 const scene={id:'room-1',name:'Living Room',file:'room.webp',thumbnail:'',width:1600,height:900,createdAt:'now',updatedAt:'now',zones:[{
  id:'zone-1',artworkId:'',fit:'Contain',frame:'Oak',border:3,mat:4,shadow:32,blur:4,offset:2,light:100,ambient:12,
  corners:[{x:.41,y:.2},{x:.59,y:.2},{x:.59,y:.7},{x:.41,y:.7}]
 }]} as Scene
 const template=imageSceneTemplate(scene,'zone-1')!
 expect(template.imageScene).toEqual({sceneId:'room-1',zoneId:'zone-1'})
 expect(parseImageSceneTemplateId(template.id)).toEqual({sceneId:'room-1',zoneId:'zone-1'})
 expect(imageSceneTemplate(scene,'missing-zone')).toBeNull()
 expect(compatibility({id:'art',width:640,height:1000} as Artwork,template).allowed).toBe(true)
})

it('saves selected scenes before opening the editor to configure placement and size',()=>{
 const scene={id:'room-1',name:'Living Room',file:'room.webp',thumbnail:'',width:1600,height:900,createdAt:'now',updatedAt:'now',zones:[{
  id:'zone-1',artworkId:'',fit:'Contain',frame:'Oak',border:3,mat:4,shadow:32,blur:4,offset:2,light:100,ambient:12,
  corners:[{x:.41,y:.2},{x:.59,y:.2},{x:.59,y:.7},{x:.41,y:.7}]
 }]} as Scene
 const apply=vi.fn(),close=vi.fn()
 render(<BulkScenePicker scenes={[scene]} selected={[]} onApply={apply} onClose={close}/>)
 fireEvent.click(screen.getByRole('button',{name:/Living Room/}))
 fireEvent.click(screen.getByRole('link',{name:'Configure position & size'}))
 expect(apply).toHaveBeenCalledWith(['image-scene:room-1:zone-1'])
 expect(close).toHaveBeenCalled()
})

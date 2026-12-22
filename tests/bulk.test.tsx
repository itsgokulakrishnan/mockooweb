import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import Bulk from '../src/features/bulk/Bulk'
import BulkScenePicker from '../src/features/bulk/BulkScenePicker'
import {runBatch} from '../src/features/bulk/runner'
import {compatibility,driveArtworkSelection,driveBatchReady,planBatch} from '../src/features/bulk/model'
import {imageSceneTemplate,parseImageSceneTemplateId} from '../src/features/bulk/imageSceneTemplate'
import {artworkRepository} from '../src/features/artworks/repository'
import {templateRepository} from '../src/features/templates/repository'
import {state as localStorage} from '../src/persistence/state'
import type {Scene} from '../src/features/scenes/model'
import {configFingerprint,offlineRenderer,type PsdRenderer} from '../src/features/studio/renderer'
import {sampleTemplates} from '../src/features/templates/sampleData'
import {defaultExport,generatorConfig} from '../src/features/generator/model'
import type {GeneratedMockup} from '../src/features/generator/model'
import type {BulkJob} from '../src/features/bulk/model'
import type {Artwork} from '../src/features/artworks/types'
import type {LibraryTemplate} from '../src/features/templates/types'
const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1kAAAAASUVORK5CYII='),c=>c.charCodeAt(0))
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
it('aborts a save in progress and marks active and queued jobs cancelled',async()=>{
 const jobs=Array.from({length:2},(_,index)=>({id:`job-${index}`,key:`key-${index}`,artworkId:'art',templateId:`template-${index}`,status:'pending' as const,stage:'Waiting',percent:null}))
 const controller=new AbortController(),renderJob=vi.fn(async (job:BulkJob):Promise<GeneratedMockup>=>({id:'output-'+job.id} as GeneratedMockup))
 const commit=vi.fn((_job:BulkJob,_output:GeneratedMockup,signal:AbortSignal)=>new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason||Error('Cancelled')),{once:true})))
 const running=runBatch(jobs,{controller,pause:false},renderJob,commit,()=>{},1)
 await new Promise(resolve=>setTimeout(resolve,0))
 expect(commit).toHaveBeenCalledTimes(1)
 controller.abort()
 const result=await running
 expect(result.jobs.map(job=>job.status)).toEqual(['cancelled','cancelled'])
 expect(renderJob).toHaveBeenCalledTimes(1)
});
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

it('renders artwork through the PSD adapter in the Bulk Generator preview',async()=>{
 await templateRepository.list()
 const art=(await artworkRepository.list()).artworks[0]!,targetId='0.1'
 const template:LibraryTemplate={...sampleTemplates[0],id:'bulk-psd-preview',name:'Bulk PSD Preview',width:2400,height:3200,fileName:'bulk-preview.psd',sample:false,scene:null,status:'Ready',detection:'complete',smartObjectCount:1,smartObjects:[{id:targetId,name:'Poster Art',layerPath:['0','1'],width:2400,height:3200,replacementMode:'fill'}],studioDocument:{source:'photopea',layers:[{id:targetId,name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:10,width:60,height:80},contentSize:{width:2400,height:3200}}]}}
 const config=generatorConfig(template);config.targetIds=[targetId];config.output={width:2400,height:3200,format:'PNG',quality:90,lockRatio:true};template.studioConfig=config
 await templateRepository.add(template,new Blob(['test PSD']))
 localStorage.setItem('mockoo.bulk.v1',JSON.stringify({version:1,artworkIds:[art.id],templateIds:[template.id],excluded:[],settings:{...defaultExport,format:'PNG'},destination:'',collectionId:'',groupBy:'artwork',jobs:[],batchId:'',status:'draft'}))
 const createImageBitmap=globalThis.createImageBitmap,createObjectURL=URL.createObjectURL
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:2400,height:3200,close:vi.fn()})))
 URL.createObjectURL=vi.fn(()=> 'blob:bulk-preview')
 const renderer:PsdRenderer={connected:true,inspect:vi.fn(),render:vi.fn(async request=>({image:new Blob([png],{type:'image/png'}),mimeType:'image/png',configFingerprint:configFingerprint(request.config),warnings:[]}))}
 try{
  render(<Bulk renderer={renderer}/>)
  await screen.findByText('1 expected mockups')
  fireEvent.click(screen.getByRole('button',{name:'Preview samples'}))
  expect(await screen.findByAltText(`Preview of ${art.name} in ${template.name}`)).toBeTruthy()
  expect(renderer.render).toHaveBeenCalledTimes(1)
  const request=vi.mocked(renderer.render).mock.calls[0][0]
  expect(request.config.targetIds).toEqual([targetId])
  expect(request.config.artwork?.name).toBe(art.name)
  expect(request.optimizeOutput).toBe(false)
 }finally{
  localStorage.removeItem('mockoo.bulk.v1')
  URL.createObjectURL=createObjectURL
  vi.stubGlobal('createImageBitmap',createImageBitmap)
 }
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

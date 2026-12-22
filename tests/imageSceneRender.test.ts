import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {renderImageSceneMockup} from '../src/features/generator/render'
import {defaultExport,generatorConfig} from '../src/features/generator/model'
import {imageSceneTemplate} from '../src/features/bulk/imageSceneTemplate'
import type {Artwork} from '../src/features/artworks/types'
import type {Scene} from '../src/features/scenes/model'

const mocks=vi.hoisted(()=>({renderScene:vi.fn(),sceneFile:vi.fn(),original:vi.fn()}))
vi.mock('../src/features/scenes/render',()=>({render:mocks.renderScene}))
vi.mock('../src/features/scenes/repository',()=>({sceneFile:mocks.sceneFile}))
vi.mock('../src/features/artworks/repository',()=>({artworkRepository:{original:mocks.original}}))
vi.mock('../src/settings/preferences',()=>({read:()=>({retries:0}),watermark:async(blob:Blob)=>blob}))

it('replaces only the chosen scene placement and returns an image-scene output',async()=>{
 const room={id:'room-1',name:'Living Room',file:'room.webp',thumbnail:'',width:1600,height:900,createdAt:'now',updatedAt:'now',zones:[{
  id:'zone-1',artworkId:'existing-art',fit:'Contain',frame:'Oak',border:3,mat:4,shadow:32,blur:4,offset:2,light:100,ambient:12,
  corners:[{x:.41,y:.2},{x:.59,y:.2},{x:.59,y:.7},{x:.41,y:.7}]
 }]} as Scene
 const template=imageSceneTemplate(room,'zone-1')!
 const sceneFile=new Blob(['room'],{type:'image/webp'})
 const original=new Blob(['artwork'],{type:'image/png'})
 const encoded=new Blob([new Uint8Array([0xff,0xd8,0xff,0])],{type:'image/jpeg'})
 const art={id:'batch-art',name:'Artwork',fileName:'artwork.png',hash:'art-hash',width:640,height:1000} as Artwork
 let zones=room.zones
 mocks.sceneFile.mockResolvedValue(sceneFile)
 mocks.original.mockResolvedValue(original)
 mocks.renderScene.mockImplementation((canvas:HTMLCanvasElement,_room:ImageBitmap,nextZones:typeof zones)=>{zones=nextZones;canvas.width=1600;canvas.height=900})
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:1600,height:900,close:vi.fn()})))
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(encoded))

 const progress=vi.fn()
 const output=await renderImageSceneMockup({
  artwork:art,scene:room,zoneId:'zone-1',template,config:generatorConfig(template),
  settings:{...defaultExport,format:'JPEG',size:'source',width:1600,height:900},
  batchId:'batch',index:0
 },progress,new AbortController().signal)

 expect(zones[0].artworkId).toBe('batch-art')
 expect(room.zones[0].artworkId).toBe('existing-art')
 expect(output.sourceType).toBe('image-scene')
 expect(output.templateId).toBe(template.id)
 expect(output.width).toBe(1600)
 expect(output.height).toBe(900)
 expect(output.blob).toBe(encoded)
 expect(progress).toHaveBeenCalledWith({stage:'replacing',percent:35})
})

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})

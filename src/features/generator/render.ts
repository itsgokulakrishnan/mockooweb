import {download} from '../../persistence/client'
import {watermark,read} from '../settings/preferences'
import type { Artwork } from '../artworks/types';
import { artworkRepository } from '../artworks/repository';
import { imageFormat } from '../artworks/import';
import { templateRepository } from '../templates/repository';
import type { LibraryTemplate } from '../templates/types';
import {sceneFile} from '../scenes/repository'
import {render as renderScene} from '../scenes/render'
import type {Scene,Zone} from '../scenes/model'
import { getStudioDocument, validateConfig, type StudioConfig } from '../studio/model';
import { backgroundCanvasSize } from '../studio/model';
import { type PsdRenderer, type RenderProgress, configFingerprint } from '../studio/renderer';
import {encodeImageCanvas} from '../../persistence/imageEncoding'
import { type ExportSettings, type GeneratedMockup, outputFilename, validateExport } from './model';
export const exportMime={JPEG:'image/jpeg',PNG:'image/png',WebP:'image/webp'};
export async function blobDataUrl(blob:Blob){
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
 for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
 return `data:${blob.type||'application/octet-stream'};base64,${btoa(binary)}`;
}
export async function renderMockup(request:{artwork:Artwork;template:LibraryTemplate;config:StudioConfig;settings:ExportSettings;batchId:string;index:number;optimizeOutput?:boolean;preloadedSource?:{template:LibraryTemplate;file:Blob};preloadedArtwork?:{hash:string;dataUrl:string}},renderer:PsdRenderer,onProgress:(p:RenderProgress)=>void,signal:AbortSignal):Promise<GeneratedMockup>{
 if(!renderer.connected)throw new Error('Photopea is not connected. No PSD render was performed. Connect the rendering adapter, then retry.');
 const {artwork,template,settings}=request;const exportErrors=validateExport(settings);if(exportErrors.length)throw new Error(exportErrors.join(' '));
 if(template.sample)throw new Error('This is a sample scene without an original PSD. Choose a configured, uploaded template.');
 const source=request.preloadedSource||(template.revisionFile?{template,file:await download(template.revisionFile)}:await templateRepository.get(template.id));if(!source?.file)throw new Error('The original PSD is missing. Upload or restore this template.');
 if(source.template.updatedAt!==template.updatedAt)throw new Error('This template changed. Refresh the generator and review its configuration.');
 if(!source.template.studioConfig||getStudioDocument(source.template).source!=='photopea'||source.template.detection!=='complete')throw new Error('Configure this template and detect its real PSD layers in Template Studio before rendering.');
 if(request.preloadedArtwork&&request.preloadedArtwork.hash!==artwork.hash)throw new Error('The original artwork changed or was deleted. Select it again before rendering.');
 const live=request.preloadedArtwork?artwork:artwork.revisionFile?artwork:(await artworkRepository.list()).artworks.find(a=>a.id===artwork.id);if(!live||live.hash!==artwork.hash)throw new Error('The original artwork changed or was deleted. Select it again before rendering.');
 const config=structuredClone(request.config),ratio=settings.backgroundRatio||'original',dimensions=ratio==='original'?(settings.size==='source'?{width:template.width,height:template.height}:{width:settings.width,height:settings.height}):backgroundCanvasSize(template.width,template.height,ratio);
 config.output={...config.output,format:settings.format,quality:settings.quality,backgroundRatio:ratio,width:dimensions.width,height:dimensions.height};
 config.artwork={name:artwork.name,dataUrl:request.preloadedArtwork?.dataUrl||await blobDataUrl(artwork.revisionFile?await download(artwork.revisionFile):await artworkRepository.original(artwork.id)),width:artwork.width,height:artwork.height};
 const errors=validateConfig(config,getStudioDocument(source.template),'render');if(errors.length)throw new Error(errors.join(' '));
 signal.throwIfAborted();
 const retries=read().retries
 let rendered
 for(let attempt=0;;attempt++){
  signal.throwIfAborted()
  try{rendered=await renderer.render({source:source.file!,config,preserveOriginalDocument:true,optimizeOutput:request.optimizeOutput??true},onProgress,signal);break}
  catch(e){if(attempt>=retries||!(e instanceof Error)||!['NetworkError','TimeoutError'].includes(e.name))throw e}
 }
 signal.throwIfAborted();
 if(!rendered.image.size||rendered.mimeType!==exportMime[settings.format]||rendered.image.type!==exportMime[settings.format])throw new Error('The renderer did not return the requested image format. No output was accepted.');
 if(imageFormat(await rendered.image.slice(0,16).arrayBuffer())!==settings.format)throw new Error('The image bytes do not match the requested export format.');
 if(rendered.configFingerprint!==configFingerprint(config))throw new Error('The renderer returned a result for a different configuration. Please retry.');
 const bitmap=await createImageBitmap(rendered.image);const width=bitmap.width,height=bitmap.height;bitmap.close();signal.throwIfAborted();
 if(width!==config.output.width||height!==config.output.height)throw new Error('Rendered dimensions do not match the export settings. No output was accepted.');
 // Persist only configuration references; originals remain in their dedicated repositories.
 const savedConfig={...config,artwork:undefined};
 return {id:crypto.randomUUID(),batchId:request.batchId,artworkId:artwork.id,artworkHash:artwork.hash,artworkName:artwork.name,artworkFileName:artwork.fileName,templateId:template.id,templateName:template.name,templateRevision:template.updatedAt,config:savedConfig,blob:await watermark(rendered.image,settings.quality),filename:outputFilename(settings,artwork.name,template.name,request.index),width,height,format:settings.format,createdAt:new Date().toISOString(),projectId:null,product:artwork.product?{...artwork.product}:undefined,sampleProduct:!!artwork.product&&artwork.sample,warnings:rendered.warnings};
}

export async function renderImageSceneMockup(request:{artwork:Artwork;scene:Scene;zoneId:string;template:LibraryTemplate;config:StudioConfig;settings:ExportSettings;batchId:string;index:number},onProgress:(progress:RenderProgress)=>void,signal:AbortSignal):Promise<GeneratedMockup>{
 const {artwork,scene,zoneId,template,settings}=request
 if(settings.backgroundRatio&&settings.backgroundRatio!=='original')throw Error('Portrait, Square, and Landscape background ratios are available for PSD templates. Choose Original for image scenes.')
 if(!template.imageScene||template.imageScene.sceneId!==scene.id||template.imageScene.zoneId!==zoneId)throw Error('The selected image scene placement is invalid.')
 const selectedZone=scene.zones.find(zone=>zone.id===zoneId)
 if(!selectedZone)throw Error('The selected placement area no longer exists. Choose the scene again.')
 const exportErrors=validateExport(settings)
 if(exportErrors.length)throw Error(exportErrors.join(' '))
 signal.throwIfAborted();onProgress({stage:'opening',percent:5})
 const room=await createImageBitmap(await sceneFile(scene.file))
 const bitmaps=new Map<string,ImageBitmap>()
 try{
  const zones:Zone[]=scene.zones.map(zone=>zone.id===zoneId?{...zone,artworkId:artwork.id}:zone)
  const artworkIds=[...new Set(zones.map(zone=>zone.artworkId).filter(Boolean))]
  for(const id of artworkIds){
   signal.throwIfAborted()
   const blob=id===artwork.id&&artwork.revisionFile?await download(artwork.revisionFile):await artworkRepository.original(id)
   bitmaps.set(id,await createImageBitmap(blob))
  }
  let mask:HTMLImageElement|undefined
  if(scene.analysis?.mask){
   mask=new Image();mask.src=scene.analysis.mask;await mask.decode()
  }
  const width=settings.size==='source'?scene.width:settings.width
  const height=settings.size==='source'?scene.height:settings.height
  const scale=width/scene.width
  if(settings.size==='custom'&&Math.abs(Math.round(scene.height*scale)-height)>1)throw Error('Custom output dimensions must match this image scene’s aspect ratio. Choose source resolution or matching custom dimensions.')
  const canvas=document.createElement('canvas')
  signal.throwIfAborted();onProgress({stage:'replacing',percent:35})
  renderScene(canvas,room,zones,bitmaps,scale,mask)
  signal.throwIfAborted();onProgress({stage:'exporting',percent:80})
  const mimeType=exportMime[settings.format]
  const rendered=await encodeImageCanvas(canvas,settings.format,settings.quality)
  signal.throwIfAborted()
  if(imageFormat(await rendered.slice(0,16).arrayBuffer())!==settings.format)throw Error('The image scene renderer returned an invalid image file.')
  const outputConfig=structuredClone(request.config)
  outputConfig.output={...outputConfig.output,width:canvas.width,height:canvas.height,format:settings.format,quality:settings.quality}
  const {artwork:_,...savedConfig}=outputConfig
  return {
   id:crypto.randomUUID(),batchId:request.batchId,artworkId:artwork.id,artworkHash:artwork.hash,
   artworkName:artwork.name,artworkFileName:artwork.fileName,templateId:template.id,templateName:template.name,
   templateRevision:scene.updatedAt,sourceType:'image-scene',config:savedConfig,
   blob:await watermark(rendered,settings.quality),filename:outputFilename(settings,artwork.name,template.name,request.index),
   width:canvas.width,height:canvas.height,format:settings.format,createdAt:new Date().toISOString(),projectId:null,
   product:artwork.product?{...artwork.product}:undefined,sampleProduct:!!artwork.product&&artwork.sample,warnings:[]
  }
 }finally{
  room.close();bitmaps.forEach(bitmap=>bitmap.close())
 }
}

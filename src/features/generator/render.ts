import {download} from '../../persistence/client'
import {watermark,read} from '../settings/preferences'
import type { Artwork } from '../artworks/types';
import { artworkRepository } from '../artworks/repository';
import { imageFormat } from '../artworks/import';
import { templateRepository } from '../templates/repository';
import type { LibraryTemplate } from '../templates/types';
import { getStudioDocument, validateConfig, type StudioConfig } from '../studio/model';
import { type PsdRenderer, type RenderProgress, configFingerprint } from '../studio/renderer';
import { type ExportSettings, type GeneratedMockup, outputFilename, validateExport } from './model';
export const exportMime={JPEG:'image/jpeg',PNG:'image/png',WebP:'image/webp'};
export async function blobDataUrl(blob:Blob){
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
 for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
 return `data:${blob.type||'application/octet-stream'};base64,${btoa(binary)}`;
}
export async function renderMockup(request:{artwork:Artwork;template:LibraryTemplate;config:StudioConfig;settings:ExportSettings;batchId:string;index:number},renderer:PsdRenderer,onProgress:(p:RenderProgress)=>void,signal:AbortSignal):Promise<GeneratedMockup>{
 if(!renderer.connected)throw new Error('Photopea is not connected. No PSD render was performed. Connect the rendering adapter, then retry.');
 const {artwork,template,settings}=request;const exportErrors=validateExport(settings);if(exportErrors.length)throw new Error(exportErrors.join(' '));
 if(template.sample)throw new Error('This is a sample scene without an original PSD. Choose a configured, uploaded template.');
 const source=template.revisionFile?{template,file:await download(template.revisionFile)}:await templateRepository.get(template.id);if(!source?.file)throw new Error('The original PSD is missing. Upload or restore this template.');
 if(source.template.updatedAt!==template.updatedAt)throw new Error('This template changed. Refresh the generator and review its configuration.');
 if(!source.template.studioConfig||getStudioDocument(source.template).source!=='photopea'||source.template.detection!=='complete')throw new Error('Configure this template and detect its real PSD layers in Template Studio before rendering.');
 const live=artwork.revisionFile?artwork:(await artworkRepository.list()).artworks.find(a=>a.id===artwork.id);if(!live||live.hash!==artwork.hash)throw new Error('The original artwork changed or was deleted. Select it again before rendering.');
 const config=structuredClone(request.config);config.output={...config.output,format:settings.format,quality:settings.quality,width:settings.size==='source'?template.width:settings.width,height:settings.size==='source'?template.height:settings.height};
 config.artwork={name:artwork.name,dataUrl:await blobDataUrl(artwork.revisionFile?await download(artwork.revisionFile):await artworkRepository.original(artwork.id)),width:artwork.width,height:artwork.height};
 const errors=validateConfig(config,getStudioDocument(source.template),'render');if(errors.length)throw new Error(errors.join(' '));
 signal.throwIfAborted();
 const retries=read().retries
 let rendered
 for(let attempt=0;;attempt++){
  signal.throwIfAborted()
  try{rendered=await renderer.render({source:source.file!,config,preserveOriginalDocument:true},onProgress,signal);break}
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

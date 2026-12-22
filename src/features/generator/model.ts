import {defaults,placement} from '../settings/preferences'
import type { Artwork } from '../artworks/types';
import type { LibraryTemplate } from '../templates/types';
import { backgroundCanvasSize, detectBackgroundLayer, flattenLayers, getStudioDocument, initialConfig, type BackgroundRatio, type StudioConfig } from '../studio/model';
export type ExportSettings={format:'JPEG'|'PNG'|'WebP';size:'source'|'custom';width:number;height:number;quality:number;pattern:string;backgroundRatio?:BackgroundRatio};
export const defaultExport=defaults.output;
export interface GeneratorDraft {id:string;artworkId:string|null;templateIds:string[];configs:Record<string,StudioConfig>;export:ExportSettings;updatedAt:string}
export interface Project {
 archived?:boolean; updatedAt?:string; artworkIds?:string[]; templateIds?:string[];
 settings?:ExportSettings; events?:{at:string;text:string}[];
 links?:{store:string;kind:'product'|'collection';id:string}[];
 id:string;name:string;createdAt:string}
export interface GeneratedMockup {
 review?:'Approved'|'Needs changes'|'In review'; sync?:'Published'|'Sync Failed'; mediaId?:string;
 sourceType?:'image-scene';

 id:string;batchId:string;bulkKey?:string;collectionIds?:string[];artworkId:string;artworkHash:string;artworkName:string;artworkFileName?:string;templateId:string;templateName:string;
 templateRevision:string;config:StudioConfig;blob:import('../../persistence/files').ImageFile;filename:string;width:number;height:number;format:ExportSettings['format'];
 createdAt:string;projectId:string|null;product?:Artwork['product'];sampleProduct:boolean;warnings:string[];
}
export interface GenerationJob {id:string;templateId:string;templateName:string;status:'queued'|'processing'|'complete'|'failed'|'cancelled';stage:string;percent:number|null;error?:string;outputId?:string}
export function generatorConfig(template:LibraryTemplate):StudioConfig {
 const config=initialConfig({...template,studioDraft:undefined});delete config.artwork;
 config.backgroundLayerId||=detectBackgroundLayer(getStudioDocument(template).layers)
 if(template.sample&&!config.targetIds.length){config.targetIds=flattenLayers(getStudioDocument(template).layers).filter(l=>l.kind==='smart-object').map(l=>l.id);config.placements=Object.fromEntries(config.targetIds.map(id=>[id,placement()]))}
 return config;
}
export {backgroundCanvasSize};
export function frameType(t:LibraryTemplate){return t.frameType||(t.sample?(t.scene===4?'Canvas':t.scene===5?'Frameless':t.scene===2?'Metal':'Wood'):'Unspecified')}
export function safePart(value:string){return value.normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1F]/g,'-').replace(/\s+/g,'-').replace(/[^\p{L}\p{N}._-]/gu,'').replace(/^[. -]+|[. -]+$/g,'').slice(0,90)||'mockup'}
export function outputFilename(settings:ExportSettings,artwork:string,template:string,index:number){const expanded=settings.pattern.replaceAll('{artwork}',safePart(artwork)).replaceAll('{template}',safePart(template)).replaceAll('{index}',String(index).padStart(2,'0'));const extension=settings.format==='JPEG'?'jpg':settings.format.toLowerCase();return `${safePart(expanded)}${settings.pattern.includes('{index}')?'':`-${String(index).padStart(2,'0')}`}.${extension}`}
export function validateExport(s:ExportSettings){const errors:string[]=[];if(!s.pattern.trim())errors.push('Enter a filename pattern.');if(/\{[^}]*\}/g.test(s.pattern.replaceAll('{artwork}','').replaceAll('{template}','').replaceAll('{index}','')))errors.push('Use only {artwork}, {template}, and {index} in filenames.');if(s.pattern.length>120)errors.push('Keep the filename pattern within 120 characters.');if(!Number.isInteger(s.quality)||s.quality<1||s.quality>100)errors.push('Quality must be a whole number from 1 to 100.');if(s.backgroundRatio&&!['original','portrait','square','landscape'].includes(s.backgroundRatio))errors.push('Choose a valid PSD background ratio.');if(s.size==='custom'&&(!Number.isInteger(s.width)||!Number.isInteger(s.height)||s.width<64||s.height<64||s.width>12000||s.height>12000||s.width*s.height>60000000))errors.push('Export dimensions must be 64–12,000 pixels per side and no larger than 60 megapixels.');return errors}

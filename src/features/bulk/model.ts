import {read} from '../settings/preferences'
import type { Artwork } from '../artworks/types';
import { artworkOrientation } from '../artworks/types';
import type { LibraryTemplate } from '../templates/types';
import { generatorConfig, safePart, validateExport, type ExportSettings, type GeneratedMockup } from '../generator/model';

export type JobStatus='pending'|'processing'|'complete'|'failed'|'cancelled';
export interface BulkJob {id:string;key:string;artworkId:string;templateId:string;status:JobStatus;stage:string;percent:number|null;error?:string;outputId?:string}
export interface BulkDraft {version:1;artworkIds:string[];templateIds:string[];excluded:string[];settings:ExportSettings;destination:string;collectionId:string;groupBy:'artwork'|'product';jobs:BulkJob[];batchId:string;status:'draft'|'running'|'paused'|'finished'|'cancelled';driveMode?:boolean;driveOutputFolder?:{id:string;name:string}}
export function pairId(artworkId:string,templateId:string){return JSON.stringify([artworkId,templateId])}
export function drivePilotReady(artworks:Artwork[],templates:LibraryTemplate[],jobs:BulkJob[]){
 if(artworks.length!==2||templates.length!==5||jobs.length!==10)return false
 const expected=new Set(artworks.flatMap(artwork=>templates.map(template=>pairId(artwork.id,template.id))))
 const actual=new Set(jobs.map(job=>pairId(job.artworkId,job.templateId)))
 return expected.size===10&&actual.size===10&&[...expected].every(id=>actual.has(id))
}
export function driveBatchReady(artworks:Artwork[],templates:LibraryTemplate[],jobs:BulkJob[]){
 if(!artworks.length||templates.length!==5||jobs.length!==artworks.length*5)return false
 const expected=new Set(artworks.flatMap(artwork=>templates.map(template=>pairId(artwork.id,template.id))))
 const actual=new Set(jobs.map(job=>pairId(job.artworkId,job.templateId)))
 return expected.size===artworks.length*5&&actual.size===expected.size&&[...expected].every(id=>actual.has(id))
}
export function driveArtworkSelection(current:string[],imported:string[],pilotComplete:boolean){
 return [...new Set([...(pilotComplete?current:[]),...imported])]
}
export function drivePilotCompleted(status:'finished'|'paused'|'cancelled',jobs:BulkJob[]){
 return status==='finished'&&jobs.length===10&&jobs.every(job=>job.status==='complete')
}
export function compatibility(artwork:Artwork,template:LibraryTemplate){
 if(template.status!=='Ready')return {allowed:false,estimated:false,reason:'Configure a ready template first.'};
 const config=generatorConfig(template);
 const slots=template.smartObjects.filter(s=>config.targetIds.includes(s.id));
 const estimated=template.sample;
 if(!estimated&&(!config.targetIds.length||slots.length!==config.targetIds.length))return {allowed:false,estimated:false,reason:'Detect and configure every selected smart object first.'};
 const areas=estimated?[{width:template.width,height:template.height}]:slots;
 if(areas.some(s=>s.width<=0||s.height<=0||artworkOrientation(s)!==artworkOrientation(artwork)))return {allowed:false,estimated,reason:'Artwork and replacement area orientations differ.'};
 const loss=Math.max(...areas.map(s=>1-Math.min((artwork.width/artwork.height)/(s.width/s.height),(s.width/s.height)/(artwork.width/artwork.height))));
 if(loss>.18)return {allowed:false,estimated,reason:'Aspect ratios differ by more than the 18% crop limit.'};
 return {allowed:true,estimated,reason:`${estimated?'Sample canvas estimate · ':''}${loss<.015?'Matching ratio':`${Math.round(loss*100)}% crop estimated`}${areas.some(s=>artwork.width<s.width||artwork.height<s.height)?' · may upscale':''}`};
}
export function renderSettings(settings:ExportSettings):ExportSettings{return {...settings,pattern:'{artwork}-{template}-{index}'}}
export function validateBulkSettings(settings:ExportSettings){const errors=validateExport({...settings,pattern:settings.pattern.replaceAll('{product}','product').replaceAll('{sku}','sku')});return errors.map(s=>s.replace('only {artwork}, {template}, and {index}','{product}, {sku}, {artwork}, {template}, and {index}'))}
export function bulkFilename(settings:ExportSettings,artwork:Artwork,template:LibraryTemplate,index:number){const tokens:Record<string,string>={product:artwork.product?.name||artwork.name,sku:artwork.product?.sku||'no-sku',artwork:artwork.name,template:template.name,index:String(index+1).padStart(4,'0')};const name=settings.pattern.replace(/\{(product|sku|artwork|template|index)\}/g,(_,token:string)=>safePart(tokens[token]));return `${safePart(name)}${settings.pattern.includes('{index}')&&name.length<=90?'':'-'+String(index+1).padStart(4,'0')}.${settings.format==='JPEG'?'jpg':settings.format.toLowerCase()}`}
export function generationKey(artwork:Artwork,template:LibraryTemplate,settings:ExportSettings){const prefs=read();return JSON.stringify([prefs.watermark,prefs.watermark?prefs.opacity:0,artwork.id,artwork.hash,template.id,template.updatedAt,{format:settings.format,quality:settings.format==='PNG'?100:settings.quality,width:settings.size==='source'?template.width:settings.width,height:settings.size==='source'?template.height:settings.height}])}
export function planBatch(artworks:Artwork[],templates:LibraryTemplate[],excluded:string[],settings:ExportSettings,outputs:GeneratedMockup[]){const seen=new Set<string>();const skip=new Set(excluded);const saved=new Map(outputs.map(o=>[o.bulkKey,o]));return artworks.flatMap(artwork=>templates.flatMap(template=>{if(skip.has(pairId(artwork.id,template.id))||!compatibility(artwork,template).allowed)return [];const key=generationKey(artwork,template,settings);if(seen.has(key))return [];seen.add(key);const existing=saved.get(key);return [{id:pairId(artwork.id,template.id),key,artworkId:artwork.id,templateId:template.id,status:existing?'complete':'pending',stage:existing?'Previously generated':'Waiting',percent:existing?100:null,outputId:existing?.id} satisfies BulkJob]}))}
export function outputPath(output:GeneratedMockup,groupBy:'artwork'|'product'){const sourceName=output.artworkFileName?.replace(/\.[^.]+$/,'')||output.artworkName;const folder=groupBy==='product'&&output.product?`${output.product.name}-${output.product.productId}`:sourceName;return `${safePart(folder)}/${output.filename}`}
export function restoreDraft(raw:string|null):BulkDraft|null{if(!raw)return null;try{const d=JSON.parse(raw) as BulkDraft;if(d.version!==1||!Array.isArray(d.artworkIds)||!Array.isArray(d.templateIds)||!Array.isArray(d.excluded)||!Array.isArray(d.jobs)||!d.settings||!Array.isArray(d.jobs)||d.jobs.some(j=>!j.id||!j.key))return null;if(d.status==='running'){d.status='paused';d.jobs=d.jobs.map(j=>j.status==='processing'?{...j,status:'failed',percent:null,stage:'Interrupted',error:'This browser session ended during rendering. Review and retry this job.'}:j)}return d}catch{return null}}

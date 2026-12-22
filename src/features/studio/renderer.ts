import type { StudioConfig, StudioDocument } from './model';
export type RenderProgress={stage:'opening'|'detecting'|'replacing'|'exporting';percent:number|null};
export type RenderResult={image:Blob;mimeType:string;configFingerprint:string;warnings:string[]};
export interface PsdRenderer {
 readonly connected:boolean;readonly capacity?:number;
 inspect(source:Blob,signal:AbortSignal):Promise<StudioDocument>;
 render(request:{source:Blob;config:StudioConfig;preserveOriginalDocument:true;optimizeOutput?:boolean},onProgress:(progress:RenderProgress)=>void,signal:AbortSignal):Promise<RenderResult>;
}
export class RenderingUnavailableError extends Error {constructor(){super('Photopea rendering is not connected. Your configuration is saved locally; no PSD has been rendered.');this.name='RenderingUnavailableError'}}
export const offlineRenderer:PsdRenderer={connected:false,async inspect(){throw new RenderingUnavailableError()},async render(){throw new RenderingUnavailableError()}};
export {photopea as photopeaRenderer} from './photopea'
export {PHOTOPEA_ORIGIN,isPhotopeaMessage} from './bridge'
export function configFingerprint(config:StudioConfig):string {const {savedAt:_,...values}=config;// PostgreSQL JSONB can reorder object keys when a saved render is reloaded.
 return JSON.stringify(values,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
 ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)}

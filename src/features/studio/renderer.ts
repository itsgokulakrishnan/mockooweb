import type { StudioConfig, StudioDocument } from './model';
export type RenderProgress={stage:'opening'|'detecting'|'replacing'|'exporting';percent:number|null};
export type RenderResult={image:Blob;mimeType:string;configFingerprint:string;warnings:string[]};
export interface PsdRenderer {
 readonly connected:boolean;readonly capacity?:number;
 inspect(source:Blob,signal:AbortSignal):Promise<StudioDocument>;
 render(request:{source:Blob;config:StudioConfig;preserveOriginalDocument:true},onProgress:(progress:RenderProgress)=>void,signal:AbortSignal):Promise<RenderResult>;
}
export class RenderingUnavailableError extends Error {constructor(){super('Photopea rendering is not connected. Your configuration is saved locally; no PSD has been rendered.');this.name='RenderingUnavailableError'}}
export const photopeaRenderer:PsdRenderer={connected:false,async inspect(){throw new RenderingUnavailableError()},async render(){throw new RenderingUnavailableError()}};
// A future Photopea host must implement this adapter using verified layer paths and
// smart-object content replacement, never flatten/rebuild the source scene. Rendering
// cannot be inferred from the iframe's "done" message; require a decoded image binary.
export const PHOTOPEA_ORIGIN='https://www.photopea.com';
export function isPhotopeaMessage(event:MessageEvent,frame:Window|null):boolean{return !!frame&&event.origin===PHOTOPEA_ORIGIN&&event.source===frame}
export function configFingerprint(config:StudioConfig):string {const {savedAt:_,...values}=config;return JSON.stringify(values)}

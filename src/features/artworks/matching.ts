import type { LibraryTemplate } from '../templates/types';
import type { Artwork } from './types';
export interface TemplateMatch {template:LibraryTemplate;kind:'exact'|'crop';confidence:'slot'|'canvas';upscale:boolean;reason:string}
// Prefer detected smart-object content dimensions. PSD canvas ratios are suggestions only.
export function compatibleTemplates(artwork:Pick<Artwork,'width'|'height'>,templates:LibraryTemplate[]):TemplateMatch[]{
 return templates.filter(t=>t.status!=='Failed').flatMap(t=>{
  const slots=t.smartObjects.filter(s=>s.width>0&&s.height>0),candidates=slots.length?slots:[{width:t.width,height:t.height}];
  const best=candidates.map(s=>{const ar=artwork.width/artwork.height,tr=s.width/s.height,loss=1-Math.min(ar/tr,tr/ar);return {s,loss}}).sort((a,b)=>a.loss-b.loss)[0];
  if(!best||best.loss>.18)return [];
  const exact=best.loss<.015,upscale=artwork.width<best.s.width||artwork.height<best.s.height;
  return [{template:t,kind:exact?'exact' as const:'crop' as const,confidence:slots.length?'slot' as const:'canvas' as const,upscale,reason:`${exact?'Matching aspect ratio':`${Math.round(best.loss*100)}% crop estimated`}${slots.length?' · detected artwork area':' · canvas estimate'}${upscale?' · may upscale':''}`}];
 }).sort((a,b)=>(a.kind==='exact'?0:1)-(b.kind==='exact'?0:1)||Number(a.upscale)-Number(b.upscale));
}

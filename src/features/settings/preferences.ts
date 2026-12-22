import {state as localStorage} from '../../persistence/state'
import type {ExportSettings} from '../generator/model'
import type {Placement} from '../studio/model'
import {encodeImageCanvas} from '../../persistence/imageEncoding'

export const key='mockoo.settings.v1'
export const defaults={
 name:'Mockoo',logo:'',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',project:'',view:'grid' as 'grid'|'list',
 output:{format:'JPEG',size:'source',width:2400,height:3200,quality:90,pattern:'{artwork}-{template}-{index}'} as ExportSettings,
 zip:'Artwork',watermark:'',opacity:45,engine:'Photopea',fit:'Cover' as Placement['fit'],alignment:'center',limit:1,retries:0,
 retention:0,store:'',placement:'append' as 'append'|'prepend',publish:false,
 profile:'Creator',email:'',notify:true
}
export type Preferences=typeof defaults
let last:string|null=null,cached=defaults
export function read(){
 try{
 const raw=localStorage.getItem(key)||'{}'
 if(raw===last)return cached
 const saved=JSON.parse(raw)
 last=raw
 return cached={...defaults,...saved,output:{...defaults.output,...saved.output}} as Preferences
 }catch{return defaults}
}
export function placement():Placement{
 const p=read()
 return {fit:p.fit,x:0,y:0,scale:100,rotation:0,alignment:p.alignment}
}
export async function watermark(blob:Blob,quality:number){
 const {watermark:text,opacity}=read()
 if(!text)return blob
 const image=await createImageBitmap(blob)
 const canvas=document.createElement('canvas')
 canvas.width=image.width;canvas.height=image.height
 const ctx=canvas.getContext('2d')
 if(!ctx){image.close();throw Error('Cannot apply watermark.')}
 ctx.drawImage(image,0,0);image.close()
 const size=Math.max(1,Math.min(canvas.width,canvas.height)*.04)
 ctx.font='600 '+size+'px sans-serif';ctx.textAlign='right';ctx.globalAlpha=opacity/100
 ctx.shadowColor='#000';ctx.shadowBlur=size/5;ctx.fillStyle='#fff'
 ctx.fillText(text,canvas.width-size,canvas.height-size,canvas.width*.85)
 const format=blob.type==='image/jpeg'?'JPEG':blob.type==='image/webp'?'WebP':'PNG'
 return encodeImageCanvas(canvas,format,quality)
}

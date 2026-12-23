import {change,download,one,remove,rows,saveFile,upload,write} from './client'
import type {Artwork,AssetGroup,PreparedArtwork} from '../features/artworks/types'
import type {LibraryTemplate} from '../features/templates/types'
import {DuplicateArtworkError} from '../features/artworks/repository'
type ImageRow=Artwork&{original:string;preview?:string;previewSize?:number}
type Scene=LibraryTemplate&{file?:string}
async function image(id:string){
 const row=await one<ImageRow>('artworks',id)
 if(!row)throw Error('Artwork no longer exists.')
 return row
}
export const artworks={
 async list(){const [artworks,groups]=await Promise.all([rows<ImageRow>('artworks'),rows<AssetGroup>('collections')]);return {artworks,groups}},
 async previewCache(before?:number){
 const all=await rows<ImageRow>('artworks')
 const expired=all.filter(a=>a.preview&&before!==undefined&&Date.parse(a.updatedAt)<before)
 await write(expired.map(a=>change('artworks',{...a,preview:undefined,previewSize:0} as ImageRow)))
 return all.reduce((sum,a)=>sum+(expired.includes(a)?0:a.previewSize||0),0)
 },
 async original(id:string){return download((await image(id)).original)},
 async preview(id:string){const a=await image(id);return download(a.preview||a.original)},
 async findDuplicate(hash:string){return (await rows<Artwork>('artworks',{filters:{hash},limit:1}))[0]},
 async put(prepared:PreparedArtwork,replaceId?:string){
 const duplicate=await artworks.findDuplicate(prepared.artwork.hash)
 if(duplicate&&duplicate.id!==replaceId)throw new DuplicateArtworkError(duplicate)
 const previous=replaceId?await image(replaceId):undefined
 const a=prepared.artwork
 const record:ImageRow={...a,...(previous?{id:previous.id,name:previous.name,source:previous.source,product:previous.product,folderId:previous.folderId,collectionIds:previous.collectionIds,createdAt:previous.createdAt,localOverride:previous.source==='shopify',sample:false}:{}),original:await upload(prepared.original),preview:await upload(prepared.preview),previewSize:prepared.preview.size}
 await write([change('artworks',record,!previous)])
 return record
 },
 async update(items:Artwork[]){await write(await Promise.all(items.map(async a=>{const old=await image(a.id);if(old.hash!==a.hash)throw Error('Original changed. Refresh your library.');return change('artworks',{...old,...a,original:old.original,preview:old.preview} as ImageRow)})))},
 remove:(ids:string[])=>remove('artworks',ids),
 saveGroup:(g:AssetGroup)=>write([change('collections',g)]),
 async removeGroup(id:string){
 const all=await rows<ImageRow>('artworks')
 const output=await rows<{id:string;collectionIds?:string[]}>('outputs')
 await write([...all.filter(a=>a.folderId===id||a.collectionIds.includes(id)).map(a=>change('artworks',{...a,folderId:a.folderId===id?null:a.folderId,collectionIds:a.collectionIds.filter(x=>x!==id)} as ImageRow)),...output.filter(o=>o.collectionIds?.includes(id)).map(o=>change('outputs',{...o,collectionIds:o.collectionIds?.filter(x=>x!==id)} as typeof o)),{table:'collections',id}])
 },
 async saveGenerationDraft(artworkIds:string[],templateId:string){
 const draft={id:crypto.randomUUID(),artworkIds,templateId,createdAt:new Date().toISOString(),status:'draft' as const}
 await write([change('drafts',draft)]);return draft
 },
 async download(a:Artwork){await saveFile(await artworks.original(a.id),a.fileName)}
}
export const templates={
 async list(){return (await rows<Scene>('templates')).filter(template=>!template.imageScene)},
 async get(id:string){const t=await one<Scene>('templates',id);if(!t)return;const {file,...template}=t;return {template,file:file?await download(file):undefined}},
 async getMetadata(id:string){const template=await one<Scene>('templates',id);return template?{template,fileAvailable:!!template.file}:undefined},
 async getFile(id:string){const template=await one<Scene>('templates',id);return template?.file?download(template.file):undefined},
 async add(t:LibraryTemplate,file?:Blob){const record={...t,file:file?await upload(file):undefined};await write([change('templates',record,true)]);return true},
 async update(items:LibraryTemplate[]){await write(await Promise.all(items.map(async t=>{
 const old=await one<Scene>('templates',t.id);if(!old)throw Error('Missing template.')
 const row={...t,file:old.file};return change('templates',row)
 })))},
 async duplicate(items:LibraryTemplate[]){
 const copies=await Promise.all(items.map(async t=>{
 const old=await one<Scene>('templates',t.id);if(!old)throw Error('Missing template.')
 const name=t.name+' (copy)',now=new Date().toISOString()
 return {...old,id:crypto.randomUUID(),name,createdAt:now,updatedAt:now,studioConfig:t.studioConfig&&{...t.studioConfig,name},studioDraft:t.studioDraft&&{...t.studioDraft,name}}
 }))
 await write(copies.map(t=>change('templates',t,true)));return copies
 },
 remove:(ids:string[])=>remove('templates',ids),
 async download(id:string){const entry=await templates.get(id);if(!entry?.file)throw Error('No original PSD.');await saveFile(entry.file,entry.template.fileName)}
}

// A regeneration can pin historical inputs without restoring deleted library entries.
export async function loadSources(output:import('../features/generator/model').GeneratedMockup,art:Artwork[],scenes:LibraryTemplate[]){
 const index=art.findIndex(a=>a.id===output.artworkId)
 if(art[index]?.hash!==output.artworkHash){
 const row=await one<ImageRow>('versions',JSON.stringify(['artworks',output.artworkId,output.artworkHash]))
 if(!row?.original)throw Error('The original artwork revision is unavailable.')
 art.splice(index<0?art.length:index,index<0?0:1,{...row,revisionFile:row.original})
 }
 const scene=scenes.findIndex(t=>t.id===output.templateId)
 if(scenes[scene]?.updatedAt!==output.templateRevision){
 const row=await one<Scene>('versions',JSON.stringify(['templates',output.templateId,output.templateRevision]))
 if(!row?.file)throw Error('The original PSD revision is unavailable.')
 scenes.splice(scene<0?scenes.length:scene,scene<0?0:1,{...row,revisionFile:row.file})
 }
}

import {StoredImage,bytesOf} from './files'
import type {GeneratedMockup,GeneratorDraft,Project} from '../features/generator/model'
import {change,download,one,rows,upload,write,type Change} from './client'
type Output=Omit<GeneratedMockup,'blob'>&{file:string;fileSize?:number}
async function hydrate(row:Output){return {...row,blob:row.fileSize?new StoredImage(row.file,row.fileSize):await download(row.file)}}
export const generated={
 async load(draftId='current'){
 const [draft,files,projects]=await Promise.all([one<GeneratorDraft>('drafts',draftId),rows<Output>('outputs'),rows<Project>('projects')])
 const outputs:GeneratedMockup[]=[]
 for(let n=0;n<files.length;n+=8)outputs.push(...await Promise.all(files.slice(n,n+8).map(hydrate)))
 return {draft,outputs,projects}
 },
 async editOutputs(ids:string[],edit:(o:GeneratedMockup)=>GeneratedMockup|null){
 const changes:Change[]=[]
 for(const id of ids){
 const old=await one<Output>('outputs',id);if(!old)throw Error('Mockup no longer available.')
 const updated=edit(await hydrate(old))
 if(updated){const {blob,...rest}=updated;changes.push(change('outputs',rest))}
 else changes.push({table:'outputs',id},{table:'drafts',id:'regen-'+id})
 }
 await write(changes)
 },
 async changeProject(p:Project,action:'save'|'delete'|'duplicate',source?:string){
 if(action==='delete')return write([{table:'projects',id:p.id},{table:'drafts',id:p.id}])
 const changes=[change('projects',p)]
 if(action==='duplicate'&&source)for(const o of await rows<Output>('outputs',{filters:{projectId:source}})){
 const copy={...o,id:crypto.randomUUID(),projectId:p.id,bulkKey:undefined,sync:undefined,mediaId:undefined,review:undefined}
 changes.push(change('outputs',copy,true))
 }
 await write(changes)
 },
 saveDraft:(d:GeneratorDraft)=>write([change('drafts',d)]),
 async saveOutputs(outputs:GeneratedMockup[],destination:string|null,newProjectName?:string,signal?:AbortSignal){
 signal?.throwIfAborted()
 let project:Project|undefined
 const changes:Change[]=[]
 if(newProjectName!==undefined){
 const name=newProjectName.trim()
 if(!name||name.length>80)throw Error('Enter a project name of 1–80 characters.')
 project={id:crypto.randomUUID(),name,createdAt:new Date().toISOString()}
 changes.push(change('projects',project,true));destination=project.id
 }
 for(const {blob,...o} of outputs){
 signal?.throwIfAborted()
 const file=(o as Output).file||await upload(await bytesOf(blob))
 signal?.throwIfAborted()
 const result={...o,file,fileSize:blob.size,projectId:destination}
 changes.push(change('outputs',result))
 }
 signal?.throwIfAborted()
 await write(changes,signal)
 return {outputs:outputs.map(o=>({...o,projectId:destination})),project}
 }
}

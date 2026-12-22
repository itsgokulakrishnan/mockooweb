import {storageKey} from '../../persistence/mode'
import {active} from '../../persistence/client'
import {generated} from '../../persistence/outputs'
import type { GeneratedMockup, GeneratorDraft, Project } from './model';
let dbPromise:Promise<IDBDatabase>|undefined;
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open(storageKey('mockoo-generated-assets'),1);r.onupgradeneeded=()=>{r.result.createObjectStore('outputs',{keyPath:'id'});r.result.createObjectStore('projects',{keyPath:'id'});r.result.createObjectStore('drafts',{keyPath:'id'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>{dbPromise=undefined;reject(new Error('Generated asset storage could not be opened.'))}})}
function result<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function done(tx:IDBTransaction){const p=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(new Error('Could not save generated assets. Check available browser storage.'))});void p.catch(()=>{});return p}
export const legacy={
 async load(draftId='current'){const tx=(await db()).transaction(['drafts','outputs','projects']);const [draft,outputs,projects]=await Promise.all([result<GeneratorDraft|undefined>(tx.objectStore('drafts').get(draftId)),result<GeneratedMockup[]>(tx.objectStore('outputs').getAll()),result<Project[]>(tx.objectStore('projects').getAll())]);return {draft,outputs,projects}},
 async editOutputs(ids:string[],edit:(output:GeneratedMockup)=>GeneratedMockup|null){
  const tx=(await db()).transaction(['outputs','drafts'],'readwrite'),completion=done(tx),store=tx.objectStore('outputs')
  const rows=await Promise.all(ids.map(id=>result<GeneratedMockup|undefined>(store.get(id))))
  const changes=rows.map(row=>row&&edit(row))
  changes.forEach((row,i)=>{if(row===null){store.delete(ids[i]);tx.objectStore('drafts').delete('regen-'+ids[i])}else if(row)store.put(row)})
  await completion
 },
 async changeProject(project:Project,action:'save'|'delete'|'duplicate',source?:string){
  const tx=(await db()).transaction(['projects','outputs','drafts'],'readwrite'),completion=done(tx)
  const projects=tx.objectStore('projects'),outputs=tx.objectStore('outputs')
  const all=await result<Project[]>(projects.getAll())
  if(action!=='delete'&&all.some(p=>p.id!==project.id&&p.name.toLowerCase()===project.name.toLowerCase()))throw Error('Choose a unique project name.')
  if(action==='delete'){
   projects.delete(project.id)
   tx.objectStore('drafts').delete(project.id)
  }else projects.put(project)
  if(action!=='save'){
   const files=await result<GeneratedMockup[]>(outputs.getAll())
   for(const o of files)if(o.projectId===(source||project.id))outputs.put(action==='delete'?{...o,projectId:null}:{...o,id:crypto.randomUUID(),projectId:project.id,bulkKey:undefined,sync:undefined,mediaId:undefined,review:undefined})
  }
  await completion
 },
 async saveDraft(draft:GeneratorDraft){const tx=(await db()).transaction('drafts','readwrite'),completion=done(tx);tx.objectStore('drafts').put(draft);await completion},
 async saveOutputs(outputs:GeneratedMockup[],destination:string|null,newProjectName?:string,signal?:AbortSignal){signal?.throwIfAborted();const stores=['outputs','projects'];const tx=(await db()).transaction(stores,'readwrite'),completion=done(tx);let project:Project|undefined;const abort=()=>{try{tx.abort()}catch{}};
  signal?.addEventListener('abort',abort,{once:true})
  try{
   if(newProjectName){const name=newProjectName.trim();if(!name||name.length>80)throw new Error('Use a project name from 1 to 80 characters.');const existing=await result<Project[]>(tx.objectStore('projects').getAll());if(existing.some(p=>p.name.toLowerCase()===name.toLowerCase()))throw new Error('A project with that name already exists. Choose it from the list.');project={id:crypto.randomUUID(),name,createdAt:new Date().toISOString()};tx.objectStore('projects').put(project);destination=project.id}else if(destination){const p=await result<Project|undefined>(tx.objectStore('projects').get(destination));if(!p||p.archived)throw Error('Choose an active project.')}
   signal?.throwIfAborted();const saved=outputs.map(output=>({...output,projectId:destination}));saved.forEach(output=>tx.objectStore('outputs').put(output));await completion;signal?.throwIfAborted();return {outputs:saved,project}
  }catch(error){abort();throw error}
  finally{signal?.removeEventListener('abort',abort)}
 },
};

export const generatorRepository:typeof legacy=new Proxy(legacy,{get(target,key){return Reflect.get(active()?generated:target,key)}})
